import { randomUUID } from 'node:crypto'
import { mkdirSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { cityOf, cleanTags, phoneKey } from '../shared/clients'
import { FEATURES } from '../shared/features'
import type { Client, ClientInput, Duplicate, PairedPhone } from '../shared/types'
import { UserError } from './errors'
import { writeFileSafe } from './files'
import { checkPhoto, parseInput, type IncomingClient } from './validate'

export const SCHEMA_VERSION = 1

export type ReceiveResult = 'saved' | 'duplicate' | 'already'

export interface Phone extends PairedPhone {
  /** AES key, base64url. */
  key: string
}

interface Row {
  id: string
  name: string
  phone: string
  address: string
  tags: string
  photo: string | null
  created_at: string
  updated_at: string
  source: Client['source']
  received_at: string | null
  duplicate_of: string | null
}

const COLUMNS = ['id', 'name', 'phone', 'address', 'tags', 'photo', 'created_at', 'updated_at', 'source', 'received_at', 'duplicate_of'] as const

const NOT_FOUND = 'Ce client est introuvable.'

function toClient(row: Row): Client {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    address: row.address,
    city: cityOf(row.address),
    tags: JSON.parse(row.tags) as string[],
    photo: row.photo,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    source: row.source,
    receivedAt: row.received_at
  }
}

export class Store {
  readonly dataDir: string
  readonly photoDir: string
  readonly pcId: string
  private db: DatabaseSync
  /** Rows as they were before the last change, null when they did not exist. */
  private previous: Map<string, Row | null> | null = null

  constructor(dataDir: string, private now: () => Date = () => new Date()) {
    this.dataDir = dataDir
    this.photoDir = join(dataDir, 'photos')
    mkdirSync(this.photoDir, { recursive: true })
    this.db = new DatabaseSync(join(dataDir, 'clients.db'))
    try {
      this.db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON')
      this.migrate()
      if (!this.getSetting('pcId')) this.setSetting('pcId', randomUUID())
      this.pcId = this.getSetting('pcId')!
    } catch (error) {
      this.db.close()
      throw error
    }
  }

  private migrate(): void {
    const version = (this.db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version
    if (version > SCHEMA_VERSION) throw new UserError('Ces données viennent d’une version plus récente de l’application.')
    if (version === 0) {
      this.transaction(() =>
        this.db.exec(`
          CREATE TABLE clients (
            id TEXT PRIMARY KEY, name TEXT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL,
            tags TEXT NOT NULL, photo TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
            source TEXT NOT NULL, received_at TEXT, duplicate_of TEXT REFERENCES clients(id)
          );
          CREATE INDEX clients_duplicate ON clients(duplicate_of);
          CREATE TABLE received (id TEXT PRIMARY KEY);
          CREATE TABLE phones (id TEXT PRIMARY KEY, name TEXT NOT NULL, key TEXT NOT NULL, paired_at TEXT NOT NULL, last_sync_at TEXT);
          CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
          PRAGMA user_version = 1;
        `)
      )
    }
  }

  private transaction<T>(work: () => T): T {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const result = work()
      this.db.exec('COMMIT')
      return result
    } catch (error) {
      if (this.db.isTransaction) this.db.exec('ROLLBACK')
      throw error
    }
  }

  close(): void {
    if (this.db.isOpen) this.db.close()
  }

  /** Consistent copy of the database in a file that must not exist. */
  vacuumInto(path: string): void {
    this.db.prepare('VACUUM INTO ?').run(path)
  }

  getSetting(key: string): string | null {
    const row = this.db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined
    return row?.value ?? null
  }

