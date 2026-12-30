import { useCallback, useEffect, useRef, useState } from 'react'
import type { ApiError, AppState } from '../shared/types.ts'

export class RequestError extends Error {
  code: string
  person: ApiError['person']

  constructor({ code, message, person }: ApiError) {
    super(message)
    this.code = code
    this.person = person
  }
}

export async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, {
      method,
      ...(method === 'GET' ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) }),
    })
  } catch {
    throw new RequestError({
      code: 'offline',
      message: "L’application ne répond pas. Vérifiez que l’ordinateur qui l’héberge est allumé.",
    })
  }
  const answer: unknown = await res.json()
  if (!res.ok) throw new RequestError(answer as ApiError)
  return answer as T
}

/** Longest silence before the connection is considered lost; the server speaks every 15 s. */
const SILENCE_MS = 40_000

/** Calls back whenever the server says something changed, and reconnects by itself. */
function useLiveUpdates(onChange: () => void): boolean {
  const [online, setOnline] = useState(true)
  const callback = useRef(onChange)
  callback.current = onChange

  useEffect(() => {
    let source: EventSource | null = null
    let heard = Date.now()

    const stop = () => {
      source?.close()
      source = null
    }
    const start = () => {
      stop()
      heard = Date.now()
      source = new EventSource('/api/events')
      source.onopen = () => {
        heard = Date.now()
        setOnline(true)
        callback.current()
      }
      source.onerror = () => {
        setOnline(false)
        // A refused reconnection ends the stream for good, so open a new one later.
        if (source?.readyState === EventSource.CLOSED) stop()
      }
      source.addEventListener('ping', () => (heard = Date.now()))
      source.addEventListener('change', () => {
        heard = Date.now()
        callback.current()
      })
    }
    // Hidden tabs disconnect: browsers allow only a few streams per site.
    const onVisibility = () => (document.hidden ? stop() : start())
    const watch = setInterval(() => {
      if (document.hidden) return
      if (!source) start()
      else if (Date.now() - heard > SILENCE_MS) {
        setOnline(false)
        start()
      }
    }, 3000)

    if (!document.hidden) start()
    else callback.current()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      stop()
      clearInterval(watch)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  return online
}

export type Send = (method: string, path: string, body?: unknown) => Promise<AppState>

/** Today's order, always as the server sees it. */
export function useAppState() {
  const [state, setState] = useState<AppState | null>(null)
  const started = useRef(0)
  const shown = useRef(0)

  // An answer to an older question never replaces a newer one.
  const track = useCallback(async (ask: () => Promise<AppState>) => {
    const turn = ++started.current
    const next = await ask()
    if (turn > shown.current) {
      shown.current = turn
      setState(next)
    }
    return next
  }, [])

  const refresh = useCallback(() => {
    track(() => request<AppState>('GET', '/api/state')).catch(() => {})
  }, [track])
  const send: Send = useCallback(
    async (method, path, body) => {
      try {
        return await track(() => request<AppState>(method, path, body))
      } catch (error) {
        refresh()
        throw error
      }
    },
    [track, refresh],
  )
  const online = useLiveUpdates(refresh)

  return { state, online, send }
}

/** Loads something once per path, for the history pages. */
export function useLoad<T>(path: string): { data: T | null; error: string | null } {
  const [result, setResult] = useState<{ path: string; data: T | null; error: string | null }>({
    path, data: null, error: null,
  })
  useEffect(() => {
    let current = true
    request<T>('GET', path).then(
      (data) => current && setResult({ path, data, error: null }),
      (error: Error) => current && setResult({ path, data: null, error: error.message }),
    )
    return () => {
      current = false
    }
  }, [path])
  return result.path === path ? result : { data: null, error: null }
}
