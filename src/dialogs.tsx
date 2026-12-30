import { useState, type FormEvent } from 'react'
import { formatDh } from '../shared/money.ts'
import { hasOptions, type AppState, type Extra, type MenuItem, type OrderLine, type Person } from '../shared/types.ts'
import { RequestError, type Send } from './api.ts'
import { Modal } from './ui.tsx'

/** Asks who is ordering. A name already in use is confirmed, never merged silently. */
export function NameDialog(props: {
  state: AppState
  send: Send
  open: boolean
  /** Opened by itself on this computer's first visit. */
  welcome: boolean
  onClose: () => void
  onChosen: () => void
}) {
  const { state, send } = props
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [existing, setExisting] = useState<Person | null>(null)
  const [busy, setBusy] = useState(false)

  const choose = async (body: { name: string } | { personId: number }) => {
    setBusy(true)
    setError('')
    try {
      await send('POST', '/api/me', body)
      setName('')
      setExisting(null)
      props.onChosen()
    } catch (e) {
      if (e instanceof RequestError && e.code === 'name_taken' && e.person) setExisting(e.person)
      else setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const close = () => {
    setExisting(null)
    setError('')
    props.onClose()
  }

  const others = state.people.filter((p) => p.id !== state.me?.id)

  if (existing) {
    return (
      <Modal
        open={props.open}
        onClose={close}
        title={`${existing.name}, c’est vous ?`}
        description={`Ce nom est déjà utilisé. Si vous êtes une autre personne, ajoutez une initiale, par exemple « ${existing.name} B. ». Sinon vos deux commandes seraient mélangées.`}
      >
        <div className="modal-actions">
          <button type="button" className="button quiet" onClick={() => setExisting(null)}>Non, changer le nom</button>
          <button type="button" className="button" disabled={busy} onClick={() => choose({ personId: existing.id })}>
            Oui, c’est moi
          </button>
        </div>
      </Modal>
    )
  }

  return (
    <Modal
      open={props.open}
      onClose={close}
      title={props.welcome ? 'Bienvenue ! Qui utilise cet appareil ?' : 'Qui commande ?'}
      description="Votre nom apparaît sur la commande. Cet appareil s’en souviendra."
    >
      <form
        onSubmit={(event: FormEvent) => {
          event.preventDefault()
          if (!busy) void choose({ name })
        }}
      >
        <label className="field">
          <span>Votre nom</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={40}
            autoComplete="name"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'name-error' : undefined}
          />
        </label>
        {error && <p id="name-error" className="field-error" role="alert">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="button quiet" onClick={close}>{props.welcome ? 'Plus tard' : 'Annuler'}</button>
          <button type="submit" className="button" disabled={busy}>Continuer</button>
        </div>
      </form>
      {others.length > 0 && (
        <div className="known-people">
          <h3>Vous avez déjà commandé ?</h3>
          <ul>
            {others.map((p) => (
              <li key={p.id}>
                <button type="button" className="button quiet" disabled={busy} onClick={() => choose({ personId: p.id })}>
                  {p.name}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Modal>
  )
}

export type Editing = { item: MenuItem; line?: OrderLine }

const isSame = (a: string, b: string) => a.localeCompare(b, 'fr', { sensitivity: 'base' }) === 0

/** Options for one item: what to leave out, paid supplements, a note, how many. */
export function ItemDialog(props: { state: AppState; send: Send; editing: Editing; onClose: () => void; onSaved: (text: string) => void }) {
  const { state, send, editing: { item, line } } = props
  const [removed, setRemoved] = useState<string[]>(line?.removed ?? [])
  const [extras, setExtras] = useState<number[]>(line?.extras.map((e) => e.id) ?? [])
  const [note, setNote] = useState(line?.note ?? '')
  const [qty, setQty] = useState(line?.qty ?? 1)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const names = state.removables.map((r) => r.name)
  const options = hasOptions(item.category)
  const choices = options ? [...names, ...(line?.removed ?? []).filter((n) => !names.includes(n))] : []
  const offered: Extra[] = options ? state.menu.filter((m) => m.category === 'supplements' && !m.hidden) : []
  const supplements = [...offered, ...(line?.extras ?? []).filter((e) => !offered.some((o) => o.id === e.id))]
  const unitCents = supplements.reduce((sum, e) => sum + (extras.includes(e.id) ? e.priceCents : 0), item.priceCents)

  // "Sans fromage" and "supplément fromage" together make no sense: the last choice wins.
  const toggleRemoved = (name: string) => {
    const on = !removed.includes(name)
    setRemoved(choices.filter((n) => (n === name ? on : removed.includes(n))))
    if (on) setExtras(extras.filter((id) => !supplements.some((e) => e.id === id && isSame(e.name, name))))
  }
  const toggleExtra = (extra: Extra) => {
    const on = !extras.includes(extra.id)
    setExtras(on ? [...extras, extra.id] : extras.filter((id) => id !== extra.id))
    if (on) setRemoved(removed.filter((n) => !isSame(n, extra.name)))
  }

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    const chosen = { date: state.today, qty, removed, extras, note }
    try {
      if (line) await send('PATCH', `/api/lines/${line.id}`, chosen)
      else await send('POST', '/api/lines', { ...chosen, menuItemId: item.id })
      props.onSaved(line ? `${item.name} modifié.` : `${item.name} ajouté à votre commande.`)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Modal open sheet onClose={props.onClose} title={item.name}>
      <form onSubmit={save}>
        {choices.length > 0 && (
          <fieldset className="removals">
            <legend>À retirer</legend>
            <div>
              {choices.map((name) => (
                <label key={name} className="removal">
                  <input type="checkbox" checked={removed.includes(name)} onChange={() => toggleRemoved(name)} />
                  <span>{name}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {supplements.length > 0 && (
          <fieldset className="removals">
            <legend>Suppléments</legend>
            <div>
              {supplements.map((extra) => (
                <label key={extra.id} className="removal extra">
                  <input type="checkbox" checked={extras.includes(extra.id)} onChange={() => toggleExtra(extra)} />
                  <span>{extra.name} <small>+{formatDh(extra.priceCents)}</small></span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <label className="field">
          <span>Note pour le restaurant (facultatif)</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} autoComplete="off" />
        </label>
        {error && <p className="field-error" role="alert">{error}</p>}
        <div className="modal-foot">
          <Stepper qty={qty} name={item.name} onChange={setQty} />
          <div className="modal-actions">
            <button type="button" className="button quiet" onClick={props.onClose}>Annuler</button>
            <button type="submit" className="button" disabled={busy}>
              {line ? 'Enregistrer' : 'Ajouter'} {formatDh(unitCents * qty)}
            </button>
          </div>
        </div>
      </form>
      {/* Last, so that opening the dialog lands on the first choice. */}
      <button type="button" className="modal-close" aria-label="Fermer sans enregistrer" onClick={props.onClose}>×</button>
    </Modal>
  )
}

export function Stepper(props: { qty: number; name: string; disabled?: boolean; onChange: (qty: number) => void }) {
  const { qty, name, disabled } = props
  return (
    <div className="stepper" role="group" aria-label={`Quantité, ${name}`}>
      <button type="button" aria-label="Un de moins" disabled={disabled || qty <= 1} onClick={() => props.onChange(qty - 1)}>−</button>
      <output aria-live="polite">{qty}</output>
      <button type="button" aria-label="Un de plus" disabled={disabled || qty >= 20} onClick={() => props.onChange(qty + 1)}>+</button>
    </div>
  )
}
