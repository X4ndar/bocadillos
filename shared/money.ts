/** Splits a fee between people so that the shares add up to it exactly. */
export function splitDelivery(cents: number, people: number): number[] {
  if (people <= 0) return []
  const base = Math.floor(cents / people)
  const extra = cents - base * people
  return Array.from({ length: people }, (_, i) => base + (i < extra ? 1 : 0))
}

/** 1900 -> "19 DH", 667 -> "6,67 DH" */
export function formatDh(cents: number): string {
  const whole = Math.trunc(cents / 100)
  const rest = cents % 100
  return rest === 0 ? `${whole} DH` : `${whole},${String(rest).padStart(2, '0')} DH`
}

/** Highest price the app accepts, to catch typing slips. */
export const MAX_PRICE_CENTS = 100_000

/** "19,50", "19.5" or "20 DH" to centimes; null when it is not a price. */
export function parseDh(text: string): number | null {
  const match = /^(\d{1,6})(?:[.,](\d{1,2}))?\s*(?:dhs?)?$/i.exec(text.trim())
  if (!match) return null
  const cents = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'))
  return cents <= MAX_PRICE_CENTS ? cents : null
}
