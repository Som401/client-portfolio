import { FEATURES } from '../../shared/features'
import type { BackupStatus, SyncStatus } from '../../shared/types'
import { BackupSection } from './BackupSection'
import { PhoneSection } from './PhoneSection'

export interface SettingsActions {
  notify: (message: string) => void
  fail: (error: unknown) => void
  refresh: () => Promise<void>
}

export function SettingsScreen({ sync, backup, demo, onRestored, ...actions }: { sync: SyncStatus; backup: BackupStatus; demo: boolean; onRestored: () => void } & SettingsActions) {
  return (
    <div className="page settings">
      <h1>Téléphone et sauvegarde</h1>
      <div className={FEATURES.usbBackup ? 'two' : 'one'}>
        <PhoneSection sync={sync} demo={demo} {...actions} />
        {FEATURES.usbBackup && <BackupSection backup={backup} onRestored={onRestored} {...actions} />}
      </div>
    </div>
  )
}
