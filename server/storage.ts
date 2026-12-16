import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3'
import { mkdir, readFile, writeFile, link, unlink } from 'node:fs/promises'
import { createHash, randomUUID } from 'node:crypto'
import { dirname, resolve, sep } from 'node:path'
import { env } from './config'
const s3 = env.STORAGE === 's3' ? new S3Client({ region: env.AWS_REGION }) : null
const root = resolve('.local/objects')
function file(key: string) {
  const target = resolve(root, key)
  if (!target.startsWith(root + sep)) throw Error('Invalid key')
  return target
}
export function uploadCommand(
  bucket: string,
  key: string,
  data: Buffer,
  type: string,
  attachment: boolean,
) {
  return new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    Body: data,
    ContentType: type,
    ServerSideEncryption: 'AES256',
    ChecksumSHA256: createHash('sha256').update(data).digest('base64'),
    ...(attachment ? { IfNoneMatch: '*' } : {}),
  })
}
export async function put(key: string, data: Buffer, type: string, attachment = false) {
  if (s3) {
    const command = uploadCommand(env.S3_BUCKET!, key, data, type, attachment)
    try {
      const result = await s3.send(command)
      if (result.ChecksumSHA256 === command.input.ChecksumSHA256) return
      if (!attachment) throw Error('Missing source checksum')
    } catch (error) {
      if (
        !attachment ||
        (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode !== 412
      )
        throw error
    }
    // A previous attempt may already have persisted this file before its DB commit failed.
    if (!(await get(key)).equals(data)) throw Error('Stored attachment differs from source')
    return
  }
  const target = file(key)
  await mkdir(dirname(target), { recursive: true })
  const tmp = target + '.' + randomUUID() + '.tmp'
  try {
    await writeFile(tmp, data, { mode: 0o600, flag: 'wx' })
    try {
      await link(tmp, target)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    }
    if (!(await readFile(target)).equals(data)) throw Error('Stored object differs from source')
  } finally {
    await unlink(tmp).catch(() => {})
  }
}
export async function get(key: string) {
  if (!s3) return readFile(file(key))
  const response = await s3.send(new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: key }))
  return Buffer.from(await response.Body!.transformToByteArray())
}
