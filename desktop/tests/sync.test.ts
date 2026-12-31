import { randomBytes } from 'node:crypto'
import { readdirSync } from 'node:fs'
import { request } from 'node:http'
import { createServer } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import { decrypt, encrypt } from '../src/main/sync/crypto'
import { lanHosts, pairingText, qrDataUrl } from '../src/main/sync/pairing'
import { SyncServer } from '../src/main/sync/server'
import { jpeg, openStore } from './helpers'
import { discover, newClient, pair, readQr, send } from './reference-phone'

const servers: SyncServer[] = []
afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.stop()))
})

async function setup(options: Partial<ConstructorParameters<typeof SyncServer>[0]> = {}) {
  const store = openStore()
  let time = Date.parse('2026-12-30T10:00:00Z')
  const server = new SyncServer({ store: () => store, ports: [0], udpPort: 0, hosts: () => ['127.0.0.1'], now: () => new Date(time), ...options })
  servers.push(server)
  await server.start()
  return { store, server, qr: () => server.startPairing().text, wait: (ms: number) => (time += ms) }
}

describe('encryption', () => {
  it('round trips and rejects a wrong key, AAD or content', () => {
    const key = randomBytes(32)
    const body = encrypt(key, Buffer.from('bonjour'), 'aad')
    expect(decrypt(key, body, 'aad').toString()).toBe('bonjour')
    expect(() => decrypt(randomBytes(32), body, 'aad')).toThrow()
    expect(() => decrypt(key, body, 'other')).toThrow()
    body[14] ^= 1
    expect(() => decrypt(key, body, 'aad')).toThrow()
    expect(() => decrypt(key, Buffer.alloc(5), 'aad')).toThrow()
  })
})

