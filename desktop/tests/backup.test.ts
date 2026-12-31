import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { Backup, BACKUP_DIR, copyBeforeDeletion, lastNoon, restore, windowsDrives, type Data } from '../src/main/backup'
import { importFile } from '../src/main/importer'
import { setPassword } from '../src/main/password'
import { incoming, jpeg, openStore, tempDir } from './helpers'

function setup() {
  const root = tempDir()
  const data: Data = { store: openStore(join(root, 'data')) }
  const drive = join(root, 'E')
  const usb = join(drive, 'copies')
  mkdirSync(usb, { recursive: true })
  let time = new Date(2026, 11, 30, 13, 0)
  const otherDrive = join(root, 'F')
  const backup = new Backup(data, { now: () => time, otherDrives: () => [join(otherDrive, 'copies')] })
  return { root, data, drive, otherDrive, usb, backup, target: join(usb, BACKUP_DIR), at: (d: Date) => (time = d) }
}

const client = { name: 'Lotfi Masmoudi', phone: '98 000 109', address: 'Skhira', tags: [] }

describe('backup', () => {
  it('writes the database, a dated copy, the photos and the marker, and restores them', async () => {
    const { root, data, usb, target, backup } = setup()
    const saved = data.store.create({ ...client, photo: jpeg() })
    const pcId = data.store.pcId
    await setPassword(data.store.dataDir, 'abc')
    backup.choose(usb)
    await backup.run()
    expect(readdirSync(target).sort()).toEqual(['clients-2026-12-30.db', 'clients.db', 'photos', 'sauvegarde.json'])
    expect(readdirSync(join(target, 'photos'))).toEqual([saved.photo])
    expect(backup.status()).toMatchObject({ folder: usb, available: true, lastError: null })

    data.store.delete(saved.id)
    rmSync(join(data.store.photoDir, saved.photo!))
    data.store.create({ ...client, name: 'Après' })
    restore(data, usb, new Date('2026-12-30T12:00:00Z'))
    expect(data.store.clients()).toEqual([saved])
    expect(data.store.pcId).toBe(pcId)
    expect(existsSync(join(data.store.photoDir, saved.photo!))).toBe(true)
    expect(existsSync(join(data.store.dataDir, 'password.json'))).toBe(true)
    const safety = join(root, 'data-avant-restauration-2026-12-30T12-00-00-000Z')
    expect(openStore(safety).clients().map((c) => c.name)).toEqual(['Après'])

    restore(data, target)
    expect(data.store.getSetting('backupFolder')).toBe(usb)
    data.store.close()
  })

  it('refuses a corrupt or missing backup and keeps the current data', async () => {
    const { data, usb, target, backup } = setup()
    data.store.create(client)
    backup.choose(usb)
    await backup.run()
    const before = data.store.clients()

    expect(() => restore(data, tempDir())).toThrow('pas de sauvegarde')
    writeFileSync(join(target, 'clients.db'), 'broken'.repeat(1000))
    expect(() => restore(data, usb)).toThrow('abîmée')
    expect(data.store.clients()).toEqual(before)
    expect(existsSync(join(data.store.dataDir, 'restauration.db'))).toBe(false)
  })

  it('keeps the current data when the copy fails halfway', async () => {
    const { data, usb, backup } = setup()
    const saved = data.store.create({ ...client, photo: jpeg() })
    backup.choose(usb)
    await backup.run()
    rmSync(join(data.store.photoDir, saved.photo!))
    mkdirSync(join(data.store.photoDir, `${saved.photo}.tmp`))
    data.store.create({ ...client, name: 'Après' })
    const before = data.store.clients()
    expect(() => restore(data, usb)).toThrow('conservées')
    expect(data.store.clients()).toEqual(before)
    data.store.close()
  })

  it('finds the drive again under another letter, and stays quiet when it is unplugged', async () => {
    const { data, drive, otherDrive, usb, backup, at } = setup()
    data.store.create(client)
    backup.choose(usb)
    await backup.run()

    renameSync(drive, otherDrive)
    expect(backup.status().available).toBe(true)
    at(new Date(2026, 11, 31, 12, 1))
    await backup.tick()
    expect(data.store.getSetting('backupFolder')).toBe(join(otherDrive, 'copies'))
    expect(existsSync(join(otherDrive, 'copies', BACKUP_DIR, 'clients-2026-12-31.db'))).toBe(true)

    renameSync(otherDrive, drive + '-unplugged')
    at(new Date(2027, 0, 1, 12, 1))
    await backup.tick()
    expect(backup.status()).toMatchObject({ available: false, lastError: null })
    await expect(backup.run()).rejects.toThrow('Branchez')
  })

  it('runs once a day at noon and catches up when missed', async () => {
    const { data, usb, target, backup, at } = setup()
    data.store.create(client)
    backup.choose(usb)
    at(new Date(2026, 11, 30, 9, 0))
    await backup.tick()
    const first = backup.status().lastAt
    at(new Date(2026, 11, 30, 11, 59))
    await backup.tick()
    expect(backup.status().lastAt).toBe(first)
    at(new Date(2026, 11, 30, 12, 0))
    await backup.tick()
    expect(backup.status().lastAt).not.toBe(first)
    at(new Date(2027, 0, 3, 8, 0))
    await backup.tick()
    expect(existsSync(join(target, 'clients-2027-01-03.db'))).toBe(true)
  })

  it('keeps the last 14 dated copies', async () => {
    const { data, usb, target, backup, at } = setup()
    data.store.create(client)
    backup.choose(usb)
    for (let day = 1; day <= 17; day++) {
      at(new Date(2026, 0, day, 13))
      await backup.run()
    }
    const copies = readdirSync(target).filter((f) => /^clients-/.test(f)).sort()
    expect(copies).toHaveLength(14)
    expect(copies[0]).toBe('clients-2026-01-04.db')
  })

  it('does not overwrite the backup of another PC', async () => {
    const first = setup()
    first.data.store.create(client)
    first.backup.choose(first.usb)
    await first.backup.run()
    const second = setup()
    second.backup.choose(first.target)
    expect(second.backup.status().folder).toBe(first.usb)
    await expect(second.backup.run()).rejects.toThrow('autre ordinateur')
    restore(second.data, first.usb)
    expect(second.data.store.pcId).toBe(first.data.store.pcId)
    await second.backup.run()
    second.data.store.close()
  })

  it('knows noon and Windows drive letters', () => {
    expect(lastNoon(new Date(2026, 0, 2, 11)).getDate()).toBe(1)
    expect(windowsDrives('E:\\copies')).toContain('F:\\copies')
    expect(windowsDrives('E:\\copies')).not.toContain('E:\\copies')
    expect(windowsDrives('/tmp')).toEqual([])
  })
})

