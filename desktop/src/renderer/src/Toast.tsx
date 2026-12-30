import { useEffect, useRef, useState } from 'react'

export interface ToastData {
  id: number
  message: string
  undo: boolean
}

const DURATION = 6000

export function Toast({ toast, onUndo, onDone }: { toast: ToastData | null; onUndo: () => void; onDone: () => void }) {
  // Kept after closing so that the text stays during the exit transition.
  const [last, setLast] = useState(toast)
  if (toast && toast !== last) setLast(toast)
  const [hover, setHover] = useState(false)
  const [focus, setFocus] = useState(false)
  const left = useRef(DURATION)
  const done = useRef(onDone)
  done.current = onDone

  useEffect(() => {
    left.current = DURATION
  }, [toast])

  useEffect(() => {
    if (!toast) {
      setHover(false)
      setFocus(false)
      return
    }
    if (hover || focus) return
    const start = Date.now()
    const timer = setTimeout(() => done.current(), left.current)
    return () => {
      clearTimeout(timer)
      left.current = Math.max(1000, left.current - (Date.now() - start))
    }
  }, [toast, hover, focus])

  return (
    <div
      className={toast ? 'toast move open' : 'toast move'}
      role="status"
      inert={!toast}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={() => setFocus(true)}
      onBlur={() => setFocus(false)}
    >
      <span>{last?.message}</span>
      {last?.undo && <button type="button" onClick={onUndo}>Annuler</button>}
    </div>
  )
}
