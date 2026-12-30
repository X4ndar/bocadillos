/** 'supplements' are paid extras on another item, never ordered alone. */
export type Category = 'bocadillos' | 'salades' | 'burgers' | 'plats' | 'boissons' | 'supplements'

/** In the order of the restaurant's own boards. */
export const CATEGORIES: Category[] = ['bocadillos', 'salades', 'burgers', 'plats', 'boissons', 'supplements']

/** Drinks and desserts come as they are: nothing to remove or add. */
export const hasOptions = (category: Category) => category !== 'boissons' && category !== 'supplements'

export interface MenuItem {
  id: number
  category: Category
  name: string
  priceCents: number
  hidden: boolean
}

export interface Removable {
  id: number
  name: string
}

export interface Extra {
  id: number
  name: string
  priceCents: number
}

export interface Person {
  id: number
  name: string
}

export interface OrderLine {
  id: number
  personId: number
  menuItemId: number
  category: Category
  name: string
  /** Price of the item alone. */
  baseCents: number
  /** Price of one, supplements included. */
  unitCents: number
  qty: number
  removed: string[]
  extras: Extra[]
  note: string
}

export interface PersonOrder extends Person {
  lines: OrderLine[]
  itemsCents: number
  deliveryCents: number
  totalCents: number
}

export type KitchenLine = Pick<
  OrderLine,
  'menuItemId' | 'category' | 'name' | 'unitCents' | 'qty' | 'removed' | 'extras' | 'note'
>

export interface DayView {
  date: string
  /** 'missed' is a past day nobody closed: read-only, like a closed one. */
  status: 'open' | 'closed' | 'missed'
  closedAt: string | null
  people: PersonOrder[]
  kitchen: KitchenLine[]
  itemCount: number
  itemsCents: number
  deliveryCents: number
  totalCents: number
}

export interface DaySummary {
  date: string
  status: DayView['status']
  peopleCount: number
  itemCount: number
  totalCents: number
}

export interface AppState {
  today: string
  me: Person | null
  isAdmin: boolean
  /** True when this browser runs on the computer that hosts the app. */
  isHost: boolean
  pinSet: boolean
  day: DayView
  menu: MenuItem[]
  removables: Removable[]
  people: Person[]
  /** Fee for the next open order; day.deliveryCents is the fee of that day. */
  deliveryFeeCents: number
}

export interface LineInput {
  date: string
  menuItemId: number
  qty: number
  removed: string[]
  /** Ids of the chosen supplements. */
  extras: number[]
  note: string
}

export interface ApiError {
  code: string
  message: string
  person?: Person
}
