import { formatDh } from './money.ts'
import { CATEGORIES, type DayView, type KitchenLine, type OrderLine } from './types.ts'

/** Counts identical items together, whoever ordered them. */
export function groupLines(lines: OrderLine[]): KitchenLine[] {
  const groups = new Map<string, KitchenLine>()
  for (const line of lines) {
    const { menuItemId, category, name, unitCents, qty, removed, extras, note } = line
    const key = JSON.stringify([
      menuItemId, name, unitCents, [...removed].sort(), extras.map((e) => e.id).sort(), note.toLowerCase(),
    ])
    const group = groups.get(key)
    if (group) group.qty += qty
    else groups.set(key, { menuItemId, category, name, unitCents, qty, removed, extras, note })
  }
  return [...groups.values()].sort(
    (a, b) =>
      CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category) ||
      a.menuItemId - b.menuItemId ||
      a.removed.length + a.extras.length - (b.removed.length + b.extras.length),
  )
}

type Options = Pick<OrderLine, 'removed' | 'extras' | 'note'>

/** "sans oignon", "supplément fromage": what differs from the item as sold. */
export const changesOf = ({ removed, extras }: Omit<Options, 'note'>): string[] => [
  ...removed.map((name) => `sans ${name}`),
  ...extras.map((extra) => `supplément ${extra.name.toLocaleLowerCase('fr')}`),
]

/** The complete order, ready to send to the restaurant. */
export function kitchenText(
  day: Pick<DayView, 'kitchen' | 'itemsCents' | 'deliveryCents' | 'totalCents'>,
): string {
  return [
    'Bonjour, une commande à livrer :',
    '',
    ...day.kitchen.map((line) => {
      const text = [`${line.qty} x ${line.name}`, ...changesOf(line)].join(', ')
      return line.note ? `${text} (${line.note})` : text
    }),
    '',
    `Articles : ${formatDh(day.itemsCents)}`,
    `Livraison : ${formatDh(day.deliveryCents)}`,
    `Total : ${formatDh(day.totalCents)}`,
  ].join('\n')
}
