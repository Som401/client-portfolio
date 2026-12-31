import { dialog, ipcMain, type BrowserWindow, type OpenDialogOptions } from 'electron'
import { FEATURES } from '../shared/features'
import type { Api, Snapshot } from '../shared/types'
import { copyBeforeDeletion, restore, type Backup, type Data } from './backup'
import { UserError } from './errors'
import { importFile } from './importer'
import type { Session } from './state'
import { qrDataUrl } from './sync/pairing'
import type { SyncServer } from './sync/server'
import { UUID } from './validate'

interface Context {
  window: () => BrowserWindow | null
  data: Data
  session: Session
  sync: SyncServer
  backup: Backup
  demo: boolean
  relaunch: (demo: boolean) => void
}

type Method = Exclude<keyof Api, 'onSnapshot' | 'onState'>

export const snapshot = ({ data, sync, backup }: Pick<Context, 'data' | 'sync' | 'backup'>): Snapshot => ({
  clients: data.store.clients(),
  duplicates: data.store.duplicates(),
  sync: sync.status(),
  backup: backup.status()
})

/** Never prints the message: it may contain client data. */
export function logError(where: string, error: unknown): void {
  const { name, code, stack } = (error ?? {}) as { name?: string; code?: string; stack?: string }
  const frames = stack?.split('\n').filter((line) => /^\s+at /.test(line)) ?? []
  console.error([`[${where}] ${name ?? 'Error'} ${code ?? ''}`, ...frames].join('\n'))
}

function id(value: unknown): string {
  if (typeof value !== 'string' || !UUID.test(value)) throw new UserError('Ce client est introuvable.')
  return value
}

function enabled(feature: boolean): void {
  if (!feature) throw new UserError('Cette fonction n’est pas disponible.')
}

export function registerIpc(context: Context, changed: () => void): void {
  const { data, session, sync, backup } = context

  async function choose(options: OpenDialogOptions): Promise<string | null> {
    const result = await dialog.showOpenDialog(context.window()!, options)
    // The window may have been locked while the dialog was open.
    session.requireReady()
    return result.canceled ? null : (result.filePaths[0] ?? null)
  }

  const mutate = <T>(work: () => T): T => {
    const result = work()
    changed()
    return result
  }

  let busy = false
  /** Import, restore and delete-all must not overlap. */
  const alone = async <T>(work: () => T | Promise<T>): Promise<T> => {
    if (busy) throw new UserError('Une autre opération est en cours. Attendez qu’elle se termine.')
    busy = true
    try {
      return await work()
    } finally {
      busy = false
      changed()
    }
  }

  /** Callable whatever the phase. */
  const open: Partial<Record<Method, (...args: unknown[]) => unknown>> = {
    getState: () => session.state(),
    setup: (input) => session.setup(input),
    unlock: (password) => session.unlock(password),
    startDemo: () => context.relaunch(true)
  }

  const ready: Partial<Record<Method, (...args: unknown[]) => unknown>> = {
    lock: () => session.lock(),
    renameCompany: (company) => session.rename(company),
    changePassword: (input) => session.changePassword(input),
    quitDemo: () => {
      if (context.demo) context.relaunch(false)
    },
    getSnapshot: () => snapshot(context),
    createClient: (input) => mutate(() => data.store.create(input as never)),
    updateClient: (clientId, input) => mutate(() => data.store.update(id(clientId), input as never)),
    deleteClient: (clientId) => mutate(() => data.store.delete(id(clientId))),
    deleteAllClients: () =>
      alone(() => {
        if (!context.demo) copyBeforeDeletion(data.store)
        return data.store.deleteAll()
      }),
    mergeDuplicate: (clientId) => {
      enabled(FEATURES.duplicateMerge)
      return mutate(() => data.store.merge(id(clientId)))
    },
    keepBoth: (clientId) => {
      enabled(FEATURES.duplicateMerge)
      return mutate(() => data.store.keepBoth(id(clientId)))
    },
    undo: () => mutate(() => data.store.undo()),
    startPairing: async () => {
      // A phone would delete its clients after sending them to data that is wiped at the next start.
      if (context.demo) throw new UserError('La liaison avec le téléphone est désactivée en démonstration.')
      const { text, expiresAt } = sync.startPairing()
      return { qr: await qrDataUrl(text), expiresAt }
    },
    removePhone: (phoneId) => mutate(() => data.store.removePhone(id(phoneId))),
    importFile: async () => {
      enabled(FEATURES.usbImport)
      const path = await choose({
        title: 'Importer les clients du téléphone',
        properties: ['openFile'],
        filters: [{ name: 'Fichier du téléphone', extensions: ['json'] }]
      })
      if (!path) return null
      return alone(() => importFile(data.store, path))
    },
    chooseBackupFolder: async () => {
      enabled(FEATURES.usbBackup)
      // A demo backup on the real USB drive would block the real one.
      if (context.demo) throw new UserError('La sauvegarde est désactivée en démonstration.')
      const path = await choose({ title: 'Choisir le dossier de sauvegarde', properties: ['openDirectory', 'createDirectory'] })
      return path ? backup.choose(path) : backup.status()
    },
    backupNow: async () => {
      enabled(FEATURES.usbBackup)
      await backup.run()
      return backup.status()
    },
    restoreBackup: async () => {
      enabled(FEATURES.usbBackup)
      if (context.demo) throw new UserError('La sauvegarde est désactivée en démonstration.')
      const path = await choose({ title: 'Choisir la sauvegarde à restaurer', properties: ['openDirectory'] })
      if (!path) return false
      await alone(async () => {
        await backup.idle()
        restore(data, path)
      })
      return true
    }
  }

  for (const [needsReady, handlers] of [[false, open], [true, ready]] as const) {
    for (const [name, handler] of Object.entries(handlers)) {
      ipcMain.handle(`api:${name}`, async (event, ...args) => {
        try {
          const window = context.window()
          if (!window || event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame) {
            throw new Error('unknown sender')
          }
          if (needsReady) session.requireReady()
          return { ok: true, value: await handler(...args) }
        } catch (error) {
          if (error instanceof UserError) return { ok: false, message: error.message }
          logError(name, error)
          return { ok: false, message: 'Une erreur est survenue. Réessayez.' }
        }
      })
    }
  }
}
