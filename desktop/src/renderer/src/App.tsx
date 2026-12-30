import { useEffect, useState } from 'react'
import type { AppState } from '../../shared/types'
import { LockScreen, SetupScreen } from './Gate'
import { Shell } from './Shell'
import { errorText } from './format'

export function App() {
  const [state, setState] = useState<AppState | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    const unsubscribe = window.api.onState(setState)
    window.api.getState().then(setState, (e) => setError(errorText(e)))
    return unsubscribe
  }, [])

  useEffect(() => {
    if (state?.company) document.title = state.company
  }, [state?.company])

  if (!state) return <p className="boot" role="alert">{error}</p>

  return (
    <div className="app">
      {state.demo && <DemoBanner />}
      <div className="frame">
        {state.phase === 'setup' && <SetupScreen onState={setState} />}
        {state.phase === 'locked' && <LockScreen company={state.company} onState={setState} />}
        {state.phase === 'ready' && <Shell state={state} onState={setState} />}
      </div>
    </div>
  )
}

function DemoBanner() {
  const [error, setError] = useState('')
  return (
    <div className="demo">
      <p>{error || "Démonstration avec des clients fictifs. Rien n'est gardé."}</p>
      <button type="button" onClick={() => window.api.quitDemo().catch((e) => setError(errorText(e)))}>
        Quitter la démonstration
      </button>
    </div>
  )
}
