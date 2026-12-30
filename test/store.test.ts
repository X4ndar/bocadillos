import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openDb } from '../server/db.ts'
import { Store } from '../server/store.ts'
import { AppError } from '../server/errors.ts'

function setup(start = '2026-12-30T11:00:00') {
  const clock = { now: new Date(start) }
  const store = new Store(openDb(':memory:'), () => clock.now)
  const item = (name: string) => store.menu(true).find((m) => m.name === name)!.id
  const add = (personId: number, name: string, over = {}) =>
    store.addLine(personId, { date: store.today(), menuItemId: item(name), qty: 1, removed: [], extras: [], note: '', ...over })
  return { clock, store, item, add }
}

const refuses = (fn: () => unknown, code: string) =>
  assert.throws(fn, (e: unknown) => e instanceof AppError && e.code === code, `should refuse with ${code}`)

const totals = (store: Store, date = store.today()) =>
  Object.fromEntries(store.dayView(date).people.map((p) => [p.name, p.totalCents]))

test('the menu matches the photos', () => {
  const { store } = setup()
  const listed = (category: string) =>
    store.menu(false).filter((m) => m.category === category).map((m) => `${m.name} ${m.priceCents / 100}`)
  assert.deepEqual(listed('bocadillos'), [
    'Bocadillo Oeuf 13', 'Bocadillo Mortadella 13', 'Bocadillo Kasher 13', 'Bocadillo Tortilla 15',
    'Bocadillo Thon 19', 'Bocadillo Chamali 25', 'Bocadillo Special 26', 'Bocadillo Poulet 25',
    'Bocadillo Viande Hachée 29', 'Bocadillo Saucisse 29', 'Bocadillo Rate 30', 'Bocadillo Foie 33',
    'Bocadillo Mixte 36', 'Bocadillo Cervelle 33', 'Bocadillo Gambas 38', 'Bocadillo Rigamonte 45',
  ])
  assert.deepEqual(listed('salades'), ['Salade Niçoise 23', 'Salade Rosa 25', 'Salade Tanjawi 30'])
  assert.deepEqual(listed('boissons'), ['Soda 6', 'Tiramisu 20', 'Natillas 10', 'Mhiyeb 25'])
  assert.deepEqual(listed('burgers'), ['Burger 30', 'Chicken burger 30', 'Burger Tanjawi 45'])
  assert.deepEqual(listed('plats'), [
    'Plat Tortilla 28', 'Plat Tortilla Gambas 55', 'Plat Tortilla Viande Hachée 40', 'Plat Tortilla Poulet 35',
    'Plat Viande Hachée 36', 'Plat Poulet 32', 'Plat Mixte 45', 'Plat Gambas 50',
  ])
  assert.deepEqual(listed('supplements'), [
    'Oeuf 3', 'Mortadella 3', 'Fromage 2', 'Tortilla 5', 'Viande Hachée 14', 'Poulet 12',
    'Saucisse 14', 'Foie 20', 'Rate 20', 'Gambas 25',
  ])
})

test('supplements are paid on each item and leave the delivery alone', () => {
  const { store, add, item } = setup()
  const sara = store.chooseName('Sara')
  add(sara.id, 'Bocadillo Thon', { qty: 2, extras: [item('Fromage'), item('Oeuf'), item('Oeuf')] })
  const [person] = store.dayView(store.today()).people
  assert.deepEqual(person!.lines[0]!.extras.map((e) => e.name), ['Oeuf', 'Fromage'])
  assert.equal(person!.lines[0]!.unitCents, 1900 + 200 + 300)
  assert.equal(person!.totalCents, 2 * 2400 + 2000)
})

test('the same item with other supplements is a separate line', () => {
  const { store, add, item } = setup()
  const sara = store.chooseName('Sara')
  const both = [item('Fromage'), item('Oeuf')]
  add(sara.id, 'Burger')
  add(sara.id, 'Burger', { extras: both })
  add(sara.id, 'Burger', { extras: [...both].reverse() })
  const [person] = store.dayView(store.today()).people
  assert.deepEqual(person!.lines.map((l) => l.qty), [1, 2])
})

test('supplements cannot be ordered alone, on drinks, or made up', () => {
  const { store, add, item } = setup()
  const sara = store.chooseName('Sara')
  refuses(() => add(sara.id, 'Fromage'), 'item_missing')
  refuses(() => add(sara.id, 'Soda', { extras: [item('Fromage')] }), 'extras_invalid')
  refuses(() => add(sara.id, 'Burger', { extras: [item('Soda')] }), 'extras_invalid')
  refuses(() => add(sara.id, 'Burger', { extras: [999] }), 'extras_invalid')
  refuses(() => add(sara.id, 'Burger', { extras: undefined }), 'extras_invalid')
  store.updateMenuItem(item('Fromage'), { hidden: true })
  refuses(() => add(sara.id, 'Burger', { extras: [item('Fromage')] }), 'extras_invalid')
})