  setSetting(key: string, value: string): void {
    this.db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value)
  }

  private row(id: string): Row | null {
    return (this.db.prepare('SELECT * FROM clients WHERE id = ?').get(id) as Row | undefined) ?? null
  }

  private existing(id: string): Row {
    const row = this.row(id)
    if (!row) throw new UserError(NOT_FOUND)
    return row
  }

  private put(row: Row): void {
    const updates = COLUMNS.slice(1).map((c) => `${c} = excluded.${c}`)
    this.db
      .prepare(`INSERT INTO clients (${COLUMNS.join()}) VALUES (${COLUMNS.map(() => '?').join()}) ON CONFLICT(id) DO UPDATE SET ${updates.join()}`)
      .run(...COLUMNS.map((c) => row[c]))
  }

  private remove(id: string): void {
    this.db.prepare('DELETE FROM clients WHERE id = ?').run(id)
  }

  /** Writes the photo before any row mentions it. */
  private savePhoto(bytes: Uint8Array | null | undefined): string | null {
    if (!bytes) return null
    checkPhoto(bytes)
    const name = `${randomUUID()}.jpg`
    writeFileSafe(join(this.photoDir, name), bytes)
    return name
  }

  clients(): Client[] {
    const where = FEATURES.duplicateMerge ? 'WHERE duplicate_of IS NULL' : ''
    return (this.db.prepare(`SELECT * FROM clients ${where}`).all() as unknown as Row[]).map(toClient)
  }

  duplicates(): Duplicate[] {
    if (!FEATURES.duplicateMerge) return []
    const rows = this.db.prepare('SELECT * FROM clients WHERE duplicate_of IS NOT NULL ORDER BY received_at').all() as unknown as Row[]
    return rows.map((row) => ({ received: toClient(row), existing: toClient(this.existing(row.duplicate_of!)) }))
  }

  create(value: ClientInput): Client {
    const input = parseInput(value)
    const id = randomUUID()
    const date = this.now().toISOString()
    const row: Row = {
      id,
      name: input.name,
      phone: input.phone,
      address: input.address,
      tags: JSON.stringify(input.tags),
      photo: this.savePhoto(input.photo),
      created_at: date,
      updated_at: date,
      source: 'pc',
      received_at: null,
      duplicate_of: null
    }
    this.put(row)
    this.previous = new Map([[id, null]])
    return toClient(row)
  }

  update(id: string, value: ClientInput): Client {
    const input = parseInput(value)
    const before = this.existing(id)
    const row: Row = {
      ...before,
      name: input.name,
      phone: input.phone,
      address: input.address,
      tags: JSON.stringify(input.tags),
      photo: input.photo === undefined ? before.photo : this.savePhoto(input.photo),
      updated_at: this.now().toISOString()
    }
    this.put(row)
    this.previous = new Map([[id, before]])
    return toClient(row)
  }

  delete(id: string): void {
    const row = this.existing(id)
    const dependents = this.db.prepare('SELECT * FROM clients WHERE duplicate_of = ?').all(id) as unknown as Row[]
    this.transaction(() => {
      for (const dependent of dependents) this.put({ ...dependent, duplicate_of: null })
      this.remove(id)
    })
    this.previous = new Map([row, ...dependents].map((r) => [r.id, r]))
  }

  private pending(receivedId: string): Row {
    const row = this.row(receivedId)
    if (!row?.duplicate_of) throw new UserError('Ce doublon n’existe plus.')
    return row
  }

  merge(receivedId: string): Client {
    const received = this.pending(receivedId)
    const before = this.existing(received.duplicate_of!)
    const row: Row = {
      ...before,
      phone: before.phone || received.phone,
      address: before.address || received.address,
      tags: JSON.stringify(cleanTags([...(JSON.parse(before.tags) as string[]), ...(JSON.parse(received.tags) as string[])])),
      photo: received.photo ?? before.photo,
      updated_at: this.now().toISOString()
    }
    this.transaction(() => {
      this.put(row)
      this.remove(receivedId)
    })
    this.previous = new Map([[before.id, before], [receivedId, received]])
    return toClient(row)
  }

  keepBoth(receivedId: string): Client {
    const before = this.pending(receivedId)
    const row = { ...before, duplicate_of: null }
    this.put(row)
    this.previous = new Map([[receivedId, before]])
    return toClient(row)
  }

  undo(): void {
    const previous = this.previous
    if (!previous) throw new UserError('Il n’y a rien à annuler.')
    this.transaction(() => {
      this.db.exec('PRAGMA defer_foreign_keys = ON')
      for (const [id, row] of previous) {
        if (row) this.put(row)
        else {
          // Clients received since then may point at the one being removed.
          this.db.prepare('UPDATE clients SET duplicate_of = NULL WHERE duplicate_of = ?').run(id)
          this.remove(id)
        }
      }
    })
    this.previous = null
  }

  /** Clients and pending duplicates. */
  count(): number {
    return (this.db.prepare('SELECT count(*) AS n FROM clients').get() as { n: number }).n
  }

  /**
   * Phones and settings stay. A file imported before can be imported again; what came over
   * Wi-Fi stays known, so that a phone sending it again does not bring it back.
   */
  deleteAll(): number {
    const rows = this.db.prepare('SELECT * FROM clients').all() as unknown as Row[]
    this.transaction(() => {
      this.db.exec('PRAGMA defer_foreign_keys = ON')
      this.db.exec("DELETE FROM received WHERE id IN (SELECT id FROM clients WHERE source = 'usb')")
      this.db.exec('DELETE FROM clients')
    })
    this.previous = new Map(rows.map((row) => [row.id, row]))
    return rows.length
  }

  /** A client coming from the phone. Never touches the undo history. */
  receive(client: IncomingClient, source: 'phone' | 'usb'): ReceiveResult {
    return this.receiveAll([client], source)[0]
  }

  /** One transaction for all of them, which makes a large import much faster. */
  receiveAll(clients: IncomingClient[], source: 'phone' | 'usb'): ReceiveResult[] {
    const known = this.db.prepare('SELECT 1 FROM received WHERE id = ? UNION SELECT 1 FROM clients WHERE id = ?')
    const isKnown = (id: string) => known.get(id, id) !== undefined
    const photos = clients.map((client) => (isKnown(client.id) ? null : this.savePhoto(client.photo)))
    return this.transaction(() => {
      const owners = new Map<string, string>()
      const rows = this.db.prepare('SELECT id, phone FROM clients WHERE duplicate_of IS NULL ORDER BY created_at').all() as unknown as Row[]
      for (const row of rows) {
        const key = phoneKey(row.phone)
        if (key && !owners.has(key)) owners.set(key, row.id)
      }
      return clients.map((client, i) => {
        // Checked again: the same id may come twice.
        if (isKnown(client.id)) return 'already'
        const key = phoneKey(client.phone)
        const match = FEATURES.duplicateMerge && key ? owners.get(key) : undefined
        if (key && !owners.has(key)) owners.set(key, client.id)
        const date = this.now().toISOString()
        this.put({
          id: client.id,
          name: client.name,
          phone: client.phone,
          address: client.address,
          tags: JSON.stringify(client.tags),
          photo: photos[i],
          created_at: client.createdAt,
          updated_at: date,
          source,
          received_at: date,
          duplicate_of: match ?? null
        })
        this.db.prepare('INSERT INTO received (id) VALUES (?)').run(client.id)
        return match ? 'duplicate' : 'saved'
      })
    })
  }

  phones(): Phone[] {
    return this.db
      .prepare('SELECT id, name, key, paired_at AS pairedAt, last_sync_at AS lastSyncAt FROM phones ORDER BY paired_at')
      .all()
      .map((row) => ({ ...row }) as unknown as Phone)
  }

  addPhone(name: string, key: string): string {
    const id = randomUUID()
    this.db.prepare('INSERT INTO phones (id, name, key, paired_at) VALUES (?, ?, ?, ?)').run(id, name, key, this.now().toISOString())
    return id
  }

  removePhone(id: string): void {
    this.db.prepare('DELETE FROM phones WHERE id = ?').run(id)
  }

  touchPhone(id: string): void {
    this.db.prepare('UPDATE phones SET last_sync_at = ? WHERE id = ?').run(this.now().toISOString(), id)
  }

  photosInUse(): string[] {
    const rows = this.db.prepare('SELECT photo FROM clients WHERE photo IS NOT NULL').all() as { photo: string }[]
    return rows.map((row) => row.photo)
  }

  /** Only at startup, so that undo can still bring a photo back. */
  collectGarbage(): void {
    const rows = this.db.prepare('SELECT photo FROM clients').all() as unknown as Row[]
    // An empty file of clients may mean a lost database: keep every photo then.
    if (rows.length === 0) return
    const used = new Set(rows.map((row) => row.photo))
    for (const file of readdirSync(this.photoDir)) {
      if (!used.has(file) && /\.(jpg|tmp)$/.test(file)) rmSync(join(this.photoDir, file), { force: true })
    }
  }
}
