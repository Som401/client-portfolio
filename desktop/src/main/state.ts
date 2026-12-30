import { FEATURES } from '../shared/features'
import type { AppState } from '../shared/types'
import type { Data } from './backup'
import { UserError } from './errors'
import { checkPassword, hasPassword, setPassword } from './password'

/** Setup, lock and unlock. */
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
    if (typeof company !== 'string' || !company.trim()) throw new UserError('Écrivez le nom de votre société.')
    if (company.trim().length > 100) throw new UserError('Le nom de la société est trop long.')
    if (typeof password !== 'string' || password.length > 200) throw new UserError('Le mot de passe est incorrect.')
    this.busy = true
    try {
      if (FEATURES.password && password) await setPassword(this.data.store.dataDir, password)
      this.data.store.setSetting('company', company.trim())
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

  lock(): AppState {
    if (this.state().phase === 'ready' && this.protected()) {
      this.locked = true
      this.onChange()
    }
    return this.state()
  }
}