test('a supplement price change reaches the open order only', () => {
  const { store, add, item, clock } = setup('2026-12-29T11:00:00')
  const sara = store.chooseName('Sara')
  add(sara.id, 'Bocadillo Thon', { extras: [item('Fromage')] })
  clock.now = new Date('2026-12-30T11:00:00')
  const line = add(sara.id, 'Bocadillo Thon', { extras: [item('Fromage')] })
  store.updateMenuItem(item('Fromage'), { priceCents: 400, hidden: true })
  assert.deepEqual(totals(store), { Sara: 1900 + 400 + 2000 })
  assert.deepEqual(totals(store, '2026-12-29'), { Sara: 1900 + 200 + 2000 })
  // Hidden since, but this line may keep it.
  store.updateLine({ personId: sara.id, isAdmin: false }, line, {
    date: store.today(), qty: 2, removed: [], extras: [item('Fromage')], note: '',
  })
  assert.deepEqual(totals(store), { Sara: 2 * 2300 + 2000 })
})

test('delivery is shared per person, not per bocadillo', () => {
  const { store, add } = setup()
  const sara = store.chooseName('Sara')
  const ali = store.chooseName('Ali')
  add(sara.id, 'Bocadillo Thon', { qty: 2 })
  add(ali.id, 'Bocadillo Poulet')
  assert.deepEqual(totals(store), { Sara: 4800, Ali: 3500 })
  assert.equal(store.dayView(store.today()).totalCents, 8300)
})

test('one person with several separate items pays delivery once', () => {
  const { store, add } = setup()
  const sara = store.chooseName('Sara')
  add(sara.id, 'Bocadillo Thon')
  add(sara.id, 'Bocadillo Thon', { removed: ['oignon'] })
  add(sara.id, 'Soda')
  const [person] = store.dayView(store.today()).people
  assert.equal(person!.lines.length, 3)
  assert.equal(person!.deliveryCents, 2000)
  assert.equal(person!.totalCents, 1900 + 1900 + 600 + 2000)
})

test('an uneven split still adds up to the order total', () => {
  const { store, add } = setup()
  for (const name of ['A1', 'B1', 'C1']) add(store.chooseName(name).id, 'Bocadillo Oeuf')
  const day = store.dayView(store.today())
  assert.deepEqual(day.people.map((p) => p.deliveryCents), [667, 667, 666])
  assert.equal(day.people.reduce((sum, p) => sum + p.totalCents, 0), day.totalCents)
})

test('removing a last item takes the person out of the split', () => {
  const { store, add } = setup()
  const sara = store.chooseName('Sara')
  const ali = store.chooseName('Ali')
  add(sara.id, 'Bocadillo Thon')
  const line = add(ali.id, 'Bocadillo Poulet')
  store.removeLine({ personId: ali.id, isAdmin: false }, line, store.today())
  assert.deepEqual(totals(store), { Sara: 3900 })
})

test('an identical item raises the quantity instead of adding a line', () => {
  const { store, add } = setup()
  const sara = store.chooseName('Sara')
  add(sara.id, 'Bocadillo Thon', { removed: ['oignon', 'harissa'] })
  add(sara.id, 'Bocadillo Thon', { removed: ['harissa', 'oignon'], qty: 2 })
  const [person] = store.dayView(store.today()).people
  assert.deepEqual(person!.lines.map((l) => l.qty), [3])
})

test('nothing changes once the order is closed', () => {
  const { store, add } = setup()
  const sara = store.chooseName('Sara')
  const me = { personId: sara.id, isAdmin: false }
  const line = add(sara.id, 'Bocadillo Thon')
  store.closeDay(store.today())
  const before = store.dayView(store.today())
  const change = { date: store.today(), qty: 3, removed: [], extras: [], note: '' }
  refuses(() => add(sara.id, 'Bocadillo Thon'), 'day_closed')
  refuses(() => store.updateLine(me, line, change), 'day_closed')
  refuses(() => store.removeLine(me, line, store.today()), 'day_closed')
  refuses(() => store.removeLine({ personId: null, isAdmin: true }, line, store.today()), 'day_closed')
  refuses(() => store.closeDay(store.today()), 'day_closed')
  assert.deepEqual(store.dayView(store.today()), before)
  assert.equal(before.status, 'closed')
})

test('an empty order cannot be closed', () => {
  const { store } = setup()
  refuses(() => store.closeDay(store.today()), 'day_empty')
})

test('today can be reopened, a past date cannot', () => {
  const { store, add, clock } = setup()
  const sara = store.chooseName('Sara')
  add(sara.id, 'Bocadillo Thon')
  store.closeDay('2026-12-30')
  store.reopenDay('2026-12-30')
  add(sara.id, 'Soda')
  store.closeDay('2026-12-30')
  clock.now = new Date('2026-12-31T09:00:00')
  refuses(() => store.reopenDay('2026-12-30'), 'day_changed')
})

