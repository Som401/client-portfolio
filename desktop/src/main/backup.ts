import { existsSync, mkdirSync, readdirSync, readFileSync, copyFileSync, renameSync, rmSync, statSync } from 'node:fs'
import { copyFile, open, readdir, rename, rm } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { BackupStatus } from '../shared/types'
import { UserError } from './errors'
import { writeFileSafe } from './files'
import { SCHEMA_VERSION, Store } from './store'

export const BACKUP_DIR = 'Sauvegarde clients'
const KEPT_COPIES = 14
const RETRY_MS = 60 * 60 * 1000
const DATED = /^clients-\d{4}-\d{2}-\d{2}\.db$/

/** Holds the open store, which a restore replaces. */
export interface Data {
  store: Store
}

interface Options {
  onChange?: () => void
  now?: () => Date
  /** The same folder on the other drives, for when Windows changes the letter. */
  otherDrives?: (folder: string) => string[]
}

export function windowsDrives(folder: string): string[] {
  if (!/^[a-z]:/i.test(folder)) return []
  const current = folder[0].toUpperCase()
  return [...'CDEFGHIJKLMNOPQRSTUVWXYZ'].filter((letter) => letter !== current).map((letter) => letter + folder.slice(1))
}

const pad = (n: number) => String(n).padStart(2, '0')
const localDay = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`

/** The most recent 12:00, local time. */
export function lastNoon(now: Date): Date {
  const noon = new Date(now)
  noon.setHours(12, 0, 0, 0)
  if (noon > now) noon.setDate(noon.getDate() - 1)
  return noon
}

function markerPc(folder: string): string | null {
  try {
    return (JSON.parse(readFileSync(join(folder, BACKUP_DIR, 'sauvegarde.json'), 'utf8')) as { pcId: string }).pcId
  } catch {
    return null
  }
}

async function copySafe(from: string, to: string): Promise<void> {
  const temp = `${to}.tmp`
  await copyFile(from, temp)
  const handle = await open(temp, 'r+')
  try {
    await handle.sync()
  } finally {
    await handle.close()
  }
  await rename(temp, to)
}

export class Backup {
  private running: Promise<void> | null = null
  private timer: NodeJS.Timeout | null = null
  private failedAt = 0
  private wasAvailable = false
  private now: () => Date
  private otherDrives: (folder: string) => string[]

  constructor(private data: Data, private options: Options = {}) {
    this.now = options.now ?? (() => new Date())
    this.otherDrives = options.otherDrives ?? windowsDrives
  }

  /** Where the chosen folder is right now, null when its drive is not there. */
  private locate(): string | null {
    const { store } = this.data
    const folder = store.getSetting('backupFolder')
    if (!folder) return null
    if (markerPc(folder) === store.pcId) return folder
    const moved = this.otherDrives(folder).find((candidate) => markerPc(candidate) === store.pcId)
    return moved ?? (existsSync(folder) ? folder : null)
  }

  status(): BackupStatus {
    const { store } = this.data
    return {
      folder: store.getSetting('backupFolder'),
      available: this.locate() !== null,
      lastAt: store.getSetting('backupLastAt'),
      lastError: store.getSetting('backupError') || null
    }
  }

  choose(folder: string): BackupStatus {
    const chosen = basename(folder) === BACKUP_DIR ? dirname(folder) : resolve(folder)
    const { store } = this.data
    store.setSetting('backupFolder', chosen)
    store.setSetting('backupLastAt', '')
    store.setSetting('backupError', '')
    this.failedAt = 0
    this.options.onChange?.()
    return this.status()
  }

  /** Resolves when no backup is being written. */
  async idle(): Promise<void> {
    await this.running?.catch(() => {})
  }

  run(): Promise<void> {
    this.running ??= this.write().finally(() => {
      this.running = null
    })
    return this.running
  }

  private async write(): Promise<void> {
    const { store } = this.data
    const folder = this.locate()
    if (!folder) {
      throw new UserError(
        store.getSetting('backupFolder') ? 'Branchez la clé USB de sauvegarde puis réessayez.' : 'Choisissez d’abord un dossier de sauvegarde.'
      )
    }
    try {
      const owner = markerPc(folder)
      // A new PC must not overwrite the backup it may want to restore.
      if (owner && owner !== store.pcId) {
        throw new UserError('Ce dossier contient la sauvegarde d’un autre ordinateur. Restaurez-la ou choisissez un autre dossier.')
      }
      const target = join(folder, BACKUP_DIR)
      mkdirSync(join(target, 'photos'), { recursive: true })
      const date = this.now()
      const temp = join(target, 'clients.db.tmp')
      rmSync(temp, { force: true })
      // Snapshot first: every photo it mentions is already on disk.
      store.vacuumInto(temp)

      const present = new Set(await readdir(join(target, 'photos')))
      for (const file of await readdir(store.photoDir)) {
        if (file.endsWith('.jpg') && !present.has(file)) await copySafe(join(store.photoDir, file), join(target, 'photos', file))
      }

      await rename(temp, join(target, 'clients.db'))
      await copySafe(join(target, 'clients.db'), join(target, `clients-${localDay(date)}.db`))
      const dated = (await readdir(target)).filter((file) => DATED.test(file)).sort()
      for (const file of dated.slice(0, -KEPT_COPIES)) await rm(join(target, file), { force: true })
      writeFileSafe(join(target, 'sauvegarde.json'), JSON.stringify({ pcId: store.pcId, date: date.toISOString() }))

      if (folder !== store.getSetting('backupFolder')) store.setSetting('backupFolder', folder)
      store.setSetting('backupLastAt', date.toISOString())
      store.setSetting('backupError', '')
      this.failedAt = 0
    } catch (error) {
      const message = error instanceof UserError ? error.message : 'La sauvegarde a échoué. Vérifiez la clé USB et la place disponible.'
      store.setSetting('backupError', message)
      this.failedAt = this.now().getTime()
      throw new UserError(message)
    } finally {
      this.options.onChange?.()
    }
  }

  /** Called every minute. Silent when the drive is unplugged. */
  async tick(): Promise<void> {
    if (this.running) return
    const { store } = this.data
    const available = this.locate() !== null
    if (available !== this.wasAvailable) {
      this.wasAvailable = available
      this.options.onChange?.()
    }
    const last = store.getSetting('backupLastAt')
    // An empty file never replaces a good copy on its own; the button still does.
    if (last && store.count() === 0) return
    const due = !last || Date.parse(last) < lastNoon(this.now()).getTime()
    if (!available || !due || this.now().getTime() - this.failedAt < RETRY_MS) return
    await this.run().catch(() => {})
  }

  start(): void {
    void this.tick().catch(() => {})
    this.timer = setInterval(() => void this.tick().catch(() => {}), 60_000)
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }
}

/**
 * Copy of the database and its photos next to the data, before deleting everything.
 * "Restaurer une sauvegarde" accepts this folder. Synchronous, so nothing arrives meanwhile.
 */
export function copyBeforeDeletion(store: Store, now: Date = new Date()): string {
  const target = `${store.dataDir}-avant-suppression-${now.toISOString().replace(/[:.]/g, '-')}`
  try {
    mkdirSync(join(target, 'photos'), { recursive: true })
    store.vacuumInto(join(target, 'clients.db'))
    for (const photo of store.photosInUse()) {
      const from = join(store.photoDir, photo)
      if (existsSync(from)) copyFileSync(from, join(target, 'photos', photo))
    }
    return target
  } catch {
    rmSync(target, { recursive: true, force: true })
    throw new UserError('La copie de sécurité a échoué, donc rien n’a été supprimé. Vérifiez la place disponible sur ce PC.')
  }
}

/** Throws unless the file is a healthy database that this version can open. */
function checkDatabase(path: string): void {
  const db = new DatabaseSync(path)
  try {
    const check = db.prepare('PRAGMA integrity_check').get() as { integrity_check: string }
    const version = (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version
    if (check.integrity_check !== 'ok') throw new UserError('Cette sauvegarde est abîmée. Essayez une autre sauvegarde.')
    if (version > SCHEMA_VERSION) throw new UserError('Cette sauvegarde vient d’une version plus récente de l’application.')
    if (version < 1) throw new UserError('Ce dossier ne contient pas une sauvegarde de clients.')
    for (const table of ['clients', 'received', 'phones', 'settings']) db.prepare(`SELECT 1 FROM ${table} LIMIT 1`).get()
  } finally {
    db.close()
  }
}

/** Not fs.cpSync: it has had trouble with accented Windows paths. */
function copyTree(from: string, to: string, skip: string): void {
  mkdirSync(to, { recursive: true })
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    const source = join(from, entry.name)
    if (source.startsWith(skip)) continue
    if (entry.isDirectory()) copyTree(source, join(to, entry.name), skip)
    else copyFileSync(source, join(to, entry.name))
  }
}

/** Synchronous on purpose: nothing else can use the store meanwhile. Call Backup.idle() first. */
export function restore(data: Data, chosen: string, now: Date = new Date()): void {
  const source = [join(chosen, BACKUP_DIR), chosen].find((dir) => existsSync(join(dir, 'clients.db')))
  if (!source) throw new UserError('Ce dossier ne contient pas de sauvegarde de clients.')

  const { dataDir, photoDir } = data.store
  const live = join(dataDir, 'clients.db')
  const staged = join(dataDir, 'restauration.db')
  const dropStaged = () => ['', '-wal', '-shm'].forEach((end) => rmSync(staged + end, { force: true }))

  try {
    dropStaged()
    // Checked on a local copy, so nothing is written on the drive.
    copyFileSync(join(source, 'clients.db'), staged)
    checkDatabase(staged)
  } catch (error) {
    dropStaged()
    throw error instanceof UserError ? error : new UserError('Cette sauvegarde est abîmée ou illisible.')
  }

  const safety = `${dataDir}-avant-restauration-${now.toISOString().replace(/[:.]/g, '-')}`
  let closed = false
  let swapped = false
  try {
    data.store.close()
    closed = true
    copyTree(dataDir, safety, staged)
    const photos = join(source, 'photos')
    if (existsSync(photos)) {
      for (const file of readdirSync(photos)) {
        const to = join(photoDir, file)
        if (!file.endsWith('.jpg') || (existsSync(to) && statSync(to).size === statSync(join(photos, file)).size)) continue
        copyFileSync(join(photos, file), `${to}.tmp`)
        renameSync(`${to}.tmp`, to)
      }
    }
    swapped = true
    for (const end of ['-wal', '-shm']) rmSync(live + end, { force: true })
    renameSync(staged, live)
    data.store = new Store(dataDir)
    // The drive may have another letter than when the backup was made.
    if (basename(source) === BACKUP_DIR) data.store.setSetting('backupFolder', dirname(resolve(source)))
    data.store.setSetting('backupError', '')
  } catch {
    dropStaged()
    if (closed) {
      data.store.close()
      if (swapped) {
        const saved = join(safety, 'clients.db')
        for (const end of ['-wal', '-shm']) rmSync(live + end, { force: true })
        copyFileSync(saved, live)
        for (const end of ['-wal', '-shm']) if (existsSync(saved + end)) copyFileSync(saved + end, live + end)
      }
      data.store = new Store(dataDir)
    }
    throw new UserError('La restauration a échoué. Vos données actuelles sont conservées.')
  }
}
