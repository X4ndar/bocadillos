import { Tabs } from 'radix-ui'
import { useState, type FormEvent } from 'react'
import { formatDh, parseDh } from '../shared/money.ts'
import { CATEGORIES, type AppState, type Category, type MenuItem } from '../shared/types.ts'
import type { Send } from './api.ts'
import { DayOrder } from './DayOrder.tsx'
import { go } from './router.tsx'
import { SectionNav, sectionId } from './SectionNav.tsx'
import { Confirm, useAction, useNotify } from './ui.tsx'
import { CATEGORY_TITLES, clockTime, longDate, plural } from './util.ts'

const BAD_PRICE = 'Écrivez un prix comme 19 ou 19,50.'
const priceText = (cents: number) => formatDh(cents).replace(' DH', '')

function PinForm(props: { label: string; help: string; action: string; isNew: boolean; onSubmit: (pin: string) => Promise<boolean> }) {
  const [pin, setPin] = useState('')
  return (
    <form
      className="pin-form"
      onSubmit={async (event: FormEvent) => {
        event.preventDefault()
        if (await props.onSubmit(pin)) setPin('')
      }}
    >
      <label className="field">
        <span>{props.label}</span>
        <input
          type="password"
          inputMode="numeric"
          autoComplete={props.isNew ? 'new-password' : 'current-password'}
          maxLength={8}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
        />
        <small>{props.help}</small>
      </label>
      <button type="submit" className="button">{props.action}</button>
    </form>
  )
}

function Login({ state, send }: { state: AppState; send: Send }) {
  const { run } = useAction()
  const [resetting, setResetting] = useState(false)
  const choosePin = (
    <PinForm
      key="new" isNew label="Nouveau code admin" help="4 à 8 chiffres. Donnez-le à ceux qui passent la commande." action="Enregistrer le code"
      onSubmit={(pin) => run(() => send('POST', '/api/admin/pin', { pin }), 'Code admin enregistré.')}
    />
  )
  return (
    <section className="sheet login">
      <h1>Admin</h1>
      <p>L’admin clôture la commande du jour, l’envoie au restaurant et tient la carte à jour.</p>
      {!state.pinSet && !state.isHost && (
        <p className="empty">Aucun code n’est encore défini. Il se choisit sur l’ordinateur qui héberge l’application, à l’adresse http://localhost:{location.port || 80}/admin.</p>
      )}
      {(!state.pinSet || resetting) && state.isHost && choosePin}
      {state.pinSet && !resetting && (
        <>
          <PinForm
            key="login" isNew={false} label="Code admin" help="4 à 8 chiffres." action="Entrer"
            onSubmit={(pin) => run(() => send('POST', '/api/admin/login', { pin }))}
          />
          {state.isHost
            ? <button type="button" className="text-button" onClick={() => setResetting(true)}>Code oublié ? En choisir un nouveau</button>
            : <p className="hint">Code oublié ? Il se change sur l’ordinateur qui héberge l’application.</p>}
        </>
      )}
    </section>
  )
}

function TodayTab({ state, send }: { state: AppState; send: Send }) {
  const { day, today } = state
  const { busy, run } = useAction()
  const count = `${plural(day.people.length, 'personne')}, ${plural(day.itemCount, 'article')}, ${formatDh(day.totalCents)} avec la livraison.`
  return (
    <>
      <div className="day-control">
        <div>
          <h2>{day.status === 'open' ? 'La commande est ouverte' : `Clôturée${day.closedAt ? ` à ${clockTime(day.closedAt)}` : ''}`}</h2>
          <p>{day.people.length > 0 ? count : "Personne n’a encore commandé."}</p>
        </div>
        {day.status === 'open' ? (
          <Confirm
            trigger={<button type="button" className="button" disabled={busy || day.people.length === 0}>Clôturer la commande</button>}
            title="Clôturer la commande ?"
            text={`${count} Plus personne ne pourra commander ni modifier.`}
            action="Clôturer"
            onConfirm={() => void run(() => send('POST', '/api/day/close', { date: today }))}
          />
        ) : (
          <Confirm
            trigger={<button type="button" className="button quiet" disabled={busy}>Rouvrir</button>}
            title="Rouvrir la commande ?"
            text="Tout le monde pourra de nouveau commander et modifier. Les montants redeviendront des estimations, aux prix actuels de la carte."
            action="Rouvrir"
            onConfirm={() => void run(() => send('POST', '/api/day/reopen', { date: today }))}
          />
        )}
      </div>
      {day.people.length > 0 && (
        <DayOrder
          day={day}
          {...(day.status === 'open'
            ? { onDelete: (person, line) => void run(() => send('DELETE', `/api/lines/${line.id}`, { date: today }), `${line.name} supprimé pour ${person.name}.`) }
            : {})}
        />
      )}
    </>
  )
}

