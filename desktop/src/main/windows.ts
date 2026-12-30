import { app, BrowserWindow, Menu, nativeImage, net, protocol, session, Tray } from 'electron'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

const PHOTO_NAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/
const RENDERER = join(import.meta.dirname, '../renderer')

const devUrl = (): string | undefined => (app.isPackaged ? undefined : process.env.ELECTRON_RENDERER_URL)

function csp(dev?: string): string {
  const origin = dev ? new URL(dev).origin : ''
  return [
    "default-src 'self'",
    // Vite's hot reload needs an inline script and a websocket.
    dev ? `script-src 'self' 'unsafe-inline' ${origin}` : "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' photo: data: blob:",
    "font-src 'self' data:",
    dev ? `connect-src 'self' ${origin} ${origin.replace(/^http/, 'ws')}` : "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'"
  ].join('; ')
}

/** Must run before the app is ready. */
export function registerSchemes(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
    { scheme: 'photo', privileges: { standard: true, secure: true } }
  ])
}

export function registerProtocols(photoDir: () => string, allowPhotos: () => boolean): void {
  // The interface is served by app:// so that the CSP can be a real header.
  protocol.handle('app', async (request) => {
    const path = resolve(RENDERER, `.${decodeURIComponent(new URL(request.url).pathname)}`)
    if (!path.startsWith(RENDERER + sep) || !existsSync(path)) return new Response(null, { status: 404 })
    const file = await net.fetch(pathToFileURL(path).toString())
    const headers = new Headers(file.headers)
    headers.set('Content-Security-Policy', csp())
    return new Response(file.body, { headers })
  })

  protocol.handle('photo', async (request) => {
    const url = new URL(request.url)
    const name = url.pathname.slice(1)
    if (url.host !== 'clients' || !PHOTO_NAME.test(name) || !allowPhotos()) return new Response(null, { status: 404 })
    try {
      return new Response(new Uint8Array(await readFile(join(photoDir(), name))), {
        headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store' }
      })
    } catch {
      return new Response(null, { status: 404 })
    }
  })

  const dev = devUrl()
  if (dev) {
    session.defaultSession.webRequest.onHeadersReceived((details, done) => {
      done({ responseHeaders: { ...details.responseHeaders, 'Content-Security-Policy': [csp(dev)] } })
    })
  }
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, done) => done(false))
  session.defaultSession.setPermissionCheckHandler(() => false)
}

export function createWindow(title: string): BrowserWindow {
  Menu.setApplicationMenu(null)
  const window = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: '#F1F2F0',
    title,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      // Otherwise Chromium downloads dictionaries; the app must never use the internet.
      spellcheck: false
    }
  })
  window.on('page-title-updated', (event) => event.preventDefault())
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event) => {
    // A reload of the same page is allowed.
    if (event.url !== window.webContents.getURL()) event.preventDefault()
  })
  void window.loadURL(devUrl() ?? 'app://ui/index.html')
  return window
}

export function createTray(icon: string, onOpen: () => void, onQuit: () => void): Tray | null {
  try {
    const tray = new Tray(existsSync(icon) ? nativeImage.createFromPath(icon).resize({ width: 16, height: 16 }) : nativeImage.createEmpty())
    tray.setToolTip('Fichier clients')
    tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Ouvrir', click: onOpen }, { label: 'Quitter', click: onQuit }]))
    tray.on('click', onOpen)
    return tray
  } catch {
    return null
  }
}
