import { app, dialog, session as electronSession, type BrowserWindow, type Tray } from 'electron'
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { FEATURES } from '../shared/features'
import { Backup, type Data } from './backup'
import { seedDemo } from './demo'
import { UserError } from './errors'
import { logError, registerIpc, snapshot } from './ipc'
import { Session } from './state'
import { Store } from './store'
import { SyncServer } from './sync/server'
import { createTray, createWindow, registerProtocols, registerSchemes } from './windows'

const demo = process.argv.includes('--demo')
const hidden = process.argv.includes('--hidden')
const e2e = process.env.CP_E2E === '1'

let window: BrowserWindow | null = null
// Kept here so that the tray icon is not garbage-collected.
export let tray: Tray | null = null
let quitting = false

function resource(name: string): string {
  const packaged = join(process.resourcesPath, name)
  return app.isPackaged && existsSync(packaged) ? packaged : join(app.getAppPath(), 'resources', name)
}

function show(): void {
  if (!window) return
  if (window.isMinimized()) window.restore()
  window.show()
  window.focus()
}

function relaunch(toDemo: boolean): void {
  const args = process.argv.slice(1).filter((arg) => arg !== '--demo' && arg !== '--hidden')
  app.relaunch({ args: toDemo ? [...args, '--demo'] : args })
  app.quit()
}

function openData(): Data {
  const base = process.env.CP_DATA_DIR || join(app.getPath('userData'), 'data')
  const dir = demo ? `${base}-demo` : base
  if (demo) rmSync(dir, { recursive: true, force: true })
  const store = new Store(dir)
  if (demo) seedDemo(store, resource('demo'))
  else store.collectGarbage()
  return { store }
}

async function start(): Promise<void> {
  electronSession.defaultSession.setSpellCheckerEnabled(false)
  let data: Data
  try {
    data = openData()
  } catch (error) {
    logError('open', error)
    const reason = error instanceof UserError ? error.message : 'Impossible d’ouvrir les données.'
    dialog.showErrorBox('Fichier clients', `${reason}\n\nVos données n’ont pas été supprimées.`)
    app.exit(1)
    return
  }

  let scheduled = false
  let lastState = ''
  /** Sends the new state, then the data, once for a burst of changes. */
  const changed = (): void => {
    if (scheduled) return
    scheduled = true
    setImmediate(() => {
      scheduled = false
      if (quitting || !window || window.isDestroyed()) return
      try {
        const state = session.state()
        window.setTitle(state.company || 'Fichier clients')
        const key = JSON.stringify(state)
        if (key !== lastState) window.webContents.send('api:state', state)
        lastState = key
        if (state.phase === 'ready') window.webContents.send('api:snapshot', snapshot({ data, sync, backup }))
      } catch (error) {
        logError('snapshot', error)
      }
    })
  }

  const session = new Session(data, demo, changed)
  const sync = new SyncServer({ store: () => data.store, onChange: changed })
  const backup = new Backup(data, { onChange: changed })
  lastState = JSON.stringify(session.state())

  registerProtocols(
    () => data.store.photoDir,
    () => session.state().phase === 'ready'
  )
  registerIpc({ window: () => window, data, session, sync, backup, demo, relaunch }, changed)

  window = createWindow(session.state().company || 'Fichier clients')
  if (!hidden) window.once('ready-to-show', show)
  window.on('close', (event) => {
    if (quitting || e2e) return
    event.preventDefault()
    window?.hide()
    session.lock()
  })
  window.on('closed', () => (window = null))
  tray = createTray(resource('icon.png'), show, () => app.quit())

  app.on('will-quit', () => {
    backup.stop()
    void sync.stop()
    data.store.close()
  })

  if (process.platform === 'win32' && app.isPackaged && !demo && !e2e) {
    app.setLoginItemSettings({ openAtLogin: true, args: ['--hidden'] })
  }
  // No phone in demo: what it sends would be wiped at the next start.
  if (!demo) await sync.start()
  if (FEATURES.usbBackup) backup.start()
  changed()
}

// Tests get their own profile, and so their own single-instance lock.
if (process.env.CP_DATA_DIR) app.setPath('userData', `${process.env.CP_DATA_DIR}-profile`)
// The app never needs the internet: no background downloads by Chromium.
// Name resolution is blocked as well, because it still asks for a spelling dictionary at startup.
app.commandLine.appendSwitch('no-proxy-server')
app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ~NOTFOUND, EXCLUDE localhost')
app.commandLine.appendSwitch('disable-component-update')
app.commandLine.appendSwitch('disable-background-networking')
registerSchemes()
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', show)
  app.on('before-quit', () => (quitting = true))
  app.on('window-all-closed', () => app.quit())
  void app.whenReady().then(start)
}
