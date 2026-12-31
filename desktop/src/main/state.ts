import { FEATURES } from '../shared/features'
import type { AppState } from '../shared/types'
import type { Data } from './backup'
import { UserError } from './errors'
import { checkPassword, hasPassword, removePassword, setPassword } from './password'

function companyName(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) throw new UserError('Écrivez le nom de l’entreprise.')
  if (value.trim().length > 100) throw new UserError('Le nom de l’entreprise est trop long.')
  return value.trim()
}

/** Setup, lock, unlock, company name and password. */
export class Session {
  private locked: boolean
  private busy = false

  constructor(private data: Data, private demo: boolean, private onChange: () => void = () => {}) {
    this.locked = this.protected()
  }

  private protected(): boolean {
    return FEATURES.password && !this.demo && hasPassword(this.data.store.dataDir)
  }

  private company(): string {
    return this.data.store.getSetting('company') ?? ''
  }

  state(): AppState {
    const company = this.company()
    return {
      phase: !company ? 'setup' : this.locked ? 'locked' : 'ready',
      company,
      hasPassword: this.protected(),
      demo: this.demo
    }
  }

  requireReady(): void {
    if (this.state().phase !== 'ready') throw new UserError('L’application est verrouillée.')
  }

  async setup(input: unknown): Promise<AppState> {
    const { company, password } = (input ?? {}) as { company?: unknown; password?: unknown }
    if (this.busy || this.state().phase !== 'setup') throw new UserError('L’application est déjà configurée.')
    const name = companyName(company)
    if (typeof password !== 'string' || password.length > 200) throw new UserError('Le mot de passe est incorrect.')
    this.busy = true
    try {
      if (FEATURES.password && password) await setPassword(this.data.store.dataDir, password)
      this.data.store.setSetting('company', name)
      this.locked = false
    } finally {
      this.busy = false
    }
    this.onChange()
    return this.state()
  }

  async unlock(password: unknown): Promise<AppState> {
    if (this.state().phase !== 'locked') return this.state()
    if (typeof password !== 'string' || password.length > 200 || !(await checkPassword(this.data.store.dataDir, password))) {
      throw new UserError('Mot de passe incorrect.')
    }
    this.locked = false
    this.onChange()
    return this.state()
  }

  /** Only a label: the clients do not depend on it. */
  rename(company: unknown): AppState {
    this.data.store.setSetting('company', companyName(company))
    this.onChange()
    return this.state()
  }

  async changePassword(input: unknown): Promise<AppState> {
    const { current, next } = (input ?? {}) as { current?: unknown; next?: unknown }
    if (!FEATURES.password || this.demo) throw new UserError('Le mot de passe est désactivé en démonstration.')
    if (typeof current !== 'string' || typeof next !== 'string') throw new UserError('Le mot de passe est incorrect.')
    if (next.length > 200) throw new UserError('Le mot de passe est trop long.')
    if (this.busy) throw new UserError('Une autre opération est en cours. Attendez qu’elle se termine.')
    this.busy = true
    try {
      const { dataDir } = this.data.store
      if (current.length > 200 || !(await checkPassword(dataDir, current))) throw new UserError('Le mot de passe actuel est incorrect.')
      if (next) await setPassword(dataDir, next)
      else removePassword(dataDir)
    } finally {
      this.busy = false
    }
    this.onChange()
    return this.state()
  }

  lock(): AppState {
    if (this.state().phase === 'ready' && this.protected()) {
      this.locked = true
      this.onChange()
    }
    return this.state()
  }
}
