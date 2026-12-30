import type { ImportResult } from '../../shared/types'

export const errorText = (error: unknown): string => (error instanceof Error ? error.message : String(error))

const long = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })
const short = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long' })
const time = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' })

export const longDate = (iso: string): string => long.format(new Date(iso))

export const isToday = (iso: string): boolean => new Date(iso).toDateString() === new Date().toDateString()

/** "aujourd'hui à 17:42", "hier à 09:00", "le 12 mars à 10:15". */
export function when(iso: string): string {
  const date = new Date(iso)
  const now = new Date()
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
  let day: string
  if (isToday(iso)) day = "aujourd'hui"
  else if (date.toDateString() === yesterday.toDateString()) day = 'hier'
  else day = 'le ' + (date.getFullYear() === now.getFullYear() ? short : long).format(date)
  return `${day} à ${time.format(date)}`
}

export const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1)

const many = (n: number, one: string, more: string): string => `${n} ${n > 1 ? more : one}`

export function importSummary({ added, duplicates, already, invalid }: ImportResult): string {
  const parts = [
    added && many(added, 'client ajouté', 'clients ajoutés'),
    duplicates && many(duplicates, 'fiche à vérifier (numéro déjà connu)', 'fiches à vérifier (numéros déjà connus)'),
    already && many(already, 'client déjà sur ce PC', 'clients déjà sur ce PC'),
    invalid && many(invalid, 'fiche illisible', 'fiches illisibles')
  ].filter(Boolean)
  return parts.length ? parts.join(', ') : 'Aucun nouveau client dans ce fichier'
}
