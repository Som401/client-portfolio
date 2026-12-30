import { useState } from 'react'
import { photoUrl } from '../../shared/types'

export const ICONS = {
  clients:
    'M9 11a3.5 3.5 0 1 0 0-7a3.5 3.5 0 0 0 0 7z M2.5 20c0-3.6 2.9-6 6.5-6s6.500 2.400 6.500 6 M16 4.300a3.500 3.500 0 0 1 0 6.400 M18 14.500c2.100.8 3.500 2.800 3.500 5.500',
  received: 'M12 4v11 M7.500 10.500L12 15l4.500-4.500 M4 16v4h16v-4',
  settings: 'M7 3h10v18H7z M11 18h2',
  lock: 'M6 11h12v9H6z M8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  search: 'M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14z M16.2 16.2L20.5 20.5',
  close: 'M6 6l12 12M18 6L6 18',
  plus: 'M12 5v14M5 12h14'
}

export function Icon({ d, size = 22, width = 1.8 }: { d: string; size?: number; width?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  )
}

export function Logo({ size }: { size: number }) {
  return (
    <svg className="logo" width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <rect width="48" height="48" rx="13" />
      <circle cx="24" cy="24" r="12.500" fill="none" stroke="#fff" strokeWidth="5" strokeDasharray="5.545 1" />
      <circle cx="24" cy="24" r="4.500" fill="#fff" />
    </svg>
  )
}

const initials = (name: string): string =>
  name.trim().split(/\s+/).slice(0, 2).map((word) => word[0] ?? '').join('').toUpperCase() || '?'

/** Fills its parent: the image at `src`, or the initials when there is none or it cannot be loaded. */
export function Picture({ src, name }: { src: string | null; name: string }) {
  const [failed, setFailed] = useState<string | null>(null)
  if (src && src !== failed)
    return <img className="picture" src={src} alt="" loading="lazy" decoding="async" onError={() => setFailed(src)} />
  return (
    <svg className="picture noface" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <text x="50" y="60" textAnchor="middle">{initials(name)}</text>
    </svg>
  )
}

export const srcOf = (photo: string | null): string | null => (photo ? photoUrl(photo) : null)
