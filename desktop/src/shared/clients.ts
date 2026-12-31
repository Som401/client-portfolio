import type { Client } from './types'

/** Lower case, no accents, double letters reduced: "Mohammed" and "Mohamed" match. */
export function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/([a-z])\1+/g, '$1')
}

/** Digits only, without the Tunisian prefix (+216 or 00216). '' when there is no number. */
export function phoneKey(phone: string): string {
  const digits = phone.replace(/\D/g, '').replace(/^00/, '')
  return digits.length === 11 && digits.startsWith('216') ? digits.slice(3) : digits
}

export function cityOf(address: string): string {
  return address.split(',').pop()!.trim()
}

/** Trims, drops empty tags and tags that only differ by case or accents. */
export function cleanTags(tags: string[]): string[] {
  const seen = new Set<string>()
  return tags
    .map((tag) => tag.trim().replace(/\s+/g, ' '))
    .filter((tag) => tag && !seen.has(fold(tag)) && seen.add(fold(tag)))
}

const byName = new Intl.Collator('fr')

/** Prepared text of each client. Clients are replaced when they change, never modified. */
const index = new WeakMap<Client, { text: string; tags: Set<string>; phone: string }>()

function indexed(client: Client) {
  let entry = index.get(client)
  if (!entry) {
    const text = fold([client.name, client.address, ...client.tags].join(' '))
    entry = { text, tags: new Set(client.tags.map(fold)), phone: phoneKey(client.phone) }
    index.set(client, entry)
  }
  return entry
}

/** Every word must be in the name, address or tags; or the digits in the phone number. */
export function searchClients(clients: Client[], query: string, tag: string | null = null): Client[] {
  const words = fold(query).split(/\s+/).filter(Boolean)
  const digits = /^[\d\s+().-]+$/.test(query) ? phoneKey(query) : ''
  const wanted = tag && fold(tag)
  return clients
    .filter((client) => {
      const entry = indexed(client)
      if (wanted && !entry.tags.has(wanted)) return false
      return (digits.length > 1 && entry.phone.includes(digits)) || words.every((word) => entry.text.includes(word))
    })
    .sort((a, b) => byName.compare(a.name, b.name))
}

/** Most used tags first. */
export function topTags(clients: Client[], limit: number): string[] {
  const counts = new Map<string, { label: string; count: number }>()
  for (const tag of clients.flatMap((client) => client.tags)) {
    const entry = counts.get(fold(tag)) ?? { label: tag, count: 0 }
    entry.count++
    counts.set(fold(tag), entry)
  }
  return [...counts.values()]
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'fr'))
    .slice(0, limit)
    .map((entry) => entry.label)
}
