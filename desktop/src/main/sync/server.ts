import { randomBytes } from 'node:crypto'
import type { Socket } from 'node:dgram'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { SyncStatus } from '../../shared/types'
import { UserError } from '../errors'
import type { Store } from '../store'
import { parseIncoming } from '../validate'
import { decrypt, encrypt, requestAad, responseAad } from './crypto'
import { DISCOVERY_PORT, startDiscovery } from './discovery'
import { lanHosts, PairingSecret, pairingText } from './pairing'

export const TCP_PORTS = [47800, 47801, 47802, 47803, 47804, 47805]
const MAX_BODY = 5 * 1024 * 1024
/** Above this, a refused upload is cut instead of being drained. */
const MAX_DRAIN = 4 * MAX_BODY

interface Options {
  /** A getter, because restoring a backup replaces the store. */
  store: () => Store
  onChange?: () => void
  ports?: number[]
  udpPort?: number
  hosts?: () => string[]
  now?: () => Date
}

class Refusal {
  constructor(readonly status: number, readonly code: string) {}
}

/**
 * An oversized body is read to its end before it is refused. Answering while the phone
 * is still sending makes Windows reset the connection, and the phone never sees the 413.
 */
function readBody(request: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    request.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > MAX_DRAIN) request.destroy()
      else if (size > MAX_BODY) chunks.length = 0
      else chunks.push(chunk)
    })
    request.on('end', () => (size > MAX_BODY ? reject(new Refusal(413, 'too_large')) : resolve(Buffer.concat(chunks))))
    request.on('error', reject)
    request.on('close', () => reject(new Refusal(400, 'invalid')))
  })
}

function reply(response: ServerResponse, status: number, body: Buffer | object): void {
  if (response.headersSent || response.destroyed) return
  const binary = Buffer.isBuffer(body)
  const data = binary ? body : Buffer.from(JSON.stringify(body))
  response.writeHead(status, {
    'Content-Type': binary ? 'application/octet-stream' : 'application/json',
    'Content-Length': data.length,
    Connection: 'close'
  })
  response.end(data)
}

function parseJson(data: Buffer): unknown {
  try {
    return JSON.parse(data.toString('utf8'))
  } catch {
    throw new Refusal(400, 'invalid')
  }
}

export class SyncServer {
  private server: Server | null = null
  private udp: Socket | null = null
  private secret: PairingSecret
  private error: string | null = null
  port = 0

  constructor(private options: Options) {
    this.secret = new PairingSecret(options.now)
  }

  get udpPort(): number {
    return this.udp?.address().port ?? 0
  }

  /** Never rejects: a failure shows in status().error. */
  async start(): Promise<void> {
    for (const port of this.options.ports ?? TCP_PORTS) {
      const server = createServer((request, response) => void this.handle(request, response))
      server.requestTimeout = 30_000
      server.headersTimeout = 10_000
      server.timeout = 60_000
      const listening = await new Promise<boolean>((resolve) => {
        server.once('error', () => resolve(false))
        server.listen(port, '0.0.0.0', () => resolve(true))
      })
      if (!listening) continue
      server.removeAllListeners('error')
      server.on('error', () => {})
      this.server = server
      this.port = (server.address() as AddressInfo).port
      this.error = null
      this.udp = await startDiscovery(this.options.udpPort ?? DISCOVERY_PORT, () => this.options.store().pcId, this.port)
      return
    }
    this.error = 'La réception depuis le téléphone n’a pas pu démarrer. Redémarrez l’ordinateur puis réessayez.'
  }

  async stop(): Promise<void> {
    this.udp?.close()
    this.udp = null
    const server = this.server
    this.server = null
    if (!server) return
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
  }

  status(): SyncStatus {
    const phones = this.options.store().phones()
    return {
      running: this.server !== null,
      error: this.error,
      phones: phones.map(({ key: _key, ...phone }) => phone),
      lastSyncAt: phones.reduce<string | null>((last, p) => (p.lastSyncAt && (!last || p.lastSyncAt > last) ? p.lastSyncAt : last), null)
    }
  }

  /** New single-use secret; returns the text of the QR code. */
  startPairing(): { text: string; expiresAt: string } {
    if (!this.server) throw new UserError(this.error ?? 'La réception depuis le téléphone n’est pas démarrée.')
    const hosts = (this.options.hosts ?? lanHosts)()
    if (hosts.length === 0) throw new UserError('Connectez l’ordinateur au réseau Wi-Fi puis réessayez.')
    const { secret, expiresAt } = this.secret.create()
    return { text: pairingText({ pc: this.options.store().pcId, hosts, port: this.port, secret }), expiresAt }
  }

  private async handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    response.on('error', () => {})
    try {
      const path = request.url ?? ''
      if (request.method === 'GET' && path === '/v1/ping') {
        return reply(response, 200, { app: 'client-portfolio', v: 1, pc: this.options.store().pcId })
      }
      const body = await readBody(request)
      if (request.method !== 'POST' || !['/v1/pair', '/v1/ping', '/v1/clients'].includes(path)) throw new Refusal(404, 'not_found')
      reply(response, 200, this.post(path, String(request.headers['x-device'] ?? ''), body))
    } catch (error) {
      // Never log here: errors may carry client data.
      const refusal = error instanceof Refusal ? error : new Refusal(500, 'failed')
      reply(response, refusal.status, { error: refusal.code })
    }
    request.resume()
  }

  /** Synchronous, so a pairing secret cannot be used twice. */
  private post(path: string, device: string, body: Buffer): Buffer {
    const store = this.options.store()
    const pairing = path === '/v1/pair'
    let key: Buffer
    if (pairing) {
      const secret = this.secret.get()
      if (!secret) throw new Refusal(403, 'pairing_expired')
      if (device !== 'pairing') throw new Refusal(401, 'unauthorized')
      key = secret
    } else {
      const phone = store.phones().find((p) => p.id === device)
      if (!phone) throw new Refusal(401, 'unauthorized')
      key = Buffer.from(phone.key, 'base64url')
    }

    let plaintext: Buffer
    try {
      plaintext = decrypt(key, body, requestAad(path, device))
    } catch {
      throw new Refusal(401, 'unauthorized')
    }
    const data = parseJson(plaintext)
    const answer = (value: object) => encrypt(key, Buffer.from(JSON.stringify(value)), responseAad(path, device, body))

    if (pairing) {
      const name = (data as { name?: unknown } | null)?.name
      if (typeof name !== 'string' || !name.trim() || name.length > 100) throw new Refusal(400, 'invalid')
      const newKey = randomBytes(32).toString('base64url')
      const id = store.addPhone(name.trim(), newKey)
      this.secret.clear()
      this.options.onChange?.()
      return answer({ device: id, key: newKey })
    }

    let result: object = { ok: true }
    if (path === '/v1/clients') {
      const client = parseIncoming(data)
      if (!client) throw new Refusal(400, 'invalid')
      result = { status: store.receive(client, 'phone') === 'already' ? 'already' : 'saved' }
    }
    store.touchPhone(device)
    this.options.onChange?.()
    return answer(result)
  }
}
