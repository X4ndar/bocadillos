import { useEffect, useRef, useState } from 'react'
import { formatDh } from '../shared/money.ts'
import type { AppState, Category, MenuItem, OrderLine, PersonOrder } from '../shared/types.ts'
import type { Send } from './api.ts'
import { DayOrder } from './DayOrder.tsx'
import { ItemDialog, Stepper, type Editing } from './dialogs.tsx'
import { SectionNav, sectionId } from './SectionNav.tsx'
import { useAction, useNotify } from './ui.tsx'
import { CATEGORY_TITLES, choicesOf, clockTime, jumpTo, longDate, optionsOf, plural, shortName } from './util.ts'

/** The order of a meal, for the shortcuts. */
const MEAL: Category[] = ['bocadillos', 'salades', 'burgers', 'plats', 'boissons']

function BoardSection(props: { category: Category; menu: MenuItem[]; mine: Map<number, number>; onPick: (item: MenuItem) => void }) {
  const items = props.menu.filter((m) => m.category === props.category && !m.hidden)
  if (items.length === 0) return null
  return (
    <section id={sectionId(props.category)} tabIndex={-1} className={`board-section ${props.category}`}>
      <h2>{CATEGORY_TITLES[props.category]}</h2>
      <ul>
        {items.map((item) => {
          const count = props.mine.get(item.id)
          return (
            <li key={item.id}>
              <button type="button" className="dish" onClick={() => props.onPick(item)}>
                <span className="dish-name">
                  {/* Read aloud in full: "Poulet" is both a bocadillo and a plat. */}
                  <span className="sr-only">{item.name.slice(0, -shortName(item.name).length)}</span>
                  {shortName(item.name)}
                  {count && <span className="dish-count">{count}<span className="sr-only"> dans votre commande</span></span>}
                </span>
                <span className="dish-price">{formatDh(item.priceCents)}</span>
                <span className="dish-add" aria-hidden="true">+</span>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function Ticket(props: { state: AppState; send: Send; mine: PersonOrder | undefined; onEdit: (line: OrderLine) => void; onName: () => void }) {
  const { state, send, mine } = props
  const { busy, run } = useAction()
  const { day, me, today } = state

  // On laptops the list scrolls inside the ticket: keep a newly added item in view.
  const list = useRef<HTMLUListElement>(null)
  const count = mine?.lines.length ?? 0
  const before = useRef(count)
  useEffect(() => {
    if (count > before.current) list.current?.scrollTo({ top: list.current.scrollHeight })
    before.current = count
  }, [count])

  const setQty = (line: OrderLine, qty: number) =>
    run(() => send('PATCH', `/api/lines/${line.id}`, { date: today, qty, ...choicesOf(line) }))
  const remove = (line: OrderLine) =>
    run(() => send('DELETE', `/api/lines/${line.id}`, { date: today }), `${line.name} supprimé.`, {
      label: 'Remettre',
      run: () => {
        const { menuItemId, qty } = line
        void run(() => send('POST', '/api/lines', { date: today, menuItemId, qty, ...choicesOf(line) }))
      },
    })

  return (
    <section id="ma-commande" className="sheet ticket" aria-labelledby="ticket-title" tabIndex={-1}>
      <h2 id="ticket-title">Ma commande</h2>
      {!me && (
        <div className="empty">
          <p>Indiquez votre nom pour commencer.</p>
          <button type="button" className="button" onClick={props.onName}>Choisir mon nom</button>
        </div>
      )}
      {me && !mine && <p className="empty">Rien pour l’instant. Choisissez un article sur la carte.</p>}
      {mine && (
        <>
          <ul ref={list} className="ticket-lines">
            {mine.lines.map((line) => (
              <li key={line.id}>
                <div className="ticket-line">
                  <span>{line.name}{optionsOf(line).map((text) => <small key={text}>{text}</small>)}</span>
                  <span className="amount">{formatDh(line.unitCents * line.qty)}</span>
                </div>
                <div className="ticket-tools">
                  <Stepper qty={line.qty} name={line.name} disabled={busy} onChange={(qty) => setQty(line, qty)} />
                  <button type="button" className="text-button" aria-label={`Modifier ${line.name}`} onClick={() => props.onEdit(line)}>Modifier</button>
                  <button type="button" className="text-button" aria-label={`Supprimer ${line.name}`} disabled={busy} onClick={() => remove(line)}>Supprimer</button>
                </div>
              </li>
            ))}
          </ul>
          <dl className="sums">
            <div><dt>Articles</dt><dd>{formatDh(mine.itemsCents)}</dd></div>
            <div>
              <dt>Livraison ({formatDh(day.deliveryCents)} ÷ {day.people.length} pers.)</dt>
              <dd>{formatDh(mine.deliveryCents)}</dd>
            </div>
          </dl>
          <div className="due">
            <span>À payer <em>estimé</em></span>
            <strong>{formatDh(mine.totalCents)}</strong>
          </div>
          <p className="hint">Le montant est définitif à la clôture.</p>
        </>
      )}
    </section>
  )
}

function Everyone({ state }: { state: AppState }) {
  const { day, me } = state
  if (day.people.length === 0) return null
  return (
    <section className="sheet everyone" aria-labelledby="everyone-title">
      <h2 id="everyone-title">Tout le monde</h2>
      <dl className="sums">
        <div className="grand"><dt>Total avec livraison</dt><dd>{formatDh(day.totalCents)}</dd></div>
      </dl>
      <ul>
        {day.people.map((p) => (
          <li key={p.id} data-me={p.id === me?.id || undefined}>
            <details>
              <summary>
                <span>{p.name}</span>
                <small>{plural(p.lines.reduce((n, l) => n + l.qty, 0), 'article')}</small>
                <span className="amount">{formatDh(p.totalCents)}</span>
              </summary>
              <ul>
                {p.lines.map((l) => (
                  <li key={l.id}>{[`${l.qty} × ${l.name}`, ...optionsOf(l)].join(', ')}</li>
                ))}
              </ul>
            </details>
          </li>
        ))}
      </ul>
    </section>
  )
}

function ClosedOrder({ state }: { state: AppState }) {
  const { day, me } = state
  const mine = day.people.find((p) => p.id === me?.id)
  return (
    <>
      <section className="board final">
        <div>
          <h2>Commande clôturée{day.closedAt && ` à ${clockTime(day.closedAt)}`}</h2>
          <p>Plus personne ne peut commander ni modifier. Les montants sont définitifs.</p>
        </div>
        {mine ? (
          <div className="final-due">
            <span>{mine.name}, vous payez</span>
            <strong>{formatDh(mine.totalCents)}</strong>
            <span>{formatDh(mine.itemsCents)} d’articles et {formatDh(mine.deliveryCents)} de livraison</span>
          </div>
        ) : (
          <p className="final-due">{me ? `${me.name}, vous n’avez rien commandé.` : 'Choisissez votre nom en haut de la page pour voir votre montant.'}</p>
        )}
      </section>
      <DayOrder day={day} meId={me?.id} />
    </>
  )
}

export function OrderPage(props: { state: AppState; send: Send; askName: (then?: () => void) => void }) {
  const { state, send, askName } = props
  const { day, me } = state
  const [editing, setEditing] = useState<Editing | null>(null)
  const notify = useNotify()

  const previous = useRef(day)
  useEffect(() => {
    if (previous.current.date === day.date && previous.current.status !== day.status) {
      setEditing(null)
      notify(day.status === 'closed' ? "La commande vient d’être clôturée." : 'La commande est rouverte.')
    }
    previous.current = day
  }, [day, notify])

  const mine = day.people.find((p) => p.id === me?.id)
  const counts = new Map<number, number>()
  for (const line of mine?.lines ?? []) counts.set(line.menuItemId, (counts.get(line.menuItemId) ?? 0) + line.qty)

  const pick = (item: MenuItem) => (me ? setEditing({ item }) : askName(() => setEditing({ item })))
  const edit = (line: OrderLine) =>
    setEditing({
      line,
      item: { id: line.menuItemId, category: line.category, name: line.name, priceCents: line.baseCents, hidden: false },
    })

  return (
    <>
      <div className="page-head">
        <h1>{longDate(day.date)}</h1>
        <p className="status" data-status={day.status}><span><span className="long">Commande </span>{day.status === 'open' ? 'ouverte' : 'clôturée'}</span></p>
      </div>
      {day.status !== 'open' ? <ClosedOrder state={state} /> : (
        <div className="order-layout">
          <div className="menu">
            <SectionNav categories={MEAL.filter((c) => state.menu.some((m) => m.category === c && !m.hidden))} />
            <div className="boards">
              <div className="board">
                <BoardSection category="bocadillos" menu={state.menu} mine={counts} onPick={pick} />
                <div className="board-row">
                  <BoardSection category="salades" menu={state.menu} mine={counts} onPick={pick} />
                  <BoardSection category="boissons" menu={state.menu} mine={counts} onPick={pick} />
                </div>
              </div>
              <div className="board light">
                <BoardSection category="burgers" menu={state.menu} mine={counts} onPick={pick} />
                <BoardSection category="plats" menu={state.menu} mine={counts} onPick={pick} />
              </div>
            </div>
            {/* Inside the menu, so it leaves the screen when the order itself comes into view. */}
            {mine && (
              <div className="phone-bar">
                <span>À payer (estimé) <strong>{formatDh(mine.totalCents)}</strong></span>
                <a className="button" href="#ma-commande" onClick={jumpTo('ma-commande')}>
                  Ma commande ({mine.lines.reduce((n, l) => n + l.qty, 0)})
                </a>
              </div>
            )}
          </div>
          <Ticket key={me?.id ?? 'nobody'} state={state} send={send} mine={mine} onEdit={edit} onName={() => askName()} />
          <Everyone state={state} />
        </div>
      )}
      {editing && day.status === 'open' && (
        <ItemDialog
          key={`${editing.item.id}-${editing.line?.id ?? 'new'}`}
          state={state}
          send={send}
          editing={editing}
          onClose={() => setEditing(null)}
          onSaved={(text) => {
            setEditing(null)
            notify(text)
          }}
        />
      )}
    </>
  )
}
