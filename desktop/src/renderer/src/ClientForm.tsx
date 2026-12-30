import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { cleanTags, fold, phoneKey, topTags } from '../../shared/clients'
import type { Client, ClientInput } from '../../shared/types'
import { errorText } from './format'
import { toJpeg } from './photo'
import { Picture, srcOf } from './ui'

interface Props {
  /** null to create a client. */
  client: Client | null
  clients: Client[]
  onDirty: (dirty: boolean) => void
  onSave: (input: ClientInput) => Promise<void>
  onCancel: () => void
}

export function ClientForm({ client, clients, onDirty, onSave, onCancel }: Props) {
  const [initial] = useState(() => ({
    name: client?.name ?? '',
    phone: client?.phone ?? '',
    address: client?.address ?? '',
    words: client?.tags.join(', ') ?? ''
  }))
  const [values, setValues] = useState(initial)
  /** undefined: unchanged, null: removed. */
  const [photo, setPhoto] = useState<Uint8Array<ArrayBuffer> | null | undefined>(undefined)
  const [preview, setPreview] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [photoError, setPhotoError] = useState('')
  const [warnedKey, setWarnedKey] = useState('')
  const [saving, setSaving] = useState(false)
  const [reading, setReading] = useState(false)
  const file = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!photo) return setPreview(null)
    const url = URL.createObjectURL(new Blob([photo], { type: 'image/jpeg' }))
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [photo])

  const dirty = photo !== undefined || (Object.keys(initial) as (keyof typeof initial)[]).some((k) => initial[k] !== values[k])
  useEffect(() => {
    onDirty(dirty)
  }, [dirty, onDirty])

  const src = photo === undefined ? srcOf(client?.photo ?? null) : preview
  const hasPhoto = photo === undefined ? !!client?.photo : photo !== null

  const key = phoneKey(values.phone)
  const twin = !client && key ? clients.find((c) => phoneKey(c.phone) === key) : undefined
  const warned = !!twin && warnedKey === key

  const allTags = useMemo(() => topTags(clients, Infinity), [clients])
  const typed = new Set(values.words.split(',').map((t) => fold(t.trim())))
  const suggestions = allTags.filter((t) => !typed.has(fold(t))).slice(0, 6)

  function change(name: keyof typeof initial, value: string) {
    setValues((v) => ({ ...v, [name]: value }))
    setError('')
  }

  function addTag(tag: string) {
    const before = values.words.replace(/[\s,]+$/, '')
    change('words', before ? `${before}, ${tag}` : tag)
  }

  async function pick(event: ChangeEvent<HTMLInputElement>) {
    const chosen = event.target.files?.[0]
    event.target.value = ''
    if (!chosen) return
    setPhotoError('')
    setReading(true)
    try {
      setPhoto(await toJpeg(chosen))
    } catch {
      setPhotoError('Cette photo ne peut pas être lue. Choisissez une image JPEG ou PNG.')
    }
    setReading(false)
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (saving || reading) return
    if (!values.name.trim()) return setError('Écrivez le nom du client.')
    if (twin && !warned) return setWarnedKey(key)
    setSaving(true)
    setError('')
    try {
      await onSave({
        name: values.name.trim(),
        phone: values.phone.trim(),
        address: values.address.trim(),
        tags: cleanTags(values.words.split(',')),
        photo
      })
    } catch (e) {
      setError(errorText(e))
      setSaving(false)
    }
  }

  const field = (name: keyof typeof initial, label: string, placeholder: string) => (
    <div className="field">
      <label htmlFor={`f-${name}`}>{label}</label>
      <input id={`f-${name}`} value={values[name]} placeholder={placeholder} autoComplete="off" onChange={(e) => change(name, e.target.value)} />
    </div>
  )

  return (
    <form className="client-form" onSubmit={submit} noValidate>
      <div className="panel-scroll fields">
        <h2>{client ? 'Modifier la fiche' : 'Nouveau client'}</h2>
        <div className="photo-row">
          <div className="thumb">
            <Picture src={src} name={values.name} />
          </div>
          <div className="photo-buttons">
            <button type="button" className="btn soft" disabled={reading} onClick={() => file.current?.click()}>Choisir une photo</button>
            {hasPhoto && (
              <button type="button" className="btn link" onClick={() => setPhoto(client?.photo ? null : undefined)}>Retirer la photo</button>
            )}
          </div>
          <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={pick} />
        </div>
        {photoError && <p className="error" role="alert">{photoError}</p>}
        {field('name', 'Nom', 'Nom et prénom')}
        {field('phone', 'Téléphone', '98 000 000')}
        {field('address', 'Adresse', 'Rue, ville')}
        {field('words', 'Mots-clés, séparés par des virgules', 'Fiat, Filtres')}
        {suggestions.length > 0 && (
          <div className="chips suggestions" role="group" aria-label="Mots-clés proposés">
            {suggestions.map((t) => (
              <button key={t} type="button" className="chip" onClick={() => addTag(t)}>{t}</button>
            ))}
          </div>
        )}
        <p className="error" role="alert">{error}</p>
      </div>
      {warned && <p className="twin" role="alert">Ce numéro est déjà sur la fiche de {twin.name}.</p>}
      <div className="panel-foot">
        <button type="button" className="btn soft" onClick={onCancel}>Annuler</button>
        <button type="submit" className="btn primary wide" disabled={saving || reading}>
          {warned ? 'Enregistrer quand même' : 'Enregistrer'}
        </button>
      </div>
    </form>
  )
}
