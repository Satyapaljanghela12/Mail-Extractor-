import yauzl from 'yauzl'
import mammoth from 'mammoth'
async function checkArchive(buffer) {
  await new Promise((resolve, reject) =>
    yauzl.fromBuffer(buffer, { lazyEntries: true }, (error, zip) => {
      if (error) return reject(error)
      let bytes = 0,
        document = false
      zip.on('error', reject)
      zip.on('end', () => (document ? resolve() : reject(Error())))
      zip.on('entry', (entry) => {
        bytes += entry.uncompressedSize
        if (entry.fileName === 'word/document.xml') document = true
        if (
          zip.entryCount > 800 ||
          bytes > 32 * 1024 * 1024 ||
          entry.isEncrypted() ||
          /vbaProject|embeddings\/|\.exe$/i.test(entry.fileName)
        ) {
          zip.close()
          reject(Error())
          return
        }
        zip.readEntry()
      })
      zip.readEntry()
    }),
  )
}
process.once('message', async ({ buffer, pdf }) => {
  try {
    let text
    if (pdf) {
      const { PDFParse } = await import('pdf-parse')
      const parser = new PDFParse({ data: new Uint8Array(buffer), isEvalSupported: false })
      try {
        const result = await parser.getText({ first: 40, pageJoiner: '' })
        if (result.total > 40) throw Error()
        text = result.pages.map((p) => p.text).join('\n')
      } finally {
        await parser.destroy()
      }
    } else {
      await checkArchive(buffer)
      text = (await mammoth.extractRawText({ buffer })).value
    }
    process.send(text.slice(0, 100000))
  } catch {
    process.send('')
  }
})
