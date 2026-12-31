import { useCallback, useEffect, useRef, useState } from 'react'
import { FEATURES } from '../../shared/features'
import type { PairedPhone, Pairing, SyncStatus } from '../../shared/types'
import { errorText, importSummary, when } from './format'
import type { SettingsActions } from './SettingsScreen'

const phoneId = (p: PairedPhone) => `${p.id} ${p.pairedAt}`

export function PhoneSection({ sync, demo, notify, fail, refresh }: { sync: SyncStatus; demo: boolean } & SettingsActions) {
  const { phones } = sync
  const [pairing, setPairing] = useState<Pairing | null>(null)
  const [pairingError, setPairingError] = useState('')
  const [confirming, setConfirming] = useState<string | null>(null)
  const [importing, setImporting] = useState(false)
  const request = useRef(0)
  const known = useRef(new Set(phones.map(phoneId)))
  const wanted = useRef(false)

  const start = useCallback(async () => {
    const id = ++request.current
    wanted.current = true
    setPairingError('')
    try {
      const next = await window.api.startPairing()
      if (id === request.current) setPairing(next)
    } catch (e) {
      if (id !== request.current) return
      setPairing(null)
      setPairingError(errorText(e))
    }
  }, [])

  // With no phone yet, the code is shown right away.
  const none = useRef(phones.length === 0 && !demo)
  useEffect(() => {
    if (none.current) void start()
    return () => void request.current++
  }, [start])

  useEffect(() => {
    if (!pairing) return
    const timer = setTimeout(() => void start(), Math.max(5000, Date.parse(pairing.expiresAt) - Date.now()))
    return () => clearTimeout(timer)
  }, [pairing, start])

  useEffect(() => {
    const added = phones.some((p) => !known.current.has(phoneId(p)))
    known.current = new Set(phones.map(phoneId))
    if (!added || !wanted.current) return
    wanted.current = false
    request.current++
    setPairing(null)
    notify('Téléphone connecté')
  }, [phones, notify])

  async function disconnect(id: string) {
    setConfirming(null)
    try {
      await window.api.removePhone(id)
      await refresh()
      notify('Téléphone déconnecté')
    } catch (e) {
      fail(e)
    }
  }

  async function importFile() {
    setImporting(true)
    try {
      const result = await window.api.importFile()
      if (result) {
        await refresh()
        notify(importSummary(result))
      }
    } catch (e) {
      fail(e)
    }
    setImporting(false)
  }

  const intro =
    phones.length === 0
      ? 'Aucun téléphone connecté pour le moment.'
      : `${phones.length === 1 ? `${phones[0].name} connecté.` : `${phones.length} téléphones connectés.`} Les nouveaux clients arrivent tout seuls par le Wi-Fi du bureau.`

  return (
    <section className="box">
      <div className="box-head">
        <h2>Téléphone</h2>
        <p>{intro}</p>
      </div>
      {sync.error && <p className="alert" role="alert">{sync.error}</p>}
      {phones.length > 0 && (
        <ul className="phones">
          {phones.map((p) => (
            <li key={p.id}>
              <div>
                <strong>{p.name}</strong>
                <span>{p.lastSyncAt ? `Synchronisé ${when(p.lastSyncAt)}` : 'Pas encore synchronisé'}</span>
              </div>
              {confirming === p.id ? (
                <div className="row-buttons">
                  <button type="button" className="btn soft" autoFocus onClick={() => setConfirming(null)}>Non</button>
                  <button type="button" className="btn danger" onClick={() => disconnect(p.id)}>Oui, déconnecter</button>
                </div>
              ) : (
                <button type="button" className="btn plain-danger" onClick={() => setConfirming(p.id)}>Déconnecter</button>
              )}
            </li>
          ))}
        </ul>
      )}
      {pairingError && <p className="alert" role="alert">{pairingError}</p>}
      {demo ? (
        <p>Dans la démonstration, le téléphone ne peut pas être connecté.</p>
      ) : pairing ? (
        <div className="qr">
          <img src={pairing.qr} alt="Code QR pour connecter un téléphone" />
          <p>
            {phones.length > 0 ? 'Pour connecter un autre téléphone, ' : 'Pour connecter le téléphone, '}
            ouvrez l'application dessus et scannez ce code.
            <span>Valable 10 minutes</span>
          </p>
        </div>
      ) : (
        <button type="button" className="btn soft start" onClick={() => void start()}>
          {phones.length > 0 ? 'Connecter un autre téléphone' : 'Afficher le code'}
        </button>
      )}
      {FEATURES.usbImport && (
        <div className="usb">
          <strong>Wi-Fi en panne ?</strong>
          <p>Branchez le téléphone avec le câble USB-C, copiez le fichier « nouveaux-clients » sur le Bureau, puis importez-le.</p>
          <button type="button" className="btn soft start" disabled={importing} onClick={importFile}>{importing ? 'Import en cours…' : 'Importer un fichier'}</button>
        </div>
      )}
    </section>
  )
}
