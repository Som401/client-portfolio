import { randomBytes } from 'node:crypto'
import { networkInterfaces } from 'node:os'
import QRCode from 'qrcode'

const VALID_MS = 10 * 60 * 1000
const VIRTUAL = /vethernet|virtualbox|vmware|vmnet|wsl|teamviewer|vpn|hyper-?v|docker/i

/** The one pending pairing secret. */
export class PairingSecret {
  private current: { secret: Buffer; expiresAt: number } | null = null

  constructor(private now: () => Date = () => new Date()) {}

  /** Cancels the previous secret. */
  create(): { secret: Buffer; expiresAt: string } {
    const expiresAt = this.now().getTime() + VALID_MS
    this.current = { secret: randomBytes(32), expiresAt }
    return { secret: this.current.secret, expiresAt: new Date(expiresAt).toISOString() }
  }

  get(): Buffer | null {
    return this.current && this.now().getTime() < this.current.expiresAt ? this.current.secret : null
  }

  clear(): void {
    this.current = null
  }
}

/** IPv4 addresses of this PC, the most likely to be on the Wi-Fi first. */
export function lanHosts(interfaces = networkInterfaces()): string[] {
  const rank = (name: string, address: string) => (VIRTUAL.test(name) ? 2 : 0) + (address.startsWith('192.168.') ? 0 : 1)
  return Object.entries(interfaces)
    .flatMap(([name, addresses]) =>
      (addresses ?? [])
        .filter((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.'))
        .map((a) => ({ address: a.address, rank: rank(name, a.address) }))
    )
    .sort((a, b) => a.rank - b.rank)
    .map((a) => a.address)
}

export function pairingText(info: { pc: string; hosts: string[]; port: number; secret: Buffer }): string {
  const json = JSON.stringify({ v: 1, pc: info.pc, hosts: info.hosts, port: info.port, secret: info.secret.toString('base64url') })
  return `clientportfolio://pair?d=${Buffer.from(json).toString('base64url')}`
}

const MODULE_PX = 5

/** SVG with a whole number of pixels for each module, so that a phone camera reads it easily. */
export async function qrDataUrl(text: string): Promise<string> {
  const margin = 4
  const modules = QRCode.create(text, { errorCorrectionLevel: 'M' }).modules.size + 2 * margin
  const svg = await QRCode.toString(text, { type: 'svg', errorCorrectionLevel: 'M', margin, width: modules * MODULE_PX })
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`
}
