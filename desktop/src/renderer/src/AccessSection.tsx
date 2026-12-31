import { useState, type FormEvent } from 'react'
import { FEATURES } from '../../shared/features'
import type { AppState } from '../../shared/types'
import { errorText } from './format'

type Editing = 'name' | 'password' | 'remove' | null

interface Props {
  state: AppState
  onState: (state: AppState) => void
  notify: (message: string) => void
}

/** Company name and password, after the first launch. */
export function AccessSection({ state, onState, notify }: Props) {
  const [editing, setEditing] = useState<Editing>(null)
  const [name, setName] = useState('')
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const { company, hasPassword, demo } = state

  function edit(what: Editing) {
    setEditing(what)
    setName(company)
    setCurrent('')
    setNext('')
    setConfirm('')
    setError('')
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    if (editing === 'name' && !name.trim()) return setError("Écrivez le nom de l'entreprise.")
    if (editing === 'password' && !next) return setError('Écrivez le nouveau mot de passe.')
    if (editing === 'password' && next !== confirm) return setError('Les deux mots de passe sont différents.')
    setBusy(true)
    setError('')
    try {
      if (editing === 'name') {
        onState(await window.api.renameCompany(name))
        notify('Nom modifié')
      } else {
        onState(await window.api.changePassword({ current, next: editing === 'remove' ? '' : next }))
        notify(editing === 'remove' ? 'Mot de passe retiré' : hasPassword ? 'Mot de passe modifié' : 'Mot de passe ajouté')
      }
      edit(null)
    } catch (e) {
      setError(errorText(e))
    }
    setBusy(false)
  }

  const secret = (id: string, label: string, value: string, set: (value: string) => void, focus = false) => (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} type="password" autoFocus={focus} value={value} onChange={(e) => set(e.target.value)} />
    </div>
  )

  const foot = (label: string, danger = false) => (
    <>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row-buttons">
        <button type="button" className="btn soft" disabled={busy} onClick={() => edit(null)}>Annuler</button>
        <button type="submit" className={danger ? 'btn danger' : 'btn primary'} disabled={busy}>{label}</button>
      </div>
    </>
  )

  return (
    <section className="box">
      <div className="box-head">
        <h2>Entreprise et mot de passe</h2>
        <p>Changer le nom ou le mot de passe ne touche pas aux clients.</p>
      </div>
      {editing === 'name' ? (
        <form className="settings-form" onSubmit={submit}>
          <div className="field">
            <label htmlFor="company-name">Nom de l'entreprise</label>
            <input id="company-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          {foot('Enregistrer')}
        </form>
      ) : (
        <div className="setting">
          <div>
            <span>Nom</span>
            <strong>{company}</strong>
          </div>
          <button type="button" className="btn soft" onClick={() => edit('name')}>Modifier le nom</button>
        </div>
      )}
      {FEATURES.password &&
        !demo &&
        (editing === 'password' || editing === 'remove' ? (
          <form className="settings-form" onSubmit={submit}>
            {hasPassword && secret('pw-current', 'Mot de passe actuel', current, setCurrent, true)}
            {editing === 'password' && (
              <>
                {secret('pw-next', 'Nouveau mot de passe', next, setNext, !hasPassword)}
                {secret('pw-confirm', 'Confirmez le nouveau mot de passe', confirm, setConfirm)}
              </>
            )}
            {editing === 'remove' ? foot('Retirer le mot de passe', true) : foot('Enregistrer')}
          </form>
        ) : (
          <div className="setting">
            <div>
              <span>Mot de passe</span>
              <strong>{hasPassword ? 'Demandé à l\'ouverture' : 'Aucun'}</strong>
            </div>
            <div className="row-buttons">
              <button type="button" className="btn soft" onClick={() => edit('password')}>{hasPassword ? 'Changer' : 'Ajouter un mot de passe'}</button>
              {hasPassword && <button type="button" className="btn plain-danger" onClick={() => edit('remove')}>Retirer</button>}
            </div>
          </div>
        ))}
    </section>
  )
}
