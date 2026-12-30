import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

const NONCE = 12
const TAG = 16

/** nonce | ciphertext | tag, see docs/sync-protocol.md section 3. */
export function encrypt(key: Buffer, plaintext: Buffer, aad: string): Buffer {
  const nonce = randomBytes(NONCE)
  const cipher = createCipheriv('aes-256-gcm', key, nonce, { authTagLength: TAG })
  cipher.setAAD(Buffer.from(aad))
  return Buffer.concat([nonce, cipher.update(plaintext), cipher.final(), cipher.getAuthTag()])
}

/** Throws when the key, the AAD or the content is wrong. */
export function decrypt(key: Buffer, body: Buffer, aad: string): Buffer {
  if (body.length < NONCE + TAG) throw new Error('short body')
  const decipher = createDecipheriv('aes-256-gcm', key, body.subarray(0, NONCE), { authTagLength: TAG })
  decipher.setAAD(Buffer.from(aad))
  decipher.setAuthTag(body.subarray(body.length - TAG))
  return Buffer.concat([decipher.update(body.subarray(NONCE, body.length - TAG)), decipher.final()])
}

export const requestAad = (path: string, device: string): string => `v1|request|${path}|${device}`

export const responseAad = (path: string, device: string, request: Buffer): string =>
  `v1|response|${path}|${device}|${request.subarray(0, NONCE).toString('base64url')}`
