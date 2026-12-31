import { memo, useDeferredValue, useMemo, useRef, useState, type RefObject } from 'react'
import { fold, searchClients, topTags } from '../../shared/clients'
import type { Client } from '../../shared/types'
import { PAGE_SIZE, Pager } from './Pager'
import { Icon, ICONS, Picture, srcOf } from './ui'

interface Props {
  clients: Client[]
  query: string
  tag: string | null
  selected: string | null
  searchRef: RefObject<HTMLInputElement | null>
  onQuery: (query: string) => void
  onTag: (tag: string | null) => void
  onOpen: (client: Client) => void
  onCreate: () => void
}

export function ClientsScreen({ clients, query, tag, selected, searchRef, onQuery, onTag, onOpen, onCreate }: Props) {
  const deferred = useDeferredValue(query)
  const list = useMemo(() => searchClients(clients, deferred, tag), [clients, deferred, tag])
  const top = useMemo(() => topTags(clients, 8), [clients])
  const chips = tag && !top.some((t) => fold(t) === fold(tag)) ? [...top, tag] : top
  const n = list.length

  // A new search starts at its first page.
  const [place, setPlace] = useState({ search: '', page: 1 })
  const search = JSON.stringify([deferred, tag])
  const pages = Math.max(1, Math.ceil(n / PAGE_SIZE))
  const page = place.search === search ? Math.min(place.page, pages) : 1
  const title = useRef<HTMLHeadingElement>(null)
  const goTo = (next: number) => {
    setPlace({ search, page: next })
    title.current?.focus({ preventScroll: true })
    title.current?.closest('.content')?.scrollTo({ top: 0 })
  }

  const s = n > 1 ? 's' : ''
  const empty = clients.length === 0
  const heading = empty || (!deferred && !tag) ? 'Tous les clients' : n ? `${n} client${s} trouvé${s}` : 'Aucun client trouvé'

  return (
    <>
      <div className="toolbar glass">
        <div className="search-row">
          <div className="search">
            <Icon d={ICONS.search} size={24} width={2} />
            <input
              ref={searchRef}
              aria-label="Rechercher un client"
              value={query}
              onChange={(e) => onQuery(e.target.value)}
              placeholder="Nom, ville, téléphone ou mot-clé"
              spellCheck={false}
            />
            {query && (
              <button
                type="button"
                aria-label="Effacer la recherche"
                onClick={() => {
                  onQuery('')
                  searchRef.current?.focus()
                }}
              >
                <Icon d={ICONS.close} width={2.2} />
              </button>
            )}
          </div>
          <button type="button" className="new-client" onClick={onCreate}>
            <Icon d={ICONS.plus} width={2.2} />
            Nouveau client
          </button>
        </div>
        {chips.length > 0 && (
          <div className="chips">
            {chips.map((t) => {
              const on = !!tag && fold(t) === fold(tag)
              return (
                <button key={t} type="button" className="chip" aria-pressed={on} onClick={() => onTag(on ? null : t)}>
                  {t}
                </button>
              )
            })}
          </div>
        )}
      </div>
      <div className="list">
        <h1 ref={title} tabIndex={-1} aria-live="polite">{heading}</h1>
        {empty ? (
          <div className="empty">
            <p>Aucun client pour le moment. Ajoutez le premier ici, ou depuis le téléphone.</p>
            <button type="button" className="btn primary" onClick={onCreate}>Nouveau client</button>
          </div>
        ) : (
          n === 0 && (
            <div className="empty">
              <p>Essayez seulement le nom, la ville, ou les derniers chiffres du téléphone.</p>
              <button
                type="button"
                className="btn tint"
                onClick={() => {
                  onQuery('')
                  onTag(null)
                }}
              >
                Voir tous les clients
              </button>
            </div>
          )
        )}
        <div className="grid">
          {list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((c) => (
            <Card key={c.id} client={c} selected={c.id === selected} onOpen={onOpen} />
          ))}
        </div>
        <Pager page={page} pages={pages} total={n} onPage={goTo} />
      </div>
    </>
  )
}

const Card = memo(function Card({ client, selected, onOpen }: { client: Client; selected: boolean; onOpen: (c: Client) => void }) {
  return (
    <div className="cell">
      <button type="button" className={selected ? 'card selected' : 'card'} onClick={() => onOpen(client)}>
        <span className="ph">
          <Picture src={srcOf(client.photo)} name={client.name} />
        </span>
        <span className="card-text">
          <span className="card-name">{client.name}</span>
          <span className="card-city">{client.city}</span>
        </span>
      </button>
    </div>
  )
})
