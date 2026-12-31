import { useCallback, useEffect, useRef, useState } from 'react'
import { FEATURES } from '../../shared/features'
import type { AppState, Client, ClientInput, Snapshot } from '../../shared/types'
import { ClientForm } from './ClientForm'
import { ClientView } from './ClientView'
import { ClientsScreen } from './ClientsScreen'
import { ReceivedScreen } from './ReceivedScreen'
import { SettingsScreen } from './SettingsScreen'
import { Sidebar, type View } from './Sidebar'
import { Toast, type ToastData } from './Toast'
import { errorText } from './format'
import { Icon, ICONS } from './ui'

type Panel = { mode: 'view' | 'edit'; id: string } | { mode: 'new' }

/** Everything behind the lock. Unmounting it drops all client data. */
export function Shell({ state, onState }: { state: AppState; onState: (s: AppState) => void }) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [view, setView] = useState<View>('clients')
  const [query, setQuery] = useState('')
  const [tag, setTag] = useState<string | null>(null)
  const [panel, setPanel] = useState<Panel | null>(null)
  const [shown, setShown] = useState<Panel | null>(null)
  if (panel && panel !== shown) setShown(panel)
  const [pending, setPending] = useState<(() => void) | null>(null)
  const [toast, setToast] = useState<ToastData | null>(null)

  const dirty = useRef(false)
  const saving = useRef(false)
  const opener = useRef<HTMLElement | null>(null)
  const aside = useRef<HTMLElement>(null)
  const search = useRef<HTMLInputElement>(null)

  const notify = useCallback((message: string, undo = false) => setToast({ id: Date.now(), message, undo }), [])
  const fail = useCallback((error: unknown) => notify(errorText(error)), [notify])
  const refresh = useCallback(async () => setSnapshot(await window.api.getSnapshot()), [])

  useEffect(() => {
    const unsubscribe = window.api.onSnapshot(setSnapshot)
    refresh().catch(fail)
    return unsubscribe
  }, [refresh, fail])

  const setDirty = useCallback((value: boolean) => {
    dirty.current = value
  }, [])

  /** Runs the action now, or after the user agrees to lose the unsaved form. */
  const guard = useCallback((action: () => void) => {
    if (saving.current) return
    if (dirty.current) setPending(() => action)
    else action()
  }, [])

  const show = useCallback((next: Panel | null) => {
    dirty.current = false
    setPending(null)
    setPanel((current) => {
      if (next && !current) opener.current = document.activeElement as HTMLElement | null
      return next
    })
  }, [])

  const open = useCallback((client: Client) => guard(() => show({ mode: 'view', id: client.id })), [guard, show])
  const close = useCallback(() => guard(() => show(null)), [guard, show])
  const create = useCallback(() => guard(() => show({ mode: 'new' })), [guard, show])

  // Focus goes into the panel when it opens, and back where it was when it closes.
  const wasOpen = useRef(false)
  useEffect(() => {
    if (panel) {
      const target = panel.mode === 'view' ? aside.current : aside.current?.querySelector<HTMLElement>('input:not([type=file])')
      target?.focus({ preventScroll: true })
    } else if (wasOpen.current) {
      const back = opener.current
      if (back?.isConnected && back !== document.body) back.focus({ preventScroll: true })
      else search.current?.focus({ preventScroll: true })
    }
    wasOpen.current = !!panel
  }, [panel])

  const clients = snapshot?.clients
  const current = shown && shown.mode !== 'new' ? clients?.find((c) => c.id === shown.id) : undefined

  // The card on screen can disappear (undo, restore).
  useEffect(() => {
    if (clients && panel && panel.mode !== 'new' && !clients.some((c) => c.id === panel.id)) show(null)
  }, [clients, panel, show])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        if (event.defaultPrevented) return
        if (pending) setPending(null)
        else if (panel) close()
        else if (query && document.activeElement === search.current) setQuery('')
        return
      }
      const typing = (event.target as HTMLElement).closest('input, textarea, select')
      const find = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f'
      const slash = event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey
      if (typing || !(find || slash)) return
      event.preventDefault()
      guard(() => {
        if (view !== 'clients') {
          show(null)
          setView('clients')
        }
        requestAnimationFrame(() => search.current?.focus())
      })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pending, panel, query, view, close, guard, show])

  if (!snapshot) return <Toast toast={toast} onUndo={() => {}} onDone={() => setToast(null)} />

  const duplicates = FEATURES.duplicateMerge ? snapshot.duplicates : []

  async function save(input: ClientInput) {
    const editing = panel?.mode === 'edit' ? panel.id : null
    saving.current = true
    try {
      const saved = editing ? await window.api.updateClient(editing, input) : await window.api.createClient(input)
      await refresh()
      saving.current = false
      show({ mode: 'view', id: saved.id })
      notify(editing ? 'Fiche modifiée' : 'Client ajouté', true)
    } finally {
      saving.current = false
    }
  }

  async function remove(id: string) {
    try {
      await window.api.deleteClient(id)
      show(null)
      await refresh()
      notify('Fiche supprimée', true)
    } catch (e) {
      fail(e)
    }
  }

  async function decide(action: (id: string) => Promise<Client>, id: string, message: string) {
    try {
      await action(id)
      await refresh()
      notify(message, true)
    } catch (e) {
      fail(e)
    }
  }

  async function undo() {
    setToast(null)
    try {
      await window.api.undo()
      await refresh()
    } catch (e) {
      fail(e)
    }
  }

  return (
    <>
      <Sidebar
        company={state.company}
        view={view}
        clientCount={snapshot.clients.length}
        duplicateCount={duplicates.length}
        backup={state.demo ? null : snapshot.backup}
        onView={(next) =>
          guard(() => {
            show(null)
            setView(next)
          })
        }
        onLock={state.hasPassword && FEATURES.password ? () => guard(() => void window.api.lock().then(onState, fail)) : null}
      />

      <main className="content">
        {view === 'clients' && (
          <ClientsScreen
            clients={snapshot.clients}
            query={query}
            tag={tag}
            searchRef={search}
            selected={panel && panel.mode !== 'new' ? panel.id : null}
            onQuery={(value) => {
              setQuery(value)
              if (!dirty.current && panel) show(null)
            }}
            onTag={(value) => {
              setTag(value)
              if (!dirty.current && panel) show(null)
            }}
            onOpen={open}
            onCreate={create}
          />
        )}
        {view === 'received' && (
          <ReceivedScreen
            clients={snapshot.clients}
            duplicates={duplicates}
            lastSyncAt={snapshot.sync.lastSyncAt}
            onOpen={open}
            onMerge={(id) => decide(window.api.mergeDuplicate, id, 'Fiches réunies')}
            onKeepBoth={(id) => decide(window.api.keepBoth, id, 'Les deux fiches sont gardées')}
          />
        )}
        {view === 'settings' && (
          <SettingsScreen
            sync={snapshot.sync}
            backup={snapshot.backup}
            state={state}
            onState={onState}
            notify={notify}
            fail={fail}
            refresh={refresh}
            count={snapshot.clients.length + duplicates.length}
            onRestored={() => show(null)}
            onDeleted={async (deleted) => {
              setQuery('')
              setTag(null)
              await refresh()
              notify(deleted > 1 ? `${deleted.toLocaleString('fr-FR')} clients supprimés` : '1 client supprimé', true)
            }}
          />
        )}
      </main>

      <aside ref={aside} className={panel ? 'panel move glass open' : 'panel move glass'} aria-label="Fiche client" tabIndex={-1} inert={!panel}>
        <button type="button" className="panel-close" onClick={close} aria-label="Fermer la fiche">
          <Icon d={ICONS.close} width={2.2} />
        </button>
        {shown?.mode === 'view' && current && (
          <ClientView
            key={current.id}
            client={current}
            onEdit={() => show({ mode: 'edit', id: current.id })}
            onDelete={() => remove(current.id)}
            onTag={(value) => {
              setTag(value)
              setQuery('')
              setView('clients')
              show(null)
            }}
          />
        )}
        {shown && (shown.mode === 'new' || (shown.mode === 'edit' && current)) && (
          <ClientForm
            // A new object each time the form is opened, so it always starts fresh.
            key={formKey(shown)}
            client={shown.mode === 'edit' ? current! : null}
            clients={snapshot.clients}
            onDirty={setDirty}
            onSave={save}
            onCancel={() => guard(() => show(shown.mode === 'edit' ? { mode: 'view', id: shown.id } : null))}
          />
        )}
        {pending && panel && (
          <div className="discard" role="alertdialog" aria-labelledby="discard-title">
            <p id="discard-title">Abandonner les modifications&nbsp;?</p>
            <div className="row-buttons">
              <button type="button" className="btn soft" autoFocus onClick={() => setPending(null)}>Continuer la saisie</button>
              <button
                type="button"
                className="btn danger"
                onClick={() => {
                  dirty.current = false
                  setPending(null)
                  pending()
                }}
              >
                Abandonner
              </button>
            </div>
          </div>
        )}
      </aside>

      <Toast toast={toast} onUndo={undo} onDone={() => setToast(null)} />
    </>
  )
}

const keys = new WeakMap<Panel, number>()
let nextKey = 0

function formKey(panel: Panel): number {
  if (!keys.has(panel)) keys.set(panel, ++nextKey)
  return keys.get(panel)!
}
