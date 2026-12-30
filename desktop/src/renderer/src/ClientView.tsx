import { useState } from 'react'
import type { Client } from '../../shared/types'
import { longDate } from './format'
import { Picture, srcOf } from './ui'

interface Props {
  client: Client
  onEdit: () => void
  onDelete: () => Promise<void>
  onTag: (tag: string) => void
}

export function ClientView({ client, onEdit, onDelete, onTag }: Props) {
  const [busy, setBusy] = useState(false)
  return (
    <>
      <div className="panel-scroll">
        <div className="hero">
          <Picture src={srcOf(client.photo)} name={client.name} />
        </div>
        <div className="details">
          <div>
            <h2>{client.name}</h2>
            <p className="added">Client ajouté le {longDate(client.createdAt)}</p>
          </div>
          <div className="detail">
            <span>Téléphone</span>
            <span className="tel">{client.phone || 'Non renseigné'}</span>
          </div>
          <div className="detail">
            <span>Adresse</span>
            <span>{client.address || 'Non renseignée'}</span>
          </div>
          {client.tags.length > 0 && (
            <div className="detail tags">
              <span>Mots-clés</span>
              <div className="chips">
                {client.tags.map((tag) => (
                  <button key={tag} type="button" className="chip tint" onClick={() => onTag(tag)}>{tag}</button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
      <div className="panel-foot">
        <button type="button" className="btn primary wide" onClick={onEdit}>Modifier</button>
        <button
          type="button"
          className="btn plain-danger"
          disabled={busy}
          onClick={() => {
            setBusy(true)
            void onDelete().finally(() => setBusy(false))
          }}
        >
          Supprimer
        </button>
      </div>
    </>
  )
}
