/** The phone side of docs/sync-protocol.md, kept small so that it can be copied. */
import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto'
import { createSocket } from 'node:dgram'

export function seal(key: Buffer, value: unknown, aad: string): Buffer {
  const nonce = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, nonce).setAAD(Buffer.from(aad))
  return Buffer.concat([nonce, cipher.update(JSON.stringify(value)), cipher.final(), cipher.getAuthTag()])
}

export function unseal(key: Buffer, body: Buffer, aad: string): any {
  const decipher = createDecipheriv('aes-256-gcm', key, body.subarray(0, 12)).setAAD(Buffer.from(aad))
  decipher.setAuthTag(body.subarray(-16))
  return JSON.parse(Buffer.concat([decipher.update(body.subarray(12, -16)), decipher.final()]).toString())
}

export interface Reply {
  status: number
  data: any
}

export async function send(base: string, path: string, device: string, key: Buffer, value: unknown, tamper?: (body: Buffer) => Buffer): Promise<Reply> {
  const body = seal(key, value, `v1|request|${path}|${device}`)
  const response = await fetch(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream', 'X-Device': device },
    body: new Uint8Array(tamper ? tamper(Buffer.from(body)) : body)
  })
  const data = Buffer.from(await response.arrayBuffer())
  if (response.status !== 200) return { status: response.status, data: JSON.parse(data.toString()) }
  const aad = `v1|response|${path}|${device}|${body.subarray(0, 12).toString('base64url')}`
  return { status: 200, data: unseal(key, data, aad) }
}

export function readQr(text: string): { v: number; pc: string; hosts: string[]; port: number; secret: string } {
  return JSON.parse(Buffer.from(new URL(text).searchParams.get('d')!, 'base64url').toString())
}

export async function pair(qr: string, name = 'Samsung Galaxy A54') {
  const { hosts, port, secret, pc } = readQr(qr)
  const base = `http://${hosts[0]}:${port}`
  const reply = await send(base, '/v1/pair', 'pairing', Buffer.from(secret, 'base64url'), { name })
  if (reply.status !== 200) throw new Error(reply.data.error)
  return { base, pc, device: reply.data.device as string, key: Buffer.from(reply.data.key as string, 'base64url') }
}

export const newClient = (over: Record<string, unknown> = {}) => ({
  id: randomUUID(),
  name: 'Nom du client',
  phone: '98 000 000',
  address: 'Rue, ville',
  tags: ['Filtres', 'Fiat'],
  createdAt: '2026-12-30T15:20:00Z',
  photo: null as string | null,
  ...over
})

export function discover(udpPort: number, pc: string, host = '127.0.0.1'): Promise<any> {
  return new Promise((resolve, reject) => {
    const socket = createSocket('udp4')
    const timer = setTimeout(() => {
      socket.close()
      reject(new Error('no answer'))
    }, 500)
    socket.on('message', (message) => {
      clearTimeout(timer)
      socket.close()
      resolve(JSON.parse(message.toString()))
    })
    socket.send(`client-portfolio?1 ${pc}`, udpPort, host)
  })
}
