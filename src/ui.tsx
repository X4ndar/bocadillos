import { AlertDialog, Dialog } from 'radix-ui'
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'

type Tone = 'ok' | 'error'
export interface Undo {
  label: string
  run: () => void
}
type Notify = (text: string, tone?: Tone, undo?: Undo) => void

const NoticeContext = createContext<Notify>(() => {})
export const useNotify = () => useContext(NoticeContext)

/** One message at a time, at the bottom of the screen and read aloud. */
export function NoticeProvider({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState<{ text: string; tone: Tone; undo: Undo | undefined; id: number } | null>(null)
  const next = useRef(0)
  const notify = useCallback<Notify>((text, tone = 'ok', undo) => setNotice({ text, tone, undo, id: ++next.current }), [])

  useEffect(() => {
    if (!notice || notice.tone === 'error') return
    const timer = setTimeout(() => setNotice(null), notice.undo ? 10_000 : 4000)
    return () => clearTimeout(timer)
  }, [notice])

  return (
    <NoticeContext value={notify}>
      {children}
      <div className="notice-area" role="status" aria-live="polite">
        {notice && (
          <div key={notice.id} className="notice" data-tone={notice.tone}>
            <span>{notice.text}</span>
            {notice.undo && (
              <button
                type="button"
                onClick={() => {
                  setNotice(null)
                  notice.undo?.run()
                }}
              >
                {notice.undo.label}
              </button>
            )}
            <button type="button" onClick={() => setNotice(null)}>Fermer</button>
          </div>
        )}
      </div>
    </NoticeContext>
  )
}

/** Runs an action, blocks double clicks meanwhile, and reports a refusal. */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const running = useRef(false)
  const notify = useNotify()
  const run = useCallback(
    async (action: () => Promise<unknown>, done?: string, undo?: Undo): Promise<boolean> => {
      if (running.current) return false
      running.current = true
      setBusy(true)
      try {
        await action()
        if (done) notify(done, 'ok', undo)
        return true
      } catch (error) {
        notify((error as Error).message, 'error')
        return false
      } finally {
        running.current = false
        setBusy(false)
      }
    },
    [notify],
  )
  return { busy, run }
}

export function Modal(props: {
  open: boolean
  onClose: () => void
  title: string
  description?: string
  /** On phones, slides up from the bottom instead of sitting at the top. */
  sheet?: boolean
  children: ReactNode
}) {
  return (
    <Dialog.Root open={props.open} onOpenChange={(open) => !open && props.onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" data-sheet={props.sheet || undefined}>
          <Dialog.Content className="modal" {...(props.description ? {} : { 'aria-describedby': undefined })}>
            <Dialog.Title className="modal-title">{props.title}</Dialog.Title>
            {props.description && <Dialog.Description className="modal-text">{props.description}</Dialog.Description>}
            {props.children}
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

export function Confirm(props: {
  trigger: ReactNode
  title: string
  text: string
  action: string
  onConfirm: () => void
}) {
  return (
    <AlertDialog.Root>
      <AlertDialog.Trigger asChild>{props.trigger}</AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="overlay">
          <AlertDialog.Content className="modal">
            <AlertDialog.Title className="modal-title">{props.title}</AlertDialog.Title>
            <AlertDialog.Description className="modal-text">{props.text}</AlertDialog.Description>
            <div className="modal-actions">
              <AlertDialog.Cancel className="button quiet">Annuler</AlertDialog.Cancel>
              <AlertDialog.Action className="button" onClick={props.onConfirm}>{props.action}</AlertDialog.Action>
            </div>
          </AlertDialog.Content>
        </AlertDialog.Overlay>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}
