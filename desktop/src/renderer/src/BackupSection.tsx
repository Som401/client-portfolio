import { useState } from 'react'
import type { BackupStatus } from '../../shared/types'
import { capitalize, when } from './format'
import type { SettingsActions } from './SettingsScreen'

type Busy = 'copy' | 'folder' | 'restore' | null

export function BackupSection({ backup, onRestored, notify, fail, refresh }: { backup: BackupStatus; onRestored: () => void } & SettingsActions) {
  const [busy, setBusy] = useState<Busy>(null)
  const [confirming, setConfirming] = useState(false)
  const { folder, available, lastAt, lastError } = backup

  async function run(kind: Busy, action: () => Promise<void>) {
    setBusy(kind)
    try {
      await action()
    } catch (e) {
      fail(e)
    }
    setBusy(null)
  }

  const choose = () =>
    run('folder', async () => {
      await window.api.chooseBackupFolder()
      await refresh()
    })

  const copy = () =>
    run('copy', async () => {
      const status = await window.api.backupNow()
      await refresh()
      notify(status.lastError ?? 'Sauvegarde terminée')
    })

  const restore = () => {
    setConfirming(false)
    void run('restore', async () => {
      if (!(await window.api.restoreBackup())) return
      onRestored()
      await refresh()
      notify('Sauvegarde restaurée')
    })
  }

  return (
    <section className="box">
      <div className="box-head">
        <h2>Sauvegarde</h2>
        <p>Une copie de tous les clients et des photos, sur la clé USB.</p>
      </div>
      <dl>
        <dt>Dernière copie</dt>
        <dd>{lastAt ? capitalize(when(lastAt)) : 'Jamais'}</dd>
        <dt>Clé USB</dt>
        <dd className={folder && available ? undefined : 'warn'}>{!folder ? 'À choisir' : available ? 'Branchée' : 'Non branchée'}</dd>
        {folder && (
          <>
            <dt>Dossier</dt>
            <dd className="path">{folder}</dd>
          </>
        )}
        <dt>Automatique</dt>
        <dd>Tous les jours à 12:00</dd>
      </dl>
      {lastError && <p className="alert" role="alert">{lastError}</p>}
      <div className="row-buttons">
        {folder ? (
          <>
            <button type="button" className="btn primary" disabled={!!busy} onClick={copy}>
              {busy === 'copy' ? 'Copie en cours…' : 'Sauvegarder maintenant'}
            </button>
            <button type="button" className="btn soft" disabled={!!busy} onClick={choose}>Changer d'emplacement</button>
          </>
        ) : (
          <button type="button" className="btn primary" disabled={!!busy} onClick={choose}>Choisir la clé USB</button>
        )}
      </div>
      <div className="usb">
        {confirming ? (
          <>
            <p role="alert">Les fiches actuelles seront remplacées par celles de la sauvegarde. Une copie des fiches actuelles est gardée sur ce PC.</p>
            <div className="row-buttons">
              <button type="button" className="btn soft" autoFocus onClick={() => setConfirming(false)}>Annuler</button>
              <button type="button" className="btn danger" onClick={restore}>Choisir la sauvegarde</button>
            </div>
          </>
        ) : (
          <button type="button" className="btn soft start" disabled={!!busy} onClick={() => setConfirming(true)}>Restaurer une sauvegarde</button>
        )}
      </div>
    </section>
  )
}