describe('import from the USB file', () => {
  const write = (content: unknown) => {
    const path = join(tempDir(), 'nouveaux-clients-2026-12-30.clients.json')
    writeFileSync(path, typeof content === 'string' ? content : JSON.stringify(content))
    return path
  }

  it('counts added, duplicate, already received and invalid entries', async () => {
    const store = openStore()
    store.create({ name: 'Ancien', phone: '98 000 107', address: '', tags: [] })
    const entry = (n: number, phone: string) => ({ ...incoming(), id: `${n}0000000-0000-4000-8000-000000000000`, phone, photo: Buffer.from(jpeg()).toString('base64') })
    const path = write({ format: 'client-portfolio-export', v: 1, clients: [entry(1, '11'), entry(2, '+216 98000107'), entry(1, '11'), { name: 'x' }, null] })
    expect(await importFile(store, path)).toEqual({ added: 1, duplicates: 1, already: 1, invalid: 2 })
    expect(store.clients().find((c) => c.source === 'usb')).toBeDefined()
  })

  it('refuses another kind of file', async () => {
    const store = openStore()
    for (const content of ['not json', 'null', { format: 'other', v: 1, clients: [] }, { format: 'client-portfolio-export', v: 2, clients: [] }]) {
      await expect(importFile(store, write(content))).rejects.toThrow('pas un fichier de clients')
    }
  })

  it('imports a large file, and again after deleting everything', async () => {
    const store = openStore()
    const photo = Buffer.from(jpeg()).toString('base64')
    const clients = Array.from({ length: 1000 }, (_, i) => ({ ...incoming(), id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, phone: String(10_000_000 + (i % 990)), photo }))
    const path = write({ format: 'client-portfolio-export', v: 1, clients })
    const expected = { added: 990, duplicates: 10, already: 0, invalid: 0 }
    expect(await importFile(store, path)).toEqual(expected)
    expect(store.deleteAll()).toBe(1000)
    expect(await importFile(store, path)).toEqual(expected)
  }, 60_000)
})

describe('deleting everything', () => {
  it('keeps a copy that can be restored', () => {
    const data = { store: openStore() }
    data.store.create({ name: 'Ancien', phone: '1', address: '', tags: [], photo: jpeg() })
    const copy = copyBeforeDeletion(data.store)
    data.store.deleteAll()
    expect(data.store.count()).toBe(0)
    restore(data, copy)
    const [client] = data.store.clients()
    expect(client.name).toBe('Ancien')
    expect(existsSync(join(copy, 'photos', client.photo!))).toBe(true)
    data.store.close()
  })

  it('does not replace the USB copy at noon when the file is empty', async () => {
    let now = new Date(2026, 11, 30, 13)
    const store = openStore()
    store.create({ name: 'Ancien', phone: '1', address: '', tags: [] })
    const backup = new Backup({ store }, { now: () => now })
    const folder = tempDir()
    backup.choose(folder)
    await backup.tick()
    const last = backup.status().lastAt
    expect(last).toBeTruthy()
    store.deleteAll()
    now = new Date(2026, 11, 31, 13)
    await backup.tick()
    expect(backup.status().lastAt).toBe(last)
    await backup.run()
    expect(backup.status().lastAt).not.toBe(last)
  })
})
