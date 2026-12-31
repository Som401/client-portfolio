import { useState, type FormEvent } from 'react'
import { errorText } from './format'

const WORD = 'SUPPRIMER'

/** Typing a word, so that a wrong click can never empty the file. */
export function DeleteAllSection({ count, demo, onDeleted }: { count: number; demo: boolean; onDeleted: (deleted: number) => Promise<void> }) {
  const [open, setOpen] = useState(false)
  const [word, setWord] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const ready = word.trim().toUpperCase() === WORD
  const clients = `${count.toLocaleString('fr-FR')} client${count > 1 ? 's' : ''}`

  function close() {
    setOpen(false)
    setWord('')
    setError('')
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!ready || busy) return
    setBusy(true)
    setError('')
    try {
      await onDeleted(await window.api.deleteAllClients())
      close()
    } catch (e) {
      setError(errorText(e))
    }
    setBusy(false)
  }

  return (
    <section className="box">
      <div className="box-head">
        <h2>Supprimer tous les clients</h2>
        <p>{count ? 'Vide le fichier clients de ce PC. Le téléphone et la sauvegarde restent réglés.' : 'Le fichier clients est vide.'}</p>
      </div>
      {!open ? (
        <button type="button" className="btn plain-danger start edge" disabled={!count} onClick={() => setOpen(true)}>Tout supprimer…</button>
      ) : (
        <form className="delete-all" onSubmit={submit}>
          <p role="alert">
            <strong>{clients}</strong> {count > 1 ? 'seront supprimés' : 'sera supprimé'}, avec les photos.
            {!demo && ' Une copie est gardée sur ce PC, et la clé USB n\'est pas modifiée.'}
          </p>
          <div className="field">
            <label htmlFor="delete-word">Pour confirmer, écrivez {WORD}</label>
            <input id="delete-word" autoFocus autoComplete="off" spellCheck={false} value={word} onChange={(e) => setWord(e.target.value)} />
          </div>
          {error && <p className="alert" role="alert">{error}</p>}
          <div className="row-buttons">
            <button type="button" className="btn soft" disabled={busy} onClick={close}>Annuler</button>
            <button type="submit" className="btn danger" disabled={!ready || busy}>{busy ? 'Suppression en cours…' : `Supprimer ${clients}`}</button>
          </div>
        </form>
      )}
    </section>
  )
}
