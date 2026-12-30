import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { AppError } from './errors.ts'
import type { Store } from './store.ts'

const MAX_TRIES = 5
const WAIT_MS = 5 * 60_000
export const ADMIN_MS = 12 * 60 * 60_000

/** The admin PIN: stored scrambled, with a pause after repeated wrong tries. */
export class AdminPin {
  private store: Store
  private now: () => number
  private tries = new Map<string, { count: number; until: number }>()

  constructor(store: Store, now: () => number) {
    this.store = store
    this.now = now
  }

  isSet(): boolean {
    return this.store.setting('pin') !== null
  }

  /** Changing the PIN signs every admin out. */
  set(pin: unknown): void {
    if (typeof pin !== 'string' || !/^\d{4,8}$/.test(pin)) {
      throw new AppError('pin_invalid', 'Le code doit contenir de 4 à 8 chiffres.')
    }
    const salt = randomBytes(16)
    this.store.setSetting('pin', `${salt.toString('hex')}:${scryptSync(pin, salt, 32).toString('hex')}`)
    this.store.clearAdmins()
    this.tries.clear()
  }

  check(pin: unknown, from: string): void {
    const saved = this.store.setting('pin')
    if (!saved) throw new AppError('pin_missing', "Aucun code n’est encore défini.", 409)
    const tried = this.tries.get(from)
    if (tried && tried.until <= this.now()) this.tries.delete(from)
    else if (tried && tried.count >= MAX_TRIES) {
      throw new AppError('pin_wait', "Trop d’essais. Réessayez dans 5 minutes.", 429)
    }
    const [salt, hash] = saved.split(':') as [string, string]
    const given = scryptSync(typeof pin === 'string' ? pin.slice(0, 20) : '', Buffer.from(salt, 'hex'), 32)
    if (!timingSafeEqual(given, Buffer.from(hash, 'hex'))) {
      this.tries.set(from, { count: (this.tries.get(from)?.count ?? 0) + 1, until: this.now() + WAIT_MS })
      throw new AppError('pin_wrong', 'Code incorrect.', 403)
    }
    this.tries.delete(from)
  }
}
