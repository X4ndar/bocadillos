import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { Category } from '../shared/types.ts'

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS people (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL UNIQUE
) STRICT;
CREATE TABLE IF NOT EXISTS devices (
  token_hash TEXT PRIMARY KEY,
  person_id INTEGER REFERENCES people(id),
  admin_until INTEGER NOT NULL DEFAULT 0
) STRICT;
CREATE TABLE IF NOT EXISTS menu_items (
  id INTEGER PRIMARY KEY,
  category TEXT NOT NULL,
  name TEXT NOT NULL,
  price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
  hidden INTEGER NOT NULL DEFAULT 0
) STRICT;
CREATE TABLE IF NOT EXISTS removables (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE) STRICT;
CREATE TABLE IF NOT EXISTS days (
  date TEXT PRIMARY KEY,
  closed_at TEXT,
  delivery_cents INTEGER NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS lines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL REFERENCES days(date),
  person_id INTEGER NOT NULL REFERENCES people(id),
  menu_item_id INTEGER NOT NULL REFERENCES menu_items(id),
  category TEXT NOT NULL,
  name TEXT NOT NULL,
  unit_cents INTEGER NOT NULL,
  qty INTEGER NOT NULL CHECK (qty BETWEEN 1 AND 20),
  removed TEXT NOT NULL,
  extras TEXT NOT NULL,
  note TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS lines_by_date ON lines(date);
`

/** The restaurant's menu boards, in their own order. Prices in dirhams. */
const MENU: Record<Category, [string, number][]> = {
  bocadillos: [
    ['Bocadillo Oeuf', 13],
    ['Bocadillo Mortadella', 13],
    ['Bocadillo Kasher', 13],
    ['Bocadillo Tortilla', 15],
    ['Bocadillo Thon', 19],
    ['Bocadillo Chamali', 25],
    ['Bocadillo Special', 26],
    ['Bocadillo Poulet', 25],
    ['Bocadillo Viande Hachée', 29],
    ['Bocadillo Saucisse', 29],
    ['Bocadillo Rate', 30],
    ['Bocadillo Foie', 33],
    ['Bocadillo Mixte', 36],
    ['Bocadillo Cervelle', 33],
    ['Bocadillo Gambas', 38],
    ['Bocadillo Rigamonte', 45],
  ],
  salades: [
    ['Salade Niçoise', 23],
    ['Salade Rosa', 25],
    ['Salade Tanjawi', 30],
  ],
  boissons: [
    ['Soda', 6],
    ['Tiramisu', 20],
    ['Natillas', 10],
    ['Mhiyeb', 25],
  ],
  burgers: [
    ['Burger', 30],
    ['Chicken burger', 30],
    ['Burger Tanjawi', 45],
  ],
  plats: [
    ['Plat Tortilla', 28],
    ['Plat Tortilla Gambas', 55],
    ['Plat Tortilla Viande Hachée', 40],
    ['Plat Tortilla Poulet', 35],
    ['Plat Viande Hachée', 36],
    ['Plat Poulet', 32],
    ['Plat Mixte', 45],
    ['Plat Gambas', 50],
  ],
  supplements: [
    ['Oeuf', 3],
    ['Mortadella', 3],
    ['Fromage', 2],
    ['Tortilla', 5],
    ['Viande Hachée', 14],
    ['Poulet', 12],
    ['Saucisse', 14],
    ['Foie', 20],
    ['Rate', 20],
    ['Gambas', 25],
  ],
}

const REMOVABLES = [
  'oignon', 'tomate', 'salade verte', 'olives', 'harissa',
  'mayonnaise', 'ketchup', 'fromage', 'frites',
]

export const DEFAULT_DELIVERY_CENTS = 2000

export function openDb(path: string): DatabaseSync {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  db.exec('PRAGMA foreign_keys = ON')
  db.exec(SCHEMA)

  const seeded = db.prepare("SELECT 1 FROM settings WHERE key = 'delivery_cents'").get()
  if (!seeded) {
    db.exec('BEGIN')
    const addItem = db.prepare('INSERT INTO menu_items (category, name, price_cents) VALUES (?, ?, ?)')
    for (const [category, items] of Object.entries(MENU)) {
      for (const [name, dh] of items) addItem.run(category, name, dh * 100)
    }
    const addRemovable = db.prepare('INSERT INTO removables (name) VALUES (?)')
    for (const name of REMOVABLES) addRemovable.run(name)
    db.prepare("INSERT INTO settings VALUES ('delivery_cents', ?)").run(String(DEFAULT_DELIVERY_CENTS))
    db.exec('COMMIT')
  }
  return db
}