describe('sync with the reference phone', () => {
  it('pairs, sends a client with its photo and answers "already" on resend', async () => {
    let changes = 0
    const { store, server, qr } = await setup({ onChange: () => changes++ })
    const phone = await pair(qr())
    expect(phone.pc).toBe(store.pcId)
    expect((await send(phone.base, '/v1/ping', phone.device, phone.key, {})).data).toEqual({ ok: true })

    const client = newClient({ photo: Buffer.from(jpeg()).toString('base64') })
    expect((await send(phone.base, '/v1/clients', phone.device, phone.key, client)).data).toEqual({ status: 'saved' })
    expect((await send(phone.base, '/v1/clients', phone.device, phone.key, client)).data).toEqual({ status: 'already' })
    store.delete(client.id)
    expect((await send(phone.base, '/v1/clients', phone.device, phone.key, client)).data).toEqual({ status: 'already' })
    expect(store.clients()).toHaveLength(0)
    expect(readdirSync(store.photoDir)).toHaveLength(1)
    expect(server.status()).toMatchObject({ running: true, error: null, phones: [{ name: 'Samsung Galaxy A54' }] })
    expect(server.status().lastSyncAt).not.toBeNull()
    expect(server.status().phones[0]).not.toHaveProperty('key')
    expect(changes).toBeGreaterThan(3)
  })

  it('answers the unencrypted ping and the discovery broadcast', async () => {
    const { store, server } = await setup()
    const ping = await fetch(`http://127.0.0.1:${server.port}/v1/ping`)
    expect(await ping.json()).toEqual({ app: 'client-portfolio', v: 1, pc: store.pcId })
    expect(await discover(server.udpPort, store.pcId)).toEqual({ app: 'client-portfolio', v: 1, pc: store.pcId, port: server.port })
    await expect(discover(server.udpPort, 'another-pc')).rejects.toThrow('no answer')
    expect((await fetch(`http://127.0.0.1:${server.port}/nothing`)).status).toBe(404)
  })

  it('refuses a reused, replaced or expired pairing secret', async () => {
    const { qr, wait } = await setup()
    const first = qr()
    await pair(first)
    await expect(pair(first)).rejects.toThrow('pairing_expired')

    const replaced = qr()
    const current = qr()
    await expect(pair(replaced)).rejects.toThrow('unauthorized')
    wait(10 * 60 * 1000)
    await expect(pair(current)).rejects.toThrow('pairing_expired')
  })

  it('refuses a wrong key, an unknown device, a tampered, invalid or oversized body', async () => {
    const { store, qr } = await setup()
    const phone = await pair(qr())
    const post = (value: unknown, key = phone.key, device = phone.device, tamper?: (b: Buffer) => Buffer) =>
      send(phone.base, '/v1/clients', device, key, value, tamper)

    expect((await post(newClient(), randomBytes(32))).status).toBe(401)
    expect((await post(newClient(), phone.key, 'nobody')).status).toBe(401)
    const flip = (body: Buffer) => ((body[20] ^= 1), body)
    expect((await post(newClient(), phone.key, phone.device, flip)).status).toBe(401)
    for (const bad of [{ name: ' ' }, { id: '12' }, { createdAt: 'hier' }, { tags: 'x' }, { phone: '1'.repeat(51) }, { photo: 'aGVsbG8=' }]) {
      expect(await post(newClient(bad))).toEqual({ status: 400, data: { error: 'invalid' } })
    }
    const huge = await post(newClient({ address: 'x'.repeat(5 * 1024 * 1024) }))
    expect(huge).toEqual({ status: 413, data: { error: 'too_large' } })
    expect(store.clients()).toHaveLength(0)

    store.removePhone(phone.device)
    expect((await post(newClient())).status).toBe(401)
  })

  it('refuses an oversized body sent without a length', async () => {
    const { server } = await setup()
    const status = await new Promise((resolve) => {
      const req = request({ host: '127.0.0.1', port: server.port, path: '/v1/clients', method: 'POST' }, (res) => resolve(res.statusCode))
      req.on('error', () => {})
      for (let i = 0; i < 6; i++) req.write(Buffer.alloc(1024 * 1024))
      req.end()
    })
    expect(status).toBe(413)
  })

  it('answers "failed" when the PC cannot save', async () => {
    const { store, qr } = await setup()
    const phone = await pair(qr())
    store.receive = () => {
      throw new Error('disk full')
    }
    expect(await send(phone.base, '/v1/clients', phone.device, phone.key, newClient())).toEqual({ status: 500, data: { error: 'failed' } })
  })

  it('takes the next free port, keeps HTTP without UDP, and reports when no port is free', async () => {
    const blocker = createServer()
    await new Promise<void>((resolve) => blocker.listen(0, '0.0.0.0', resolve))
    const busy = (blocker.address() as { port: number }).port

    const fallback = await setup({ ports: [busy, 0] })
    expect(fallback.server.status().running).toBe(true)
    expect(fallback.server.port).not.toBe(busy)

    const noUdp = await setup({ udpPort: fallback.server.udpPort })
    expect(noUdp.server.status().running).toBe(true)
    expect(noUdp.server.udpPort).toBe(0)

    const none = await setup({ ports: [busy] })
    expect(none.server.status()).toMatchObject({ running: false, error: expect.stringContaining('téléphone') })
    expect(() => none.server.startPairing()).toThrow('téléphone')
    blocker.close()
  })

  it('puts the hosts in order in the QR code', async () => {
    const address = (value: string, internal = false) => [{ family: 'IPv4', address: value, internal }] as never
    const hosts = lanHosts({
      'vEthernet (WSL)': address('192.168.80.1'),
      Ethernet: address('10.0.0.5'),
      'Wi-Fi': address('192.168.1.20'),
      'Ethernet 2': address('169.254.3.3'),
      Loopback: address('127.0.0.1', true)
    })
    expect(hosts).toEqual(['192.168.1.20', '10.0.0.5', '192.168.80.1'])
    const { qr, store, server } = await setup({ hosts: () => hosts })
    expect(readQr(qr())).toMatchObject({ v: 1, pc: store.pcId, hosts, port: server.port })
  })
})

it('draws the QR code with whole pixels', async () => {
  const text = pairingText({ pc: '0b0e7c0e-5b7e-4b43-9a55-0f8f1f3f2a11', hosts: ['192.168.1.20', '10.0.0.5'], port: 47800, secret: Buffer.alloc(32, 7) })
  const svg = Buffer.from((await qrDataUrl(text)).split(',')[1], 'base64').toString()
  const width = Number(/ width="(\d+)"/.exec(svg)![1])
  const modules = Number(/viewBox="0 0 (\d+) /.exec(svg)![1])
  expect(width / modules).toBe(5)
})
