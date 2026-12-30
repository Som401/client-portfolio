import { cleanTags } from '../shared/clients'
import type { ClientInput } from '../shared/types'
import { UserError } from './errors'

export const MAX_PHOTO_BYTES = 3 * 1024 * 1024
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?Z$/
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/
const LIMITS = { name: 200, phone: 50, address: 500, tags: 50, tag: 100 }

export const isJpeg = (bytes: Uint8Array): boolean =>
  bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff

export function checkPhoto(bytes: Uint8Array): void {
  if (!isJpeg(bytes)) throw new UserError('La photo doit être une image JPEG.')
  if (bytes.length > MAX_PHOTO_BYTES) throw new UserError('La photo est trop grande (3 Mo maximum).')
}

const isText = (value: unknown, max: number): value is string => typeof value === 'string' && value.length <= max

const isTags = (value: unknown): value is string[] =>
  Array.isArray(value) && value.length <= LIMITS.tags && value.every((tag) => isText(tag, LIMITS.tag))

/** Checks what the window sends, and returns a clean copy. */
export function parseInput(value: unknown): ClientInput {
  const input = value as Partial<ClientInput> | null
  if (!input || typeof input !== 'object') throw new UserError('Les données du client sont incorrectes.')
  const { name, phone, address, tags, photo } = input
  if (typeof name !== 'string' || !name.trim()) throw new UserError('Écrivez le nom du client.')
  if (name.trim().length > LIMITS.name) throw new UserError('Le nom est trop long.')
  if (!isText(phone, LIMITS.phone)) throw new UserError('Le numéro de téléphone est trop long.')
  if (!isText(address, LIMITS.address)) throw new UserError('L’adresse est trop longue.')
  if (!isTags(tags)) throw new UserError('Les mots-clés sont trop nombreux ou trop longs.')
  if (photo !== undefined && photo !== null) {
    if (!(photo instanceof Uint8Array)) throw new UserError('La photo doit être une image JPEG.')
    checkPhoto(photo)
  }
  return { name: name.trim(), phone: phone.trim(), address: address.trim(), tags: cleanTags(tags), photo }
}

export interface IncomingClient {
  id: string
  name: string
  phone: string
  address: string
  tags: string[]
  createdAt: string
  photo: Uint8Array | null
}

/** One entry from the phone (Wi-Fi or USB file), see docs/sync-protocol.md section 4. null if invalid. */
export function parseIncoming(value: unknown): IncomingClient | null {
  if (!value || typeof value !== 'object') return null
  const { id, name, phone, address, tags, createdAt, photo } = value as Record<string, unknown>
  if (typeof id !== 'string' || !UUID.test(id)) return null
  if (typeof name !== 'string' || !name.trim() || name.trim().length > LIMITS.name) return null
  if (!isText(phone, LIMITS.phone) || !isText(address, LIMITS.address) || !isTags(tags)) return null
  if (typeof createdAt !== 'string' || !ISO_UTC.test(createdAt) || Number.isNaN(Date.parse(createdAt))) return null
  let bytes: Buffer | null = null
  if (photo !== null && photo !== undefined) {
    if (typeof photo !== 'string' || photo.length > Math.ceil(MAX_PHOTO_BYTES / 3) * 4 || !BASE64.test(photo)) return null
    bytes = Buffer.from(photo, 'base64')
    if (!isJpeg(bytes) || bytes.length > MAX_PHOTO_BYTES) return null
  }
  return {
    id: id.toLowerCase(),
    name: name.trim(),
    phone: phone.trim(),
    address: address.trim(),
    tags: cleanTags(tags),
    createdAt,
    photo: bytes
  }
}
