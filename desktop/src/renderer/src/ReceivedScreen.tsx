import { useMemo, useState } from 'react'
import type { Client, Duplicate } from '../../shared/types'
import { isToday, when } from './format'
import { Picture, srcOf } from './ui'

interface Props {
  clients: Client[]
  duplicates: Duplicate[]
  lastSyncAt: string | null
  onOpen: (client: Client) => void
  onMerge: (receivedId: string) => Promise<void>
  onKeepBoth: (receivedId: string) => Promise<void>
}

export function ReceivedScreen({ clients, duplicates, lastSyncAt, onOpen, onMerge, onKeepBoth }: Props) {
  const received = useMemo(
    () =>
      clients
        .filter((c) => c.receivedAt !== null)
        .sort((a, b) => Date.parse(b.receivedAt!) - Date.parse(a.receivedAt!))
        .slice(0, 100),
    [clients]
  )
  const groups: [string, Client[]][] = [
    ["Ajoutés aujourd'hui", received.filter((c) => isToday(c.receivedAt!))],
    ['Plus tôt', received.filter((c) => !isToday(c.receivedAt!))]
  ]

  return (
    <div className="page received">
      <header>
        <h1>Reçus du téléphone</h1>
        <p>{lastSyncAt ? `Dernière synchronisation ${when(lastSyncAt)}.` : 'Aucune synchronisation pour le moment.'}</p>
      </header>
      {duplicates.map((d) => (
        <DuplicateCard key={d.received.id} duplicate={d} onMerge={onMerge} onKeepBoth={onKeepBoth} />
      ))}
      {received.length === 0 && duplicates.length === 0 && (
        <p className="nothing">Aucun client reçu pour le moment. Les clients ajoutés sur le téléphone apparaîtront ici.</p>
      )}
      {groups.map(
        ([title, group]) =>
          group.length > 0 && (
            <section key={title} className="group">
              <h2>{title}</h2>
              <div className="rows">
                {group.map((c) => (
                  <button key={c.id} type="button" className="row" onClick={() => onOpen(c)}>
                    <span className="row-photo">
                      <Picture src={srcOf(c.photo)} name={c.name} />
                    </span>
                    <span className="row-text">
                      <span className="row-name">{c.name}</span>
                      <span className="row-sub">{[c.city, c.tags.join(', ')].filter(Boolean).join(', ')}</span>
                    </span>
                    <span className="row-tel">{c.phone}</span>
                  </button>
                ))}
              </div>
            </section>
          )
      )}
    </div>
  )
}

function DuplicateCard({ duplicate, onMerge, onKeepBoth }: { duplicate: Duplicate } & Pick<Props, 'onMerge' | 'onKeepBoth'>) {
  const { received, existing } = duplicate
  const [busy, setBusy] = useState(false)
  const act = (action: (id: string) => Promise<void>) => {
    setBusy(true)
    void action(received.id).finally(() => setBusy(false))
  }
  return (
    <section className="box duplicate">
      <div>
        <h2>Est-ce le même client ?</h2>
        <p>Ces deux fiches ont le même numéro, {received.phone}.</p>
      </div>
      <div className="two">
        {[
          { from: 'Déjà dans le fichier', c: existing },
          { from: 'Reçu du téléphone', c: received }
        ].map(({ from, c }) => (
          <div key={from} className="side-card">
            <div className="side-photo">
              <Picture src={srcOf(c.photo)} name={c.name} />
            </div>
            <div className="side-text">
              <span className="from">{from}</span>
              <span className="side-name">{c.name}</span>
              <span>{c.address}</span>
              <span>{c.tags.join(', ')}</span>
            </div>
          </div>
        ))}
      </div>
      <div className="duplicate-foot">
        <p>Réunir garde la fiche actuelle, avec la photo et les mots-clés reçus.</p>
        <div className="row-buttons">
          <button type="button" className="btn soft" disabled={busy} onClick={() => act(onKeepBoth)}>Garder les deux</button>
          <button type="button" className="btn primary" disabled={busy} onClick={() => act(onMerge)}>Réunir les fiches</button>
        </div>
      </div>
    </section>
  )
}
