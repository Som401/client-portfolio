import { FEATURES } from '../../shared/features'
import type { AppState, BackupStatus, SyncStatus } from '../../shared/types'
import { AccessSection } from './AccessSection'
import { BackupSection } from './BackupSection'
import { DeleteAllSection } from './DeleteAllSection'
import { PhoneSection } from './PhoneSection'

export interface SettingsActions {
  notify: (message: string) => void
  fail: (error: unknown) => void
  refresh: () => Promise<void>
}

export function SettingsScreen({ state, onState, sync, backup, count, onRestored, onDeleted, ...actions }: { sync: SyncStatus; backup: BackupStatus; state: AppState; onState: (state: AppState) => void; count: number; onRestored: () => void; onDeleted: (deleted: number) => Promise<void> } & SettingsActions) {
  return (
    <div className="page settings">
      <h1>Téléphone et sauvegarde</h1>
      <div className={FEATURES.usbBackup ? 'two' : 'one'}>
        <PhoneSection sync={sync} demo={state.demo} {...actions} />
        {FEATURES.usbBackup && <BackupSection backup={backup} onRestored={onRestored} {...actions} />}
      </div>
      <div className="two">
        <AccessSection state={state} onState={onState} notify={actions.notify} />
        <DeleteAllSection count={count} demo={state.demo} onDeleted={onDeleted} />
      </div>
    </div>
  )
}