function MenuRow({ item, send }: { item: MenuItem; send: Send }) {
  const { busy, run } = useAction()
  const notify = useNotify()
  const [name, setName] = useState(item.name)
  const [price, setPrice] = useState(priceText(item.priceCents))
  const changed = name.trim() !== item.name || parseDh(price) !== item.priceCents

  const save = (event: FormEvent) => {
    event.preventDefault()
    if (!changed) return
    const priceCents = parseDh(price)
    if (priceCents === null) return notify(BAD_PRICE, 'error')
    void run(() => send('PATCH', `/api/menu/${item.id}`, { name, priceCents }), `${name.trim()} enregistré.`)
  }
  return (
    <li data-hidden={item.hidden || undefined}>
      <form className="menu-row" onSubmit={save}>
        <input aria-label={`Nom, ${item.name}`} autoComplete="off" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
        <span className="price-input">
          <input aria-label={`Prix de ${item.name} en DH`} autoComplete="off" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
          <span aria-hidden="true">DH</span>
        </span>
        {changed
          ? <button type="submit" className="button small" disabled={busy}>Enregistrer</button>
          : (
            <button
              type="button" className="button quiet small" disabled={busy}
              aria-label={`${item.hidden ? 'Afficher' : 'Masquer'} ${item.name}`}
              onClick={() => run(() => send('PATCH', `/api/menu/${item.id}`, { hidden: !item.hidden }), `${item.name} ${item.hidden ? 'affiché' : 'masqué'}.`)}
            >
              {item.hidden ? 'Afficher' : 'Masquer'}
            </button>
          )}
      </form>
    </li>
  )
}

function AddItem({ category, send }: { category: Category; send: Send }) {
  const { busy, run } = useAction()
  const notify = useNotify()
  const [name, setName] = useState('')
  const [price, setPrice] = useState('')
  return (
    <form
      className="menu-row add-row"
      onSubmit={async (event: FormEvent) => {
        event.preventDefault()
        const priceCents = parseDh(price)
        if (priceCents === null) return notify(BAD_PRICE, 'error')
        if (await run(() => send('POST', '/api/menu', { category, name, priceCents }), `${name.trim()} ajouté à la carte.`)) {
          setName('')
          setPrice('')
        }
      }}
    >
      <input aria-label={`Nouvel article, ${CATEGORY_TITLES[category]}`} placeholder="Nouvel article…" autoComplete="off" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
      <span className="price-input">
        <input aria-label="Prix du nouvel article en DH" placeholder="19,50" autoComplete="off" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
        <span aria-hidden="true">DH</span>
      </span>
      <button type="submit" className="button small" disabled={busy || !name.trim() || !price.trim()}>Ajouter</button>
    </form>
  )
}

