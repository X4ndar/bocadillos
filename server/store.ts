import type { DatabaseSync, SQLInputValue } from 'node:sqlite'
import { groupLines } from '../shared/kitchen.ts'
import { MAX_PRICE_CENTS, splitDelivery } from '../shared/money.ts'
import {
  CATEGORIES, hasOptions, type Category, type DaySummary, type DayView, type Extra, type LineInput, type MenuItem,
  type OrderLine, type Person, type PersonOrder, type Removable,
} from '../shared/types.ts'
import { AppError } from './errors.ts'

export interface Actor {
  personId: number | null
  isAdmin: boolean
}

export type LineChange = Omit<LineInput, 'menuItemId'>

interface DayRow {
  date: string
  closed_at: string | null
  delivery_cents: number
}

interface LineRow {
  id: number
  date: string
  person_id: number
  person_name: string
  menu_item_id: number
  category: Category
  name: string
  unit_cents: number
  qty: number
  removed: string
  extras: string
  note: string
}

const MAX_QTY = 20

const tidy = (text: unknown) => (typeof text === 'string' ? text.normalize('NFC').replace(/\s+/g, ' ').trim() : '')
const keyOf = (name: string) => name.toLocaleLowerCase('fr')
const sameSet = <T>(a: T[], b: T[]) => a.length === b.length && a.every((x) => b.includes(x))

/** Every rule about people, menu, days and money. The page never decides these. */
export class Store {
  private db: DatabaseSync
  private now: () => Date

  constructor(db: DatabaseSync, now: () => Date = () => new Date()) {
    this.db = db
    this.now = now
  }

  // ---- database helpers

  private get<T>(sql: string, ...args: SQLInputValue[]): T | undefined {
    return this.db.prepare(sql).get(...args) as T | undefined
  }

  private all<T>(sql: string, ...args: SQLInputValue[]): T[] {
    return this.db.prepare(sql).all(...args) as T[]
  }

  private run(sql: string, ...args: SQLInputValue[]): number {
    return Number(this.db.prepare(sql).run(...args).lastInsertRowid)
  }

