import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formatDh, parseDh, splitDelivery } from '../shared/money.ts'
import { groupLines, kitchenText } from '../shared/kitchen.ts'
import type { OrderLine } from '../shared/types.ts'

test('delivery is split evenly when it divides', () => {
  assert.deepEqual(splitDelivery(2000, 1), [2000])
  assert.deepEqual(splitDelivery(2000, 2), [1000, 1000])
})

test('the first people carry the extra centime', () => {
  assert.deepEqual(splitDelivery(2000, 3), [667, 667, 666])
})

test('nobody ordering means nobody pays', () => {
  assert.deepEqual(splitDelivery(2000, 0), [])
})

test('shares always add up to the exact fee', () => {
  for (let people = 1; people <= 60; people++) {
    const sum = splitDelivery(2000, people).reduce((a, b) => a + b, 0)
    assert.equal(sum, 2000, `${people} people`)
  }
})

test('amounts read as dirhams', () => {
  assert.equal(formatDh(1900), '19 DH')
  assert.equal(formatDh(667), '6,67 DH')
  assert.equal(formatDh(1950), '19,50 DH')
  assert.equal(formatDh(0), '0 DH')
})

test('typed prices accept a comma or a point', () => {
  assert.equal(parseDh('19,50'), 1950)
  assert.equal(parseDh('19.5'), 1950)
  assert.equal(parseDh(' 20 DH '), 2000)
  assert.equal(parseDh('0'), 0)
})

test('typed prices that make no sense are refused', () => {
  for (const text of ['abc', '-3', '', '1,234', '12 13', '100000']) {
    assert.equal(parseDh(text), null, text)
  }
})

const line = (over: Partial<OrderLine>): OrderLine => ({
  id: 1, personId: 1, menuItemId: 5, category: 'bocadillos', name: 'Bocadillo Thon',
  baseCents: 1900, unitCents: 1900, qty: 1, removed: [], extras: [], note: '', ...over,
})

test('identical lines from different people are counted together', () => {
  const grouped = groupLines([
    line({ id: 1, personId: 1, removed: ['oignon', 'harissa'] }),
    line({ id: 2, personId: 2, removed: ['harissa', 'oignon'] }),
  ])
  assert.equal(grouped.length, 1)
  assert.equal(grouped[0]!.qty, 2)
})

test('different removals, supplements or notes stay apart', () => {
  const grouped = groupLines([
    line({ id: 1 }),
    line({ id: 2, removed: ['oignon'] }),
    line({ id: 3, note: 'bien cuit' }),
    line({ id: 4, unitCents: 2100, extras: [{ id: 40, name: 'Fromage', priceCents: 200 }] }),
  ])
  assert.deepEqual(grouped.map((g) => g.qty), [1, 1, 1, 1])
})

test('the text for the restaurant is complete', () => {
  const kitchen = groupLines([
    line({ id: 1, qty: 2, unitCents: 2100, removed: ['oignon', 'harissa'], extras: [{ id: 40, name: 'Fromage', priceCents: 200 }] }),
    line({ id: 2, menuItemId: 20, category: 'boissons', name: 'Soda', unitCents: 600, note: 'bien frais' }),
  ])
  assert.equal(
    kitchenText({ kitchen, itemsCents: 4800, deliveryCents: 2000, totalCents: 6800 }),
    [
      'Bonjour, une commande à livrer :',
      '',
      '2 x Bocadillo Thon, sans oignon, sans harissa, supplément fromage',
      '1 x Soda (bien frais)',
      '',
      'Articles : 48 DH',
      'Livraison : 20 DH',
      'Total : 68 DH',
    ].join('\n'),
  )
})
