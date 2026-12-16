import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:tls'
import { spawn, spawnSync } from 'node:child_process'
import { readFileSync, existsSync, mkdirSync } from 'node:fs'
import { once } from 'node:events'
import { resolve } from 'node:path'
import { db, delay } from '../server/config'
import { eml } from '../scripts/samples'
const gitOpenSSL = 'C:/Program Files/Git/usr/bin/openssl.exe'
const ssl = existsSync(gitOpenSSL) ? gitOpenSSL : 'openssl'
const missing = !!spawnSync(ssl, ['version']).error

export function protocolTest() {
  test(
    'real TLS listener, read-only IDLE delivery, disconnect recovery and polling fallback',
    { skip: missing ? 'OpenSSL required' : false, timeout: 40000 },
    async () => {
      mkdirSync('.local/tls', { recursive: true })
      const cert = resolve('.local/tls/localhost.crt'),
        key = resolve('.local/tls/localhost.key')
      const gen = spawnSync(ssl, [
        'req',
        '-x509',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-keyout',
        key,
        '-out',
        cert,
        '-days',
        '1',
        '-subj',
        '/CN=localhost',
        '-addext',
        'subjectAltName=IP:127.0.0.1,DNS:localhost',
      ])
      assert.equal(gen.status, 0, gen.stderr.toString())
      let count = 0,
        idle = false,
        connections = 0,
        examine = false,
        unsafe = false,
        peek = false
      const messages = [eml('Lila Doe', 'Analyst', 'First'), eml('Tom Doe', 'Analyst', 'Second')]
      const server = createServer({ cert: readFileSync(cert), key: readFileSync(key) }, (socket) => {
        const index = ++connections
        const capabilities = 'IMAP4rev1' + (index === 1 ? ' IDLE' : '')
        let body = '',
          idleTag = ''
        const send = (s: string) => socket.write(s + '\r\n')
        socket.on('error', () => {})
        send('* OK [CAPABILITY ' + capabilities + '] Synthetic mailbox')
        socket.on('data', (data) => {
          body += data.toString()
          while (body.includes('\r\n')) {
            const line = body.slice(0, body.indexOf('\r\n'))
            body = body.slice(line.length + 2)
            const [tag, command] = line.split(' ')
            if (line === 'DONE') {
              send(idleTag + ' OK idle complete')
              continue
            }
            if (/^(?:STORE|SELECT|EXPUNGE|APPEND)$/.test(command) || /UID STORE|UNSEEN/.test(line))
              unsafe = true
            if (command === 'CAPABILITY') send('* CAPABILITY ' + capabilities)
            if (command === 'LIST') send('* LIST (\\HasNoChildren) "/" "INBOX"')
            if (command === 'EXAMINE') {
              examine = true
              send('* FLAGS (\\Seen)')
              send('* ' + count + ' EXISTS')
              send('* OK [UIDVALIDITY 42] stable')
              send('* OK [UIDNEXT ' + (count + 1) + '] next')
              send(tag + ' OK [READ-ONLY] selected')
              continue
            }
            if (command === 'IDLE') {
              idleTag = tag
              idle = true
              send('+ idling')
              if (count === 0) {
                count = 1
                setTimeout(() => send('* 1 EXISTS'), 100)
              }
              continue
            }
            if (line.includes('UID SEARCH'))
              send('* SEARCH ' + (count === 2 ? '1 2' : count === 1 ? '1' : ''))
            if (line.includes('UID FETCH')) {
              const uid = Number(line.split(' ')[3])
              const source = messages[uid - 1]
              if (line.includes('BODY.PEEK')) {
                peek = true
                send(
                  '* ' +
                    uid +
                    ' FETCH (UID ' +
                    uid +
                    ' BODY[] {' +
                    source.length +
                    '}\r\n' +
                    source.toString() +
                    ')',
                )
                if (uid === 1 && index === 1)
                  setTimeout(() => {
                    count = 2
                    socket.destroy()
                  }, 400)
              } else
                send(
                  '* ' +
                    uid +
                    ' FETCH (UID ' +
                    uid +
                    ' RFC822.SIZE ' +
                    source.length +
                    ' INTERNALDATE "16-Dec-2026 10:00:00 +0000")',
                )
            }
            send(tag + ' OK complete')
          }
        })
      })
      server.listen(0, '127.0.0.1')
      await once(server, 'listening')
      const addr = server.address()
      if (!addr || typeof addr === 'string') throw Error()
      const child = spawn(process.execPath, ['--import', 'tsx', 'server/listener.ts'], {
        stdio: 'ignore',
        env: {
          ...process.env,
          MAIL_MODE: 'imap',
          IMAP_HOST: '127.0.0.1',
          IMAP_PORT: String(addr.port),
          IMAP_USER: 'synthetic@example.test',
          IMAP_PASSWORD: 'test',
          NODE_EXTRA_CA_CERTS: cert,
        },
      })
      try {
        for (let n = 0; n < 100; n++) {
          if (await db.mailbox.count({ where: { mode: 'Polling', cursor: 2n, epoch: '42' } })) break
          await delay(250)
        }
        assert.ok(examine, 'Client must use EXAMINE')
        assert.ok(idle, 'IDLE expected')
        assert.ok(peek, 'Read body with PEEK')
        assert.equal(unsafe, false)
        assert.ok(connections >= 2)
        assert.equal(await db.email.count({ where: { epoch: '42' } }), 2)
        assert.equal(await db.mailbox.count({ where: { mode: 'Polling', cursor: 2n, epoch: '42' } }), 1)
      } finally {
        child.kill()
        server.close()
      }
    },
  )
}
