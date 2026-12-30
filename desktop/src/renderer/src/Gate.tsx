import { useRef, useState, type FormEvent } from 'react'
import { FEATURES } from '../../shared/features'
import type { AppState } from '../../shared/types'
import { errorText } from './format'
import { Logo } from './ui'

export function LockScreen({ company, onState }: { company: string; onState: (s: AppState) => void }) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const next = await window.api.unlock(password)
      if (next.phase !== 'locked') return onState(next)
      setError('Mot de passe incorrect.')
    } catch (e) {
      setError(errorText(e))
    }
    setBusy(false)
    setPassword('')
    input.current?.focus()
  }

  return (
    <main className="gate">
      <form onSubmit={submit}>
        <div className="gate-head">
          <Logo size={56} />
          <h1>{company}</h1>
          <p>Le fichier clients est protégé par un mot de passe.</p>
        </div>
        <div className="field big">
          <label htmlFor="mdp">Mot de passe</label>
          <input
            id="mdp"
            ref={input}
            type="password"
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-describedby="mdp-err"
            aria-invalid={!!error}
          />
          <p id="mdp-err" className="error" role="alert">{error}</p>
        </div>
        <button type="submit" className="btn primary tall">Ouvrir</button>
      </form>
    </main>
  )
}

export function SetupScreen({ onState }: { onState: (s: AppState) => void }) {
  const [company, setCompany] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function attempt(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (e) {
      setError(errorText(e))
    }
    setBusy(false)
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    if (!company.trim()) return setError("Écrivez le nom de l'entreprise.")
    if (password !== confirm) return setError('Les deux mots de passe sont différents.')
    void attempt(async () => onState(await window.api.setup({ company: company.trim(), password })))
  }

  return (
    <main className="gate">
      <form onSubmit={submit}>
        <div className="gate-head">
          <Logo size={56} />
          <h1>Bienvenue</h1>
        </div>
        <div className="field big">
          <label htmlFor="company">Nom de l'entreprise</label>
          <input id="company" autoFocus value={company} onChange={(e) => setCompany(e.target.value)} />
        </div>
        {FEATURES.password && (
          <>
            <div className="field big">
              <label htmlFor="pw1">Mot de passe</label>
              <input id="pw1" type="password" value={password} onChange={(e) => setPassword(e.target.value)} aria-describedby="pw-hint" />
              <p id="pw-hint" className="hint">Laissez vide pour ouvrir sans mot de passe.</p>
            </div>
            <div className="field big">
              <label htmlFor="pw2">Confirmez le mot de passe</label>
              <input id="pw2" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
            </div>
          </>
        )}
        <p className="error" role="alert">{error}</p>
        <div className="stack">
          <button type="submit" className="btn primary tall" disabled={busy}>Commencer</button>
          <button type="button" className="btn soft tall" disabled={busy} onClick={() => void attempt(() => window.api.startDemo())}>
            Essayer avec des clients fictifs
          </button>
        </div>
      </form>
    </main>
  )
}
