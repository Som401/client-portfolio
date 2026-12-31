import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { writeFileSafe } from './files'

/** Guards the window only; the files are not encrypted. */
const file = (dataDir: string) => join(dataDir, 'password.json')

const derive = (password: string, salt: Buffer): Promise<Buffer> =>
  new Promise((resolve, reject) => scrypt(password.normalize('NFC'), salt, 32, (error, key) => (error ? reject(error) : resolve(key))))

export const hasPassword = (dataDir: string): boolean => existsSync(file(dataDir))

export const removePassword = (dataDir: string): void => rmSync(file(dataDir), { force: true })

export async function setPassword(dataDir: string, password: string): Promise<void> {
  const salt = randomBytes(16)
  const hash = await derive(password, salt)
  writeFileSafe(file(dataDir), JSON.stringify({ salt: salt.toString('base64'), hash: hash.toString('base64') }))
}

export async function checkPassword(dataDir: string, password: string): Promise<boolean> {
  if (!hasPassword(dataDir)) return true
  try {
    const { salt, hash } = JSON.parse(readFileSync(file(dataDir), 'utf8')) as { salt: string; hash: string }
    return timingSafeEqual(await derive(password, Buffer.from(salt, 'base64')), Buffer.from(hash, 'base64'))
  } catch {
    return false
  }
}
