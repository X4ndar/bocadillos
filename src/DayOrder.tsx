import { useRef, useState } from 'react'
import { kitchenText } from '../shared/kitchen.ts'
import { formatDh } from '../shared/money.ts'
import type { DayView, OrderLine, PersonOrder } from '../shared/types.ts'
import { Confirm, useNotify } from './ui.tsx'
import { copyText, optionsOf, plural } from './util.ts'

function Options({ line }: { line: Pick<OrderLine, 'removed' | 'extras' | 'note'> }) {
  return optionsOf(line).map((text) => <small key={text}>{text}</small>)
}

function CopyButton({ day }: { day: DayView }) {
  const notify = useNotify()
  const [manual, setManual] = useState(false)
  const area = useRef<HTMLTextAreaElement>(null)
  const text = kitchenText(day)

  const copy = async () => {
    if (await copyText(text)) return notify('Commande copiée. Collez-la dans votre message au restaurant.')
    setManual(true)
    setTimeout(() => area.current?.select())
  }
  return (
    <>
      <button type="button" className="button" onClick={copy}>Copier la commande</button>
      {manual && (
        <label className="field manual-copy">
          <span>La copie automatique est bloquée. Sélectionnez ce texte et copiez-le.</span>
          <textarea ref={area} readOnly rows={text.split('\n').length} value={text} />
        </label>
      )}
    </>
  )
}

/** The complete order: what the restaurant prepares, and who pays what. */
export function DayOrder(props: { day: DayView; meId?: number | undefined; onDelete?: (person: PersonOrder, line: OrderLine) => void }) {
  const { day, meId, onDelete } = props
  if (day.people.length === 0) return <p className="empty">Personne n’a encore commandé.</p>
  const open = day.status === 'open'

  return (
    <div className="day-order">
      <section className="sheet" aria-labelledby="kitchen-title">
        <div className="sheet-head">
          <h2 id="kitchen-title">Pour le restaurant</h2>
          {!open && <CopyButton day={day} />}
        </div>
        <ul className="kitchen">
          {day.kitchen.map((line) => (
            <li key={JSON.stringify([line.menuItemId, line.unitCents, line.removed, line.extras, line.note])}>
              <strong className="count">{line.qty} ×</strong>
              <span>{line.name}<Options line={line} /></span>
              <span className="amount">{formatDh(line.unitCents * line.qty)}</span>
            </li>
          ))}
        </ul>
        <dl className="sums">
          <div><dt>{plural(day.itemCount, 'article')}</dt><dd>{formatDh(day.itemsCents)}</dd></div>
          <div><dt>Livraison</dt><dd>{formatDh(day.deliveryCents)}</dd></div>
          <div className="grand"><dt>Total</dt><dd>{formatDh(day.totalCents)}</dd></div>
        </dl>
        {open && <p className="hint">Le texte à envoyer au restaurant sera disponible une fois la commande clôturée.</p>}
      </section>

      <section className="sheet" aria-labelledby="people-title">
        <h2 id="people-title">Qui paie quoi{open && ' (estimation)'}</h2>
        <ul className="payers">
          {day.people.map((person) => (
            <li key={person.id} data-me={person.id === meId || undefined}>
              <div className="payer">
                <h3>{person.name}</h3>
                <strong className="amount">{formatDh(person.totalCents)}</strong>
              </div>
              <ul>
                {person.lines.map((line) => (
                  <li key={line.id}>
                    <span>{line.qty} × {line.name}<Options line={line} /></span>
                    <span className="amount">{formatDh(line.unitCents * line.qty)}</span>
                    {onDelete && (
                      <Confirm
                        trigger={<button type="button" className="text-button" aria-label={`Supprimer ${line.name} de ${person.name}`}>Supprimer</button>}
                        title={`Supprimer ${line.name} ?`}
                        text={`Cet article sera retiré de la commande de ${person.name}.`}
                        action="Supprimer"
                        onConfirm={() => onDelete(person, line)}
                      />
                    )}
                  </li>
                ))}
                <li><span>Part de livraison</span><span className="amount">{formatDh(person.deliveryCents)}</span></li>
              </ul>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
