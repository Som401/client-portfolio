import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { Api } from '../shared/types'

async function call<T>(name: keyof Api, ...args: unknown[]): Promise<T> {
  const result = (await ipcRenderer.invoke(`api:${name}`, ...args)) as { ok: true; value: T } | { ok: false; message: string }
  if (!result.ok) throw new Error(result.message)
  return result.value
}

function subscribe<T>(channel: string, callback: (value: T) => void): () => void {
  const listener = (_event: IpcRendererEvent, value: T) => callback(value)
  ipcRenderer.on(channel, listener)
  return () => {
    ipcRenderer.removeListener(channel, listener)
  }
}

const api: Api = {
  getState: () => call('getState'),
  setup: (input) => call('setup', input),
  unlock: (password) => call('unlock', password),
  lock: () => call('lock'),
  renameCompany: (company) => call('renameCompany', company),
  changePassword: (input) => call('changePassword', input),
  startDemo: () => call('startDemo'),
  quitDemo: () => call('quitDemo'),
  getSnapshot: () => call('getSnapshot'),
  createClient: (input) => call('createClient', input),
  updateClient: (id, input) => call('updateClient', id, input),
  deleteClient: (id) => call('deleteClient', id),
  deleteAllClients: () => call('deleteAllClients'),
  mergeDuplicate: (id) => call('mergeDuplicate', id),
  keepBoth: (id) => call('keepBoth', id),
  undo: () => call('undo'),
  startPairing: () => call('startPairing'),
  removePhone: (id) => call('removePhone', id),
  importFile: () => call('importFile'),
  chooseBackupFolder: () => call('chooseBackupFolder'),
  backupNow: () => call('backupNow'),
  restoreBackup: () => call('restoreBackup'),
  onSnapshot: (callback) => subscribe('api:snapshot', callback),
  onState: (callback) => subscribe('api:state', callback)
}

contextBridge.exposeInMainWorld('api', api)
