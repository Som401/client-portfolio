import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { seedDemo } from '../src/main/demo'
import { checkPassword, hasPassword, setPassword } from '../src/main/password'
import { Session } from '../src/main/state'
import { incoming, jpeg, openStore, tempDir } from './helpers'

const input = { name: ' Salem Bouaziz ', phone: '98 000 106', address: 'Menzel Chaker', tags: ['Pneus', 'pneus', ' '] }
const otherId = '11111111-1111-4111-8111-111111111111'

describe('store', () => {
  it('creates, updates and deletes, each with undo', () => {
    const store = openStore()
    const created = store.create({ ...input, photo: jpeg(1) })
    expect(created).toMatchObject({ name: 'Salem Bouaziz', tags: ['Pneus'], source: 'pc', receivedAt: null })
    expect(readFileSync(join(store.photoDir, created.photo!))).toEqual(Buffer.from(jpeg(1)))
    store.undo()
    expect(store.clients()).toEqual([])
    expect(() => store.undo()).toThrow('rien à annuler')

    const client = store.create({ ...input, photo: jpeg(1) })
    const updated = store.update(client.id, { ...input, name: 'Salem', photo: jpeg(2) })
    expect(updated.photo).not.toBe(client.photo)
    store.undo()
    expect(store.clients()).toEqual([client])

    expect(store.update(client.id, input).photo).toBe(client.photo)
    expect(store.update(client.id, { ...input, photo: null }).photo).toBeNull()

    store.delete(client.id)
    expect(store.clients()).toEqual([])
    store.undo()
    expect(store.clients()).toHaveLength(1)
  })

  it('refuses bad input', () => {
    const store = openStore()
    expect(() => store.create({ ...input, name: '  ' })).toThrow('Écrivez le nom du client.')
    expect(() => store.create({ ...input, photo: new Uint8Array([1, 2, 3]) })).toThrow('JPEG')
    const big = new Uint8Array(3 * 1024 * 1024 + 1)
    big.set(jpeg())
    expect(() => store.create({ ...input, photo: big })).toThrow('trop grande')
    expect(() => store.update(otherId, input)).toThrow('introuvable')
  })

  it('keeps the data after reopening and removes only unused photos at startup', () => {
    const dir = join(tempDir(), 'data')
    const store = openStore(dir)
    writeFileSync(join(store.photoDir, 'lonely.jpg'), jpeg())
    store.collectGarbage()
    expect(existsSync(join(store.photoDir, 'lonely.jpg'))).toBe(true)
    const client = store.create({ ...input, photo: jpeg() })
    store.close()
    const reopened = openStore(dir)
    reopened.collectGarbage()
    expect(reopened.pcId).toBe(store.pcId)
    expect(reopened.clients()).toEqual([client])
    expect(readdirSync(reopened.photoDir)).toEqual([client.photo])
  })

  it('does not open a damaged or newer database, and leaves it alone', () => {
    const dir = tempDir()
    writeFileSync(join(dir, 'clients.db'), 'not a database'.repeat(100))
    expect(() => openStore(dir)).toThrow()
    expect(readFileSync(join(dir, 'clients.db'), 'utf8')).toContain('not a database')
  })
})

describe('received clients', () => {
  it('saves once, even after deletion', () => {
    const store = openStore()
    expect(store.receive(incoming(), 'phone')).toBe('saved')
    expect(store.receive(incoming(), 'usb')).toBe('already')
    store.delete(incoming().id)
    expect(store.receive(incoming(), 'phone')).toBe('already')
    expect(store.clients()).toEqual([])
  })

  function withDuplicate() {
    const store = openStore()
    const existing = store.create({ name: 'Hédi Trabelsi', phone: '+216 98 000 104', address: '', tags: ['Fiat'] })
    expect(store.receive(incoming({ photo: jpeg(), tags: ['fiat', 'Pneus'] }), 'phone')).toBe('duplicate')
    return { store, existing }
  }

  it('keeps a duplicate apart until merged, and can undo the merge', () => {
    const { store, existing } = withDuplicate()
    expect(store.clients()).toHaveLength(1)
    const [duplicate] = store.duplicates()
    expect(duplicate.existing.id).toBe(existing.id)
    const merged = store.merge(duplicate.received.id)
    expect(merged).toMatchObject({ id: existing.id, tags: ['Fiat', 'Pneus'], address: incoming().address, photo: duplicate.received.photo })
    expect(store.duplicates()).toEqual([])
    store.undo()
    expect(store.duplicates()).toEqual([duplicate])
    expect(store.clients()).toEqual([existing])
  })

  it('keeps both, with undo', () => {
    const { store } = withDuplicate()
    store.keepBoth(incoming().id)
    expect(store.clients()).toHaveLength(2)
    store.undo()
    expect(store.clients()).toHaveLength(1)
    expect(store.duplicates()).toHaveLength(1)
  })

  it('releases the duplicate when the existing client is deleted, with undo', () => {
    const { store, existing } = withDuplicate()
    store.delete(existing.id)
    expect(store.clients().map((c) => c.id)).toEqual([incoming().id])
    store.undo()
    expect(store.duplicates()).toHaveLength(1)
  })

  it('can undo a creation that received a duplicate meanwhile', () => {
    const store = openStore()
    store.create({ name: 'Hédi', phone: '98000104', address: '', tags: [] })
    store.receive(incoming(), 'phone')
    store.undo()
    expect(store.clients().map((c) => c.id)).toEqual([incoming().id])
  })

  it('does not treat two empty phone numbers as duplicates', () => {
    const store = openStore()
    store.create({ name: 'A', phone: '', address: '', tags: [] })
    expect(store.receive(incoming({ phone: '' }), 'phone')).toBe('saved')
  })
})

