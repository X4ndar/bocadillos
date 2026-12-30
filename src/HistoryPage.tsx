import { formatDh } from '../shared/money.ts'
import type { AppState, DaySummary, DayView } from '../shared/types.ts'
import { useLoad } from './api.ts'
import { DayOrder } from './DayOrder.tsx'
import { Link } from './router.tsx'
import { clockTime, longDate, plural } from './util.ts'

const STATUS: Record<DayView['status'], string> = {
  open: 'En cours',
  closed: 'Clôturée',
  missed: 'Jamais clôturée',
}

export function HistoryPage() {
  const { data, error } = useLoad<DaySummary[]>('/api/days')
  return (
    <>
      <div className="page-head"><h1>Historique</h1></div>
      {error && <p className="empty" role="alert">{error}</p>}
      {data?.length === 0 && <p className="empty">Aucune commande pour l’instant. Chaque jour de commande apparaîtra ici.</p>}
      {data && data.length > 0 && (
        <ul className="sheet history">
          {data.map((day) => (
            <li key={day.date}>
              <Link href={`/historique/${day.date}`}>
                <strong>{longDate(day.date, true)}</strong>
                <span>{plural(day.peopleCount, 'personne')}, {plural(day.itemCount, 'article')}</span>
                <span className="status" data-status={day.status}>{STATUS[day.status]}</span>
                <span className="amount">{formatDh(day.totalCents)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

export function HistoryDayPage({ date }: { date: string }) {
  const { data, error } = useLoad<AppState>(`/api/state?date=${encodeURIComponent(date)}`)
  return (
    <>
      <Link className="back" href="/historique">Toutes les dates</Link>
      {error && <p className="empty" role="alert">{error}</p>}
      {data && (
        <>
          <div className="page-head">
            <h1>{longDate(data.day.date, true)}</h1>
            <p className="status" data-status={data.day.status}>
              {STATUS[data.day.status]}{data.day.closedAt && ` à ${clockTime(data.day.closedAt)}`}
            </p>
          </div>
          <DayOrder day={data.day} meId={data.me?.id} />
        </>
      )}
    </>
  )
}