  private tx<T>(work: () => T): T {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const result = work()
      this.db.exec('COMMIT')
      return result
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  setting(key: string): string | null {
    return this.get<{ value: string }>('SELECT value FROM settings WHERE key = ?', key)?.value ?? null
  }

  setSetting(key: string, value: string): void {
    this.run('INSERT INTO settings VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value)
  }

  // ---- dates

  /** Today on the computer running the app, as YYYY-MM-DD. */
  today(): string {
    const now = this.now()
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
  }

  private dayRow(date: string): DayRow | undefined {
    return this.get<DayRow>('SELECT * FROM days WHERE date = ?', date)
  }

  private requireToday(date: string): void {
    if (date !== this.today()) {
      throw new AppError('day_changed', "Cette page date d’un autre jour. Elle affiche maintenant la commande du jour.", 409)
    }
  }

  private requireOpen(date: string): void {
    this.requireToday(date)
    if (this.dayRow(date)?.closed_at) {
      throw new AppError('day_closed', 'La commande est clôturée : plus aucun changement possible.', 409)
    }
  }

  // ---- people

  /** Creates the person, or refuses with the existing one so the page can ask. */
  chooseName(raw: unknown): Person {
    const name = tidy(raw)
    if (!name || name.length > 40) throw new AppError('name_invalid', 'Écrivez un nom de 1 à 40 caractères.')
    const existing = this.get<Person>('SELECT id, name FROM people WHERE name_key = ?', keyOf(name))
    if (existing) {
      throw new AppError('name_taken', `${existing.name} est déjà utilisé.`, 409, { id: existing.id, name: existing.name })
    }
    return { id: this.run('INSERT INTO people (name, name_key) VALUES (?, ?)', name, keyOf(name)), name }
  }

  person(id: unknown): Person | null {
    if (!Number.isInteger(id)) return null
    const row = this.get<Person>('SELECT id, name FROM people WHERE id = ?', id as number)
    return row ? { id: row.id, name: row.name } : null
  }

  /** People who have ordered at least once, so mistyped names do not pile up. */
  knownPeople(): Person[] {
    return this.all<Person>('SELECT id, name FROM people WHERE id IN (SELECT person_id FROM lines)')
      .map(({ id, name }) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, 'fr'))
  }

  // ---- ordering

  addLine(personId: number, input: LineInput): number {
    return this.tx(() => {
      this.requireOpen(input.date)
      const item = this.get<{ id: number; category: Category; name: string; price_cents: number }>(
        "SELECT * FROM menu_items WHERE id = ? AND hidden = 0 AND category <> 'supplements'", Number.isInteger(input.menuItemId) ? input.menuItemId : -1,
      )
      if (!item) throw new AppError('item_missing', "Cet article n’est plus sur la carte.", 404)
      const { qty, removed, extras, note } = this.checkOptions(input, item.category)

      const twin = this.linesOf(input.date).find(
        (l) =>
          l.person_id === personId && l.menu_item_id === item.id && l.note === note &&
          sameSet(JSON.parse(l.removed) as string[], removed) &&
          sameSet((JSON.parse(l.extras) as Extra[]).map((e) => e.id), extras.map((e) => e.id)),
      )
      if (twin) {
        if (twin.qty + qty > MAX_QTY) throw new AppError('qty_invalid', `Maximum ${MAX_QTY} fois le même article.`)
        this.run('UPDATE lines SET qty = qty + ? WHERE id = ?', qty, twin.id)
        return twin.id
      }

      this.run('INSERT INTO days (date, delivery_cents) VALUES (?, ?) ON CONFLICT DO NOTHING', input.date, this.deliveryFee())
      return this.run(
        `INSERT INTO lines (date, person_id, menu_item_id, category, name, unit_cents, qty, removed, extras, note)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        input.date, personId, item.id, item.category, item.name, item.price_cents, qty,
        JSON.stringify(removed), JSON.stringify(extras), note,
      )
    })
  }

  updateLine(actor: Actor, id: number, change: LineChange): void {
    this.tx(() => {
      this.requireOpen(change.date)
      const line = this.lineToday(id)
      if (line.person_id !== actor.personId) throw this.notYours()
      const { qty, removed, extras, note } = this.checkOptions(change, line.category, line)
      this.run(
        'UPDATE lines SET qty = ?, removed = ?, extras = ?, note = ? WHERE id = ?',
        qty, JSON.stringify(removed), JSON.stringify(extras), note, id,
      )
    })
  }

  removeLine(actor: Actor, id: number, date: string): void {
    this.tx(() => {
      this.requireOpen(date)
      const line = this.lineToday(id)
      if (line.person_id !== actor.personId && !actor.isAdmin) throw this.notYours()
      this.run('DELETE FROM lines WHERE id = ?', id)
    })
  }

  private lineToday(id: number): LineRow {
    const line = this.linesOf(this.today()).find((l) => l.id === id)
    if (!line) throw new AppError('line_missing', "Cet article n’est plus dans la commande.", 404)
    return line
  }

  private notYours() {
    return new AppError('not_yours', "Vous ne pouvez changer que vos propres articles.", 403)
  }

  /** Accepts what is on offer now, plus whatever the line being changed already had. */
  private checkOptions(input: Omit<LineChange, 'date'>, category: Category, line?: LineRow) {
    const { qty } = input
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) {
      throw new AppError('qty_invalid', `La quantité va de 1 à ${MAX_QTY}.`)
    }
    const allowed = hasOptions(category) ? this.removables().map((r) => r.name) : []
    if (line) allowed.push(...(JSON.parse(line.removed) as string[]))
    const removed = Array.isArray(input.removed) ? [...new Set(input.removed)] : null
    if (!removed || !removed.every((name) => allowed.includes(name))) {
      throw new AppError('removed_invalid', "Un des ingrédients à retirer n’est plus dans la liste. Vérifiez votre choix.")
    }
    const onOffer: Extra[] = hasOptions(category)
      ? this.menu(false)
          .filter((m) => m.category === 'supplements')
          .map(({ id, name, priceCents }) => ({ id, name, priceCents }))
      : []
    if (line) {
      const had = JSON.parse(line.extras) as Extra[]
      onOffer.push(...had.filter((e) => !onOffer.some((o) => o.id === e.id)))
    }
    const wanted: unknown = input.extras
    if (!Array.isArray(wanted) || !wanted.every((id) => onOffer.some((o) => o.id === id))) {
      throw new AppError('extras_invalid', 'Un des suppléments n’est plus proposé. Vérifiez votre choix.')
    }
    const extras = onOffer.filter((o) => wanted.includes(o.id))
    const note = tidy(input.note)
    if (note.length > 120) throw new AppError('note_invalid', 'La note est limitée à 120 caractères.')
    return { qty, removed, extras, note }
  }

  // ---- closing

  closeDay(date: string): void {
    this.tx(() => {
      this.requireOpen(date)
      if (this.linesOf(date).length === 0) throw new AppError('day_empty', "Personne n’a encore commandé.", 409)
      this.run('UPDATE days SET closed_at = ? WHERE date = ?', this.now().toISOString(), date)
    })
  }

  /** Reopening makes it a normal open order again, so it follows current prices. */
  reopenDay(date: string): void {
    this.tx(() => {
      this.requireToday(date)
      if (!this.dayRow(date)?.closed_at) throw new AppError('day_open', 'La commande est déjà ouverte.', 409)
      this.run('UPDATE days SET closed_at = NULL, delivery_cents = ? WHERE date = ?', this.deliveryFee(), date)
      this.refreshOpenLines()
    })
  }

  private refreshOpenLines(): void {
    const date = this.today()
    if (this.dayRow(date)?.closed_at) return
    this.run(
      `UPDATE lines SET
         unit_cents = (SELECT price_cents FROM menu_items WHERE menu_items.id = lines.menu_item_id),
         name = (SELECT name FROM menu_items WHERE menu_items.id = lines.menu_item_id)
       WHERE date = ?`,
      date,
    )
    const menu = new Map(this.menu(true).map((m) => [m.id, m]))
    for (const line of this.linesOf(date)) {
      const extras = (JSON.parse(line.extras) as Extra[]).map((extra) => {
        const { id, name, priceCents } = menu.get(extra.id) ?? extra
        return { id, name, priceCents }
      })
      this.run('UPDATE lines SET extras = ? WHERE id = ?', JSON.stringify(extras), line.id)
    }
  }

  // ---- reading days

  private linesOf(date: string): LineRow[] {
    return this.all<LineRow>(
      `SELECT lines.*, people.name AS person_name FROM lines
       JOIN people ON people.id = lines.person_id WHERE date = ? ORDER BY lines.id`,
      date,
    )
  }

  private statusOf(date: string, row: DayRow | undefined): DayView['status'] {
    if (row?.closed_at) return 'closed'
    return date === this.today() ? 'open' : 'missed'
  }

  dayView(date: string): DayView {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > this.today()) {
      throw new AppError('date_invalid', "Cette date n’existe pas dans l’historique.", 404)
    }
    const row = this.dayRow(date)
    const people = new Map<number, PersonOrder>()
    const lines: OrderLine[] = []
    for (const l of this.linesOf(date)) {
      const extras = JSON.parse(l.extras) as Extra[]
      const line: OrderLine = {
        id: l.id, personId: l.person_id, menuItemId: l.menu_item_id, category: l.category, name: l.name,
        baseCents: l.unit_cents, unitCents: extras.reduce((sum, e) => sum + e.priceCents, l.unit_cents),
        qty: l.qty, removed: JSON.parse(l.removed) as string[], extras, note: l.note,
      }
      lines.push(line)
      const person = people.get(l.person_id) ??
        { id: l.person_id, name: l.person_name, lines: [], itemsCents: 0, deliveryCents: 0, totalCents: 0 }
      person.lines.push(line)
      person.itemsCents += line.unitCents * line.qty
      people.set(l.person_id, person)
    }

    // Lines come in ordering sequence, so the first people are the first to order.
    const deliveryCents = people.size > 0 ? row!.delivery_cents : 0
    const shares = splitDelivery(deliveryCents, people.size)
    const orders = [...people.values()].map((person, i) => ({
      ...person, deliveryCents: shares[i]!, totalCents: person.itemsCents + shares[i]!,
    }))
    const itemsCents = orders.reduce((sum, p) => sum + p.itemsCents, 0)
    return {
      date, status: this.statusOf(date, row), closedAt: row?.closed_at ?? null, people: orders,
      kitchen: groupLines(lines), itemCount: lines.reduce((sum, l) => sum + l.qty, 0),
      itemsCents, deliveryCents, totalCents: itemsCents + deliveryCents,
    }
  }

  /** Dates with at least one item, most recent first. */
  listDays(): DaySummary[] {
    return this.all<{ date: string }>('SELECT DISTINCT date FROM lines ORDER BY date DESC').map(({ date }) => {
      const { status, people, itemCount, totalCents } = this.dayView(date)
      return { date, status, peopleCount: people.length, itemCount, totalCents }
    })
  }

  // ---- menu, removals, delivery (admin)

  menu(includeHidden: boolean): MenuItem[] {
    return this.all<{ id: number; category: Category; name: string; price_cents: number; hidden: number }>(
      'SELECT * FROM menu_items ORDER BY id',
    )
      .filter((m) => includeHidden || !m.hidden)
      .map((m) => ({ id: m.id, category: m.category, name: m.name, priceCents: m.price_cents, hidden: !!m.hidden }))
  }

  /** Names are unique within a section: "Tortilla" may be a supplement and a dish. */
  private checkItemName(raw: unknown, category: Category, exceptId = -1): string {
    const name = tidy(raw)
    if (!name || name.length > 40) throw new AppError('name_invalid', 'Écrivez un nom de 1 à 40 caractères.')
    if (this.menu(true).some((m) => m.id !== exceptId && m.category === category && keyOf(m.name) === keyOf(name))) {
      throw new AppError('name_taken', `${name} est déjà sur la carte, peut-être masqué.`, 409)
    }
    return name
  }

  private checkPrice(cents: unknown): number {
    if (!Number.isInteger(cents) || (cents as number) < 0 || (cents as number) > MAX_PRICE_CENTS) {
      throw new AppError('price_invalid', 'Écrivez un prix comme 19 ou 19,50.')
    }
    return cents as number
  }

  addMenuItem(input: { category: Category; name: string; priceCents: number }): number {
    if (!CATEGORIES.includes(input.category)) throw new AppError('category_invalid', 'Choisissez une catégorie.')
    return this.run(
      'INSERT INTO menu_items (category, name, price_cents) VALUES (?, ?, ?)',
      input.category, this.checkItemName(input.name, input.category), this.checkPrice(input.priceCents),
    )
  }

  updateMenuItem(id: number, change: { name?: string; priceCents?: number; hidden?: boolean }): void {
    this.tx(() => {
      const item = this.menu(true).find((m) => m.id === id)
      if (!item) throw new AppError('item_missing', "Cet article n’est plus sur la carte.", 404)
      this.run(
        'UPDATE menu_items SET name = ?, price_cents = ?, hidden = ? WHERE id = ?',
        change.name === undefined ? item.name : this.checkItemName(change.name, item.category, id),
        change.priceCents === undefined ? item.priceCents : this.checkPrice(change.priceCents),
        Number(change.hidden ?? item.hidden), id,
      )
      this.refreshOpenLines()
    })
  }

  removables(): Removable[] {
    return this.all<Removable>('SELECT id, name FROM removables ORDER BY id').map(({ id, name }) => ({ id, name }))
  }

  addRemovable(raw: unknown): number {
    const name = keyOf(tidy(raw))
    if (!name || name.length > 30) throw new AppError('name_invalid', 'Écrivez un ingrédient de 1 à 30 caractères.')
    if (this.removables().some((r) => r.name === name)) {
      throw new AppError('name_taken', `${name} est déjà dans la liste.`, 409)
    }
    return this.run('INSERT INTO removables (name) VALUES (?)', name)
  }

  removeRemovable(id: number): void {
    this.run('DELETE FROM removables WHERE id = ?', id)
  }

  deliveryFee(): number {
    return Number(this.setting('delivery_cents'))
  }

  setDeliveryFee(cents: unknown): void {
    const fee = this.checkPrice(cents)
    this.tx(() => {
      this.setSetting('delivery_cents', String(fee))
      this.run('UPDATE days SET delivery_cents = ? WHERE date = ? AND closed_at IS NULL', fee, this.today())
    })
  }

  // ---- devices: which browser is whom, and who is admin

  device(tokenHash: string): { person: Person | null; isAdmin: boolean } {
    const row = this.get<{ person_id: number | null; admin_until: number }>(
      'SELECT person_id, admin_until FROM devices WHERE token_hash = ?', tokenHash,
    )
    return { person: this.person(row?.person_id), isAdmin: (row?.admin_until ?? 0) > this.now().getTime() }
  }

  setDevicePerson(tokenHash: string, personId: number): void {
    this.run(
      `INSERT INTO devices (token_hash, person_id) VALUES (?, ?)
       ON CONFLICT(token_hash) DO UPDATE SET person_id = excluded.person_id`,
      tokenHash, personId,
    )
  }

  setDeviceAdmin(tokenHash: string, forMs: number): void {
    this.run(
      `INSERT INTO devices (token_hash, admin_until) VALUES (?, ?)
       ON CONFLICT(token_hash) DO UPDATE SET admin_until = excluded.admin_until`,
      tokenHash, forMs > 0 ? this.now().getTime() + forMs : 0,
    )
  }

  clearAdmins(): void {
    this.run('UPDATE devices SET admin_until = 0')
  }
}