describe('demo', () => {
  it('has twelve clients, two received today and one duplicate, even without photos', () => {
    const store = openStore()
    seedDemo(store, tempDir())
    expect(store.clients()).toHaveLength(12)
    expect(store.clients().filter((c) => c.receivedAt)).toHaveLength(2)
    expect(store.duplicates()).toMatchObject([{ received: { name: 'Hédi Trabelssi' }, existing: { name: 'Hédi Trabelsi' } }])
    expect(store.getSetting('company')).toBe('Société Exemple')
  })
})

describe('deleting everything', () => {
  it('empties the file, can be undone, and still knows what the phone sent', () => {
    const store = openStore()
    store.create({ name: 'Ancien', phone: '98 000 104', address: '', tags: [] })
    expect(store.receive(incoming(), 'phone')).toBe('duplicate')
    expect(store.deleteAll()).toBe(2)
    expect([store.clients(), store.duplicates()]).toEqual([[], []])
    store.undo()
    expect([store.clients().length, store.duplicates().length]).toEqual([1, 1])
    store.deleteAll()
    expect(store.receive(incoming(), 'phone')).toBe('already')
  })
})

describe('password and session', () => {
  it('stores a salted hash only', async () => {
    const dir = tempDir()
    expect(hasPassword(dir)).toBe(false)
    await setPassword(dir, 'tracteur')
    expect(await checkPassword(dir, 'tracteur')).toBe(true)
    expect(await checkPassword(dir, 'Tracteur')).toBe(false)
    expect(readFileSync(join(dir, 'password.json'), 'utf8')).not.toContain('tracteur')
  })

  it('goes from setup to ready, then locks and unlocks', async () => {
    const store = openStore()
    const session = new Session({ store }, false)
    expect(session.state().phase).toBe('setup')
    await expect(session.setup({ company: ' ', password: '' })).rejects.toThrow('entreprise')
    expect(await session.setup({ company: 'Sud', password: 'abc' })).toMatchObject({ phase: 'ready', hasPassword: true })
    await expect(session.setup({ company: 'Autre', password: '' })).rejects.toThrow('déjà')
    expect(session.lock().phase).toBe('locked')
    expect(() => session.requireReady()).toThrow('verrouillée')
    await expect(session.unlock('no')).rejects.toThrow('Mot de passe incorrect.')
    expect((await session.unlock('abc')).phase).toBe('ready')
    expect(new Session({ store }, false).state().phase).toBe('locked')
  })

  it('renames the company and adds, changes and removes the password', async () => {
    const store = openStore()
    store.create({ name: 'Ancien', phone: '1', address: '', tags: [] })
    const session = new Session({ store }, false)
    await session.setup({ company: 'Sdu', password: '' })
    expect(session.rename(' Sud ')).toMatchObject({ company: 'Sud', phase: 'ready' })
    expect(() => session.rename(' ')).toThrow('entreprise')
    expect(store.count()).toBe(1)
    expect(await session.changePassword({ current: '', next: 'abc' })).toMatchObject({ phase: 'ready', hasPassword: true })
    await expect(session.changePassword({ current: 'no', next: 'def' })).rejects.toThrow('actuel')
    await expect(session.changePassword({ current: '', next: '' })).rejects.toThrow('actuel')
    await session.changePassword({ current: 'abc', next: 'def' })
    expect(session.lock().phase).toBe('locked')
    await expect(session.unlock('abc')).rejects.toThrow()
    expect((await session.unlock('def')).phase).toBe('ready')
    expect(await session.changePassword({ current: 'def', next: '' })).toMatchObject({ hasPassword: false })
  })

  it('cannot be locked without a password', async () => {
    const session = new Session({ store: openStore() }, false)
    await session.setup({ company: 'Sud', password: '' })
    expect(session.lock().phase).toBe('ready')
  })
})
