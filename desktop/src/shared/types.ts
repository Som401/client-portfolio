export interface Client {
  id: string
  name: string
  phone: string
  /** Full address, "Rue, ville". */
  address: string
  /** Last comma-separated part of the address. */
  city: string
  tags: string[]
  /** File name inside the photo folder, null when there is no photo. Show it with photoUrl(). */
  photo: string | null
  /** ISO 8601 date-time. */
  createdAt: string
  updatedAt: string
  source: 'pc' | 'phone' | 'usb'
  /** ISO date-time at which the PC received it, null for source "pc". */
  receivedAt: string | null
}

/** A received client whose phone number is already in the file; waits for a decision. */
export interface Duplicate {
  received: Client
  existing: Client
}

export interface ClientInput {
  name: string
  phone: string
  address: string
  tags: string[]
  /** undefined: keep the current photo. null: no photo. Bytes: new JPEG. */
  photo?: Uint8Array | null
}

export interface PairedPhone {
  id: string
  name: string
  pairedAt: string
  lastSyncAt: string | null
}

export interface BackupStatus {
  /** Folder chosen by the user, null until they choose one. */
  folder: string | null
  /** True when the folder can be reached now (the USB drive is plugged in). */
  available: boolean
  lastAt: string | null
  lastError: string | null
}

export interface SyncStatus {
  running: boolean
  /** French message when the receiver could not start. */
  error: string | null
  phones: PairedPhone[]
  lastSyncAt: string | null
}

export interface AppState {
  /** setup: first launch, nothing configured. locked: password needed. ready: usable. */
  phase: 'setup' | 'locked' | 'ready'
  /** Company name typed at setup, '' before that. */
  company: string
  hasPassword: boolean
  demo: boolean
}

/** Everything the screens need, sent again after each change. */
export interface Snapshot {
  clients: Client[]
  duplicates: Duplicate[]
  sync: SyncStatus
  backup: BackupStatus
}

export interface ImportResult {
  added: number
  duplicates: number
  /** Already on the PC, skipped. */
  already: number
  /** Entries that could not be read. */
  invalid: number
}

export interface Pairing {
  /** SVG data URL of the QR code, to show at its own size. */
  qr: string
  expiresAt: string
}

/**
 * window.api, exposed by the preload script. Every call returns a promise that
 * rejects with an Error whose message is French and can be shown as is.
 * Everything except getState, setup, unlock and startDemo rejects unless phase is "ready".
 */
export interface Api {
  getState(): Promise<AppState>
  /** First launch. password may be '' for no password. */
  setup(input: { company: string; password: string }): Promise<AppState>
  unlock(password: string): Promise<AppState>
  lock(): Promise<AppState>
  renameCompany(company: string): Promise<AppState>
  /** current: '' when there is no password yet. next: '' removes the password. */
  changePassword(input: { current: string; next: string }): Promise<AppState>
  /** Restarts the app on a separate folder filled with made-up clients. */
  startDemo(): Promise<void>
  /** Restarts the app on the real data. */
  quitDemo(): Promise<void>

  getSnapshot(): Promise<Snapshot>
  createClient(input: ClientInput): Promise<Client>
  updateClient(id: string, input: ClientInput): Promise<Client>
  deleteClient(id: string): Promise<void>
  /** Keeps the existing card and adds the received photo and tags. */
  mergeDuplicate(receivedId: string): Promise<Client>
  keepBoth(receivedId: string): Promise<Client>
  /**
   * Deletes every client and received duplicate, after copying the data next to it on the PC.
   * Phones, password and backup settings stay. Returns the number deleted.
   */
  deleteAllClients(): Promise<number>
  /** Reverts the last create, update, delete, deleteAllClients, merge or keepBoth. */
  undo(): Promise<void>

  /** New QR code, valid 10 minutes, for one phone. Cancels the previous one. */
  startPairing(): Promise<Pairing>
  removePhone(id: string): Promise<void>
  /** File dialog. null when cancelled. */
  importFile(): Promise<ImportResult | null>

  /** Folder dialog. */
  chooseBackupFolder(): Promise<BackupStatus>
  backupNow(): Promise<BackupStatus>
  /** Folder dialog, then replaces all data. false when cancelled. */
  restoreBackup(): Promise<boolean>

  /** Both return an unsubscribe function. */
  onSnapshot(callback: (snapshot: Snapshot) => void): () => void
  onState(callback: (state: AppState) => void): () => void
}

export const photoUrl = (photo: string): string => `photo://clients/${encodeURIComponent(photo)}`
