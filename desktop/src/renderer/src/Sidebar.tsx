import { FEATURES } from '../../shared/features'
import type { BackupStatus } from '../../shared/types'
import { capitalize, when } from './format'
import { Icon, ICONS, Logo } from './ui'

export type View = 'clients' | 'received' | 'settings'

interface Props {
  company: string
  view: View
  clientCount: number
  duplicateCount: number
  /** null: not shown. */
  backup: BackupStatus | null
  onView: (view: View) => void
  onLock: (() => void) | null
}

const OLD = 3 * 24 * 60 * 60 * 1000

export function Sidebar({ company, view, clientCount, duplicateCount, backup, onView, onLock }: Props) {
  const items: [View, string, number | null][] = [
    ['clients', 'Clients', clientCount],
    ['received', 'Reçus du téléphone', duplicateCount || null],
    ['settings', 'Téléphone et sauvegarde', null]
  ]
  return (
    <nav className="side" aria-label="Menu principal">
      <div className="brand">
        <Logo size={38} />
        <div>{company}</div>
      </div>
      {items.map(([id, label, count]) => (
        <button key={id} type="button" className="nav" aria-current={view === id ? 'page' : undefined} onClick={() => onView(id)}>
          <Icon d={ICONS[id]} />
          <span className="nav-label">{label}</span>
          {count !== null && <span className={id === 'received' ? 'badge' : 'count'}>{count}</span>}
        </button>
      ))}
      <div className="grow" />
      {FEATURES.usbBackup && backup && <BackupFoot backup={backup} />}
      {onLock && (
        <button type="button" className="nav lock" onClick={onLock}>
          <Icon d={ICONS.lock} />
          Verrouiller
        </button>
      )}
    </nav>
  )
}

function BackupFoot({ backup: { folder, lastAt } }: { backup: BackupStatus }) {
  const warn = !folder || !lastAt || Date.now() - Date.parse(lastAt) > OLD
  const title = !folder ? 'Aucune sauvegarde' : warn ? 'Sauvegarde à refaire' : 'Sauvegardé sur clé USB'
  const detail = !folder ? 'Choisissez une clé USB' : lastAt ? capitalize(when(lastAt)) : 'Pas encore de copie'
  return (
    <div className={warn ? 'backup-foot warn' : 'backup-foot'}>
      <span>{title}</span>
      <span>{detail}</span>
    </div>
  )
}