function MenuTab({ state, send }: { state: AppState; send: Send }) {
  const { busy, run } = useAction()
  const notify = useNotify()
  const [fee, setFee] = useState(priceText(state.deliveryFeeCents))
  const [ingredient, setIngredient] = useState('')

  return (
    <div className="menu-admin">
      <p className="hint">Un changement de prix s’applique à la commande ouverte. Les commandes clôturées et passées gardent leurs prix.</p>
      <SectionNav categories={CATEGORIES} />
      <div className="menu-columns">
        {CATEGORIES.map((category) => (
          <section key={category} id={sectionId(category)} tabIndex={-1} className={`sheet ${category}`}>
            <h2>{CATEGORY_TITLES[category]}</h2>
            {category === 'supplements' && <p className="hint">Ajoutés et payés avec un article. Proposés partout sauf avec les boissons et desserts.</p>}
            <ul>
              {state.menu.filter((m) => m.category === category).map((item) => (
                <MenuRow key={`${item.id}-${item.name}-${item.priceCents}`} item={item} send={send} />
              ))}
            </ul>
            <AddItem category={category} send={send} />
          </section>
        ))}
        <section className="sheet">
          <h2>Livraison</h2>
          <form
            className="menu-row fee-row"
            onSubmit={(event: FormEvent) => {
              event.preventDefault()
              const deliveryCents = parseDh(fee)
              if (deliveryCents === null) return notify(BAD_PRICE, 'error')
              void run(() => send('PUT', '/api/delivery', { deliveryCents }), 'Prix de livraison enregistré.')
            }}
          >
            <span className="price-input">
              <input aria-label="Prix de la livraison en DH" autoComplete="off" inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value)} />
              <span aria-hidden="true">DH</span>
            </span>
            <button type="submit" className="button small" disabled={busy || parseDh(fee) === state.deliveryFeeCents}>Enregistrer</button>
          </form>
        </section>
        <section className="sheet">
          <h2>Ingrédients à retirer</h2>
          <p className="hint">Proposés partout sauf avec les boissons et desserts.</p>
          <ul className="ingredients">
            {state.removables.map((r) => (
              <li key={r.id}>
                {r.name}
                <button type="button" aria-label={`Enlever ${r.name} de la liste`} disabled={busy} onClick={() => run(() => send('DELETE', `/api/removables/${r.id}`), `${r.name} enlevé de la liste.`)}>×</button>
              </li>
            ))}
          </ul>
          <form
            className="menu-row ingredient-row"
            onSubmit={async (event: FormEvent) => {
              event.preventDefault()
              if (await run(() => send('POST', '/api/removables', { name: ingredient }), `${ingredient.trim()} ajouté à la liste.`)) setIngredient('')
            }}
          >
            <input aria-label="Nouvel ingrédient" placeholder="Nouvel ingrédient…" autoComplete="off" value={ingredient} maxLength={30} onChange={(e) => setIngredient(e.target.value)} />
            <button type="submit" className="button small" disabled={busy || !ingredient.trim()}>Ajouter</button>
          </form>
        </section>
        {state.isHost && (
          <section className="sheet">
            <h2>Code admin</h2>
            <PinForm
              isNew label="Nouveau code" help="4 à 8 chiffres. Les autres admins devront entrer le nouveau code." action="Changer le code"
              onSubmit={(pin) => run(() => send('POST', '/api/admin/pin', { pin }), 'Code admin changé.')}
            />
          </section>
        )}
      </div>
    </div>
  )
}

export function AdminPage({ state, send, tab }: { state: AppState; send: Send; tab: 'jour' | 'carte' }) {
  const { run } = useAction()
  if (!state.isAdmin) return <Login state={state} send={send} />
  return (
    <Tabs.Root value={tab} onValueChange={(next) => go(next === 'carte' ? '/admin/carte' : '/admin')}>
      <div className="page-head">
        <h1>{longDate(state.today)}</h1>
        <button type="button" className="text-button" onClick={() => run(() => send('POST', '/api/admin/logout'))}>Quitter<span className="long"> le mode admin</span></button>
      </div>
      <Tabs.List className="tabs" aria-label="Admin">
        <Tabs.Trigger value="jour">Commande du jour</Tabs.Trigger>
        <Tabs.Trigger value="carte">Carte et prix</Tabs.Trigger>
      </Tabs.List>
      <Tabs.Content value="jour"><TodayTab state={state} send={send} /></Tabs.Content>
      <Tabs.Content value="carte"><MenuTab state={state} send={send} /></Tabs.Content>
    </Tabs.Root>
  )
}
