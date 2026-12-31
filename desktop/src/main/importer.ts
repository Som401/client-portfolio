import { readFileSync, statSync } from 'node:fs'
import type { ImportResult } from '../shared/types'
import { UserError } from './errors'
import type { Store } from './store'
import { parseIncoming } from './validate'

/** Close to the longest string Node can parse. */
const MAX_FILE = 500 * 1024 * 1024
/** Clients saved at once. The window stays usable between two batches. */
const BATCH = 25
const WRONG_FORMAT = 'Ce fichier n’est pas un fichier de clients créé par le téléphone.'

/** The file written by the phone for the USB cable, docs/sync-protocol.md section 6. */
export async function importFile(store: Store, path: string): Promise<ImportResult> {
  let data: { format?: unknown; v?: unknown; clients?: unknown } | null
  try {
    if (statSync(path).size > MAX_FILE) throw new UserError('Ce fichier est trop grand.')
    data = JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''))
  } catch (error) {
    if (error instanceof UserError) throw error
    throw new UserError(WRONG_FORMAT)
  }
  if (data?.format !== 'client-portfolio-export' || data.v !== 1 || !Array.isArray(data.clients)) throw new UserError(WRONG_FORMAT)

  const result: ImportResult = { added: 0, duplicates: 0, already: 0, invalid: 0 }
  for (let i = 0; i < data.clients.length; i += BATCH) {
    const entries = data.clients.slice(i, i + BATCH).map(parseIncoming)
    const clients = entries.filter((client) => client !== null)
    result.invalid += entries.length - clients.length
    for (const outcome of store.receiveAll(clients, 'usb')) {
      result[outcome === 'saved' ? 'added' : outcome === 'duplicate' ? 'duplicates' : 'already']++
    }
    await new Promise((resolve) => setImmediate(resolve))
  }
  return result
}
