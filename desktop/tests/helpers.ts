import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach } from 'vitest'
import { Store } from '../src/main/store'

const dirs: string[] = []
const stores: Store[] = []

afterEach(() => {
  stores.splice(0).forEach((store) => store.close())
  dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }))
})

export function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'cp-'))
  dirs.push(dir)
  return dir
}

export function openStore(dir = join(tempDir(), 'data'), now?: () => Date): Store {
  const store = new Store(dir, now)
  stores.push(store)
  return store
}

export const jpeg = (mark = 1): Uint8Array => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, mark, 0xff, 0xd9])

export const incoming = (over: Record<string, unknown> = {}) => ({
  id: '7f8a4c1e-1f0e-4d55-9d0b-0c2f8a5e6b77',
  name: 'Hédi Trabelsi',
  phone: '98 000 104',
  address: 'Rue de la Gare, El Hencha',
  tags: ['Filtres'],
  createdAt: '2026-12-30T15:20:00Z',
  photo: null as Uint8Array | null,
  ...over
})