test('a page left open since yesterday cannot order', () => {
  const { store, add, clock } = setup('2026-12-30T23:59:00')
  const sara = store.chooseName('Sara')
  add(sara.id, 'Bocadillo Thon')
  clock.now = new Date('2026-12-31T00:01:00')
  refuses(() => add(sara.id, 'Soda', { date: '2026-12-30' }), 'day_changed')
  assert.equal(store.dayView('2026-12-30').status, 'missed')
  assert.equal(store.dayView('2026-12-31').people.length, 0)
  assert.deepEqual(store.listDays().map((d) => [d.date, d.status]), [['2026-12-30', 'missed']])
})

test('a price change reaches the open order only', () => {
  const { store, add, clock, item } = setup('2026-12-29T11:00:00')
  const sara = store.chooseName('Sara')
  add(sara.id, 'Bocadillo Thon')
  clock.now = new Date('2026-12-30T11:00:00')
  add(sara.id, 'Bocadillo Thon')
  store.updateMenuItem(item('Bocadillo Thon'), { priceCents: 2100 })
  store.setDeliveryFee(2500)
  assert.deepEqual(totals(store), { Sara: 4600 })
  assert.deepEqual(totals(store, '2026-12-29'), { Sara: 3900 })

  store.closeDay('2026-12-30')
  store.updateMenuItem(item('Bocadillo Thon'), { priceCents: 9900 })
  store.setDeliveryFee(9900)
  assert.deepEqual(totals(store), { Sara: 4600 })

  store.reopenDay('2026-12-30')
  assert.deepEqual(totals(store), { Sara: 9900 + 9900 })
})

test('a name already in use is offered, not merged', () => {
  const { store } = setup()
  const sara = store.chooseName('Sara')
  assert.throws(
    () => store.chooseName('  sARA '),
    (e: unknown) => e instanceof AppError && e.code === 'name_taken' && e.person?.id === sara.id,
  )
  assert.notEqual(store.chooseName('Sara B.').id, sara.id)
  refuses(() => store.chooseName('   '), 'name_invalid')
  refuses(() => store.chooseName('x'.repeat(41)), 'name_invalid')
})

test('people change only their own items; the admin can delete any', () => {
  const { store, add } = setup()
  const sara = store.chooseName('Sara')
  const ali = store.chooseName('Ali')
  const line = add(sara.id, 'Bocadillo Thon')
  const asAli = { personId: ali.id, isAdmin: false }
  refuses(() => store.removeLine(asAli, line, store.today()), 'not_yours')
  refuses(() => store.updateLine(asAli, line, { date: store.today(), qty: 2, removed: [], extras: [], note: '' }), 'not_yours')
  store.removeLine({ personId: ali.id, isAdmin: true }, line, store.today())
  assert.equal(store.dayView(store.today()).people.length, 0)
  refuses(() => store.removeLine(asAli, line, store.today()), 'line_missing')
})

test('bad items are refused', () => {
  const { store, add, item } = setup()
  const sara = store.chooseName('Sara')
  for (const qty of [0, -1, 1.5, 21, NaN]) refuses(() => add(sara.id, 'Soda', { qty }), 'qty_invalid')
  refuses(() => add(sara.id, 'Bocadillo Thon', { removed: ['caviar'] }), 'removed_invalid')
  refuses(() => add(sara.id, 'Soda', { removed: ['oignon'] }), 'removed_invalid')
  refuses(() => add(sara.id, 'Soda', { menuItemId: 999 }), 'item_missing')
  refuses(() => add(sara.id, 'Soda', { note: 'x'.repeat(121) }), 'note_invalid')
  store.updateMenuItem(item('Soda'), { hidden: true })
  refuses(() => add(sara.id, 'Soda'), 'item_missing')
})

test('hiding an item or a removal keeps what was already ordered', () => {
  const { store, add, item } = setup()
  const sara = store.chooseName('Sara')
  const line = add(sara.id, 'Bocadillo Thon', { removed: ['oignon'] })
  store.updateMenuItem(item('Bocadillo Thon'), { hidden: true })
  store.removeRemovable(store.removables().find((r) => r.name === 'oignon')!.id)
  store.updateLine({ personId: sara.id, isAdmin: false }, line, {
    date: store.today(), qty: 2, removed: ['oignon'], extras: [], note: 'bien cuit',
  })
  const [saved] = store.dayView(store.today()).people[0]!.lines
  assert.deepEqual([saved!.qty, saved!.removed, saved!.note], [2, ['oignon'], 'bien cuit'])
})

test('the admin can add menu items and removals', () => {
  const { store } = setup()
  const id = store.addMenuItem({ category: 'boissons', name: 'Eau', priceCents: 500 })
  assert.ok(store.menu(false).some((m) => m.id === id && m.priceCents === 500))
  store.addRemovable('Cornichons')
  assert.ok(store.removables().some((r) => r.name === 'cornichons'))
  refuses(() => store.addRemovable(' OIGNON '), 'name_taken')
  refuses(() => store.addMenuItem({ category: 'boissons', name: 'soda', priceCents: 500 }), 'name_taken')
  refuses(() => store.addMenuItem({ category: 'boissons', name: 'Jus', priceCents: -1 }), 'price_invalid')
})
