import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Store } from './store'
import { isJpeg, MAX_PHOTO_BYTES } from './validate'

type Entry = [name: string, address: string, tags: string[]]

/** Phone numbers follow the order: 98 000 101, 102, … */
const CLIENTS: Entry[] = [
  ['Mohamed Kammoun', 'Route de Tunis km 6, Sakiet Ezzit', ['Massey Ferguson', 'Filtres', 'Gros client']],
  ['Fatma Ben Salah', 'Avenue Habib Bourguiba, Mahrès', ['Fiat', 'Hydraulique']],
  ['Ridha Chaabouni', 'Route de Gabès, Agareb', ['Landini', 'Embrayage']],
  ['Hédi Trabelsi', 'Rue de la Gare, El Hencha', ['John Deere', 'Filtres']],
  ['Anis Jallouli', 'Route de Gremda km 3, Sfax', ['Mécanicien', 'Fiat']],
  ['Salem Bouaziz', 'Centre ville, Menzel Chaker', ['Massey Ferguson', 'Pneus']],
  ['Mongi Feki', 'Route de Mahdia, Jebeniana', ['Fiat', 'Filtres']],
  ['Nadia Gargouri', 'Route de Téniour km 4, Sfax', ['Hydraulique', 'Gros client']],
  ['Lotfi Masmoudi', 'Rue du Port, Skhira', ['John Deere', 'Embrayage']],
  ['Khaled Ayadi', 'Route principale, Bir Ali Ben Khalifa', ['Landini', 'Pneus']],
  ['Slim Rekik', 'Route de l’Aéroport km 2, Sfax', ['Mécanicien', 'Filtres']],
  ['Béchir Hammami', 'Route de Kairouan, Sidi Bouzid', ['Massey Ferguson', 'Hydraulique']]
]
/** Received from the phone today. */
const FIRST_FROM_PHONE = 10

function photo(photos: string, index: number): Uint8Array | null {
  const path = join(photos, `${index}.jpg`)
  if (!existsSync(path)) return null
  const bytes = readFileSync(path)
  return isJpeg(bytes) && bytes.length <= MAX_PHOTO_BYTES ? bytes : null
}

export function seedDemo(store: Store, photos: string, now: Date = new Date()): void {
  store.setSetting('company', 'Société Exemple')
  CLIENTS.forEach(([name, address, tags], i) => {
    const client = { name, address, tags, phone: `98 000 ${101 + i}`, photo: photo(photos, i + 1) }
    if (i < FIRST_FROM_PHONE) store.create(client)
    else store.receive({ ...client, id: randomUUID(), createdAt: now.toISOString() }, 'phone')
  })
  store.receive(
    {
      id: randomUUID(),
      name: 'Hédi Trabelssi',
      address: 'El Hencha',
      phone: '98 000 104',
      tags: ['Pneus'],
      createdAt: now.toISOString(),
      photo: photo(photos, 13)
    },
    'phone'
  )
}
