import { changesOf } from '../shared/kitchen.ts'
import type { Category, OrderLine } from '../shared/types.ts'

export const CATEGORY_TITLES: Record<Category, string> = {
  bocadillos: 'Bocadillos',
  salades: 'Salades',
  burgers: 'Burgers (+ frites)',
  plats: 'Plats',
  boissons: 'Boissons et desserts',
  supplements: 'Suppléments',
}

/** Under a "Bocadillos" heading, "Bocadillo Thon" reads better as "Thon". */
export const shortName = (name: string) => name.replace(/^(Bocadillo|Salade|Plat)\s+/i, '')

export const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count > 1 ? many : one}`

const toDate = (date: string) => {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number]
  return new Date(year, month - 1, day)
}

/** "2026-12-30" -> "Mercredi 30 décembre" */
export function longDate(date: string, withYear = false): string {
  const text = toDate(date).toLocaleDateString('fr-FR', {
    weekday: 'long', day: 'numeric', month: 'long', ...(withYear ? { year: 'numeric' } : {}),
  })
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export const clockTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })

export const optionsOf = (line: Pick<OrderLine, 'removed' | 'extras' | 'note'>) =>
  [changesOf(line).join(', '), line.note].filter(Boolean)

/** What the server needs to keep a line's options as they are. */
export const choicesOf = (line: OrderLine) => ({
  removed: line.removed, extras: line.extras.map((e) => e.id), note: line.note,
})

/** Moves to a part of the page without filling the Back button with every jump. */
export const jumpTo = (id: string) => (event: { preventDefault: () => void }) => {
  const target = document.getElementById(id)
  if (!target) return
  event.preventDefault()
  target.scrollIntoView()
  target.focus({ preventScroll: true })
}

/** Works on plain http:// addresses too, where the modern clipboard is switched off. */
export async function copyText(text: string): Promise<boolean> {
  if (window.isSecureContext && navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // Fall back to the older way below.
    }
  }
  const area = document.createElement('textarea')
  area.value = text
  area.readOnly = true
  area.style.cssText = 'position:fixed;top:0;opacity:0'
  document.body.append(area)
  const focused = document.activeElement
  area.select()
  area.setSelectionRange(0, text.length)
  const done = document.execCommand('copy')
  area.remove()
  if (focused instanceof HTMLElement) focused.focus()
  return done
}
