import '@fontsource/lilita-one/latin-400.css'
import '@fontsource-variable/archivo/wght.css'
import './styles.css'
import { StrictMode, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { AdminPage } from './AdminPage.tsx'
import { useAppState } from './api.ts'
import { NameDialog } from './dialogs.tsx'
import { HistoryDayPage, HistoryPage } from './HistoryPage.tsx'
import { OrderPage } from './OrderPage.tsx'
import { Link, usePath } from './router.tsx'
import { NoticeProvider } from './ui.tsx'

const PAGES = [
  { href: '/', label: 'Commander' },
  { href: '/historique', label: 'Historique' },
  { href: '/admin', label: 'Admin' },
]

function App() {
  const { state, online, send } = useAppState()
  const path = usePath()
  const [asking, setAsking] = useState(false)
  const afterName = useRef<(() => void) | undefined>(undefined)

  const page = path.startsWith('/historique') ? '/historique' : path.startsWith('/admin') ? '/admin' : '/'
  useEffect(() => {
    document.title = page === '/' ? 'Bocadillos du bureau' : `${PAGES.find((p) => p.href === page)!.label} | Bocadillos du bureau`
  }, [page])

  const askName = (then?: () => void) => {
    afterName.current = then
    setAsking(true)
  }

  return (
    <>
      <a className="skip" href="#contenu">Aller au contenu</a>
      <header className="top">
        <Link className="brand" href="/">Bocadillos</Link>
        <nav aria-label="Pages">
          {PAGES.map((p) => (
            <Link key={p.href} href={p.href} aria-current={p.href === page ? 'page' : undefined}>{p.label}</Link>
          ))}
        </nav>
        {state && (
          <p className="whoami">
            {state.me && <strong>{state.me.name}</strong>}
            <button type="button" className="text-button" onClick={() => askName()}>
              {state.me ? 'Pas vous ?' : 'Choisir mon nom'}
            </button>
          </p>
        )}
      </header>
      {!online && (
        <p className="offline" role="alert">
          Connexion perdue. La page se remettra à jour dès que l’ordinateur qui héberge l’application répondra.
        </p>
      )}
      <main id="contenu" tabIndex={-1}>
        {!state && online && <p className="empty">Chargement de la commande…</p>}
        {state && page === '/' && <OrderPage state={state} send={send} askName={askName} />}
        {state && page === '/admin' && <AdminPage state={state} send={send} tab={path === '/admin/carte' ? 'carte' : 'jour'} />}
        {state && page === '/historique' && (
          path === '/historique' ? <HistoryPage /> : <HistoryDayPage date={path.split('/')[2] ?? ''} />
        )}
      </main>
      {state && (
        <NameDialog
          state={state}
          send={send}
          open={asking}
          onClose={() => setAsking(false)}
          onChosen={() => {
            setAsking(false)
            afterName.current?.()
            afterName.current = undefined
          }}
        />
      )}
    </>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <NoticeProvider>
      <App />
    </NoticeProvider>
  </StrictMode>,
)
