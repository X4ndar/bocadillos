import { createHash, randomBytes } from 'node:crypto'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { extname, join, resolve, sep } from 'node:path'
import type { AppState, LineInput } from '../shared/types.ts'
import { ADMIN_MS, AdminPin } from './admin.ts'
import { openDb } from './db.ts'
import { AppError } from './errors.ts'
import { Store } from './store.ts'

export interface AppOptions {
  dbPath: string
  distDir: string
  /** This computer's name, accepted in links next to its addresses. */
  hostname: string
  now?: () => Date
}

export interface App {
  server: Server
  store: Store
  close: () => Promise<void>
}

const COOKIE = 'bocadillo'
const MAX_BODY = 10_000
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
}

type Body = Record<string, unknown>

interface Context {
  id: number
  body: Body
  query: URLSearchParams
  token: string | null
  isHost: boolean
  from: string
  /** The browser's own token, created on first need. */
  ensureToken: () => string
}

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')

function readCookie(req: IncomingMessage): string | null {
  const match = new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]{43})(?:;|$)`).exec(req.headers.cookie ?? '')
  return match ? hashToken(match[1]!) : null
}

function hostnameOf(host: string | undefined): string | null {
  try {
    return new URL(`http://${host}`).hostname
  } catch {
    return null
  }
}

const isAddress = (name: string) => /^\d{1,3}(\.\d{1,3}){3}$/.test(name) || name.startsWith('[')
const isLocalName = (name: string) => ['localhost', '127.0.0.1', '[::1]'].includes(name)
const isLoopback = (address = '') => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(address)

async function readBody(req: IncomingMessage): Promise<Body> {
  if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) {
    throw new AppError('type_invalid', 'Requête invalide.', 415)
  }
  const parts: Buffer[] = []
  let size = 0
  for await (const part of req as AsyncIterable<Buffer>) {
    size += part.length
    // Keep reading without storing, so the refusal still reaches the sender.
    if (size <= MAX_BODY) parts.push(part)
  }
  if (size > MAX_BODY) throw new AppError('too_large', 'Requête trop longue.', 413)
  try {
    const body: unknown = JSON.parse(Buffer.concat(parts).toString('utf8'))
    if (body && typeof body === 'object' && !Array.isArray(body)) return body as Body
  } catch {
    // Falls through to the refusal below.
  }
  throw new AppError('body_invalid', 'Requête invalide.')
}

export function createApp({ dbPath, distDir, hostname, now = () => new Date() }: AppOptions): App {
  const db = openDb(dbPath)
  const store = new Store(db, now)
  const pin = new AdminPin(store, () => now().getTime())
  const root = resolve(distDir)
  const listeners = new Set<ServerResponse>()

  const announce = () => {
    for (const res of listeners) res.write('event: change\ndata: 1\n\n')
  }

  // ---- who is asking

  const personOf = (ctx: Context) => {
    const person = ctx.token ? store.device(ctx.token).person : null
    if (!person) throw new AppError('name_needed', 'Choisissez votre nom avant de commander.', 401)
    return person
  }
  const actorOf = (ctx: Context) => {
    const device = ctx.token ? store.device(ctx.token) : { person: null, isAdmin: false }
    return { personId: device.person?.id ?? null, isAdmin: device.isAdmin }
  }
  const adminOnly = (ctx: Context) => {
    if (!actorOf(ctx).isAdmin) throw new AppError('admin_needed', "Entrez le code admin pour faire cela.", 403)
  }

  const stateFor = (ctx: Context): AppState => {
    const device = ctx.token ? store.device(ctx.token) : { person: null, isAdmin: false }
    const today = store.today()
    return {
      today,
      me: device.person,
      isAdmin: device.isAdmin,
      isHost: ctx.isHost,
      pinSet: pin.isSet(),
      day: store.dayView(ctx.query.get('date') ?? today),
      menu: store.menu(device.isAdmin),
      removables: store.removables(),
      people: store.knownPeople(),
      deliveryFeeCents: store.deliveryFee(),
    }
  }

  // ---- routes: "METHOD /path", where :id is a number

  const reads: Record<string, (ctx: Context) => unknown> = {
    'GET /api/state': stateFor,
    'GET /api/days': () => store.listDays(),
  }

  const writes: Record<string, (ctx: Context) => void> = {
    'POST /api/me': (ctx) => {
      const person = ctx.body.personId === undefined ? store.chooseName(ctx.body.name) : store.person(ctx.body.personId)
      if (!person) throw new AppError('person_missing', "Ce nom n’existe plus.", 404)
      store.setDevicePerson(ctx.ensureToken(), person.id)
    },
    'POST /api/lines': (ctx) => {
      store.addLine(personOf(ctx).id, ctx.body as unknown as LineInput)
    },
    'PATCH /api/lines/:id': (ctx) => store.updateLine(actorOf(ctx), ctx.id, ctx.body as unknown as LineInput),
    'DELETE /api/lines/:id': (ctx) => store.removeLine(actorOf(ctx), ctx.id, String(ctx.body.date)),

    'POST /api/admin/login': (ctx) => {
      pin.check(ctx.body.pin, ctx.from)
      store.setDeviceAdmin(ctx.ensureToken(), ADMIN_MS)
    },
    'POST /api/admin/logout': (ctx) => {
      if (ctx.token) store.setDeviceAdmin(ctx.token, 0)
    },
    'POST /api/admin/pin': (ctx) => {
      if (!ctx.isHost) {
        throw new AppError('host_only', "Le code se choisit sur l’ordinateur qui héberge l’application.", 403)
      }
      pin.set(ctx.body.pin)
      store.setDeviceAdmin(ctx.ensureToken(), ADMIN_MS)
    },

    'POST /api/day/close': (ctx) => (adminOnly(ctx), store.closeDay(String(ctx.body.date))),
    'POST /api/day/reopen': (ctx) => (adminOnly(ctx), store.reopenDay(String(ctx.body.date))),
    'POST /api/menu': (ctx) => {
      adminOnly(ctx)
      store.addMenuItem(ctx.body as unknown as Parameters<Store['addMenuItem']>[0])
    },
    'PATCH /api/menu/:id': (ctx) => (adminOnly(ctx), store.updateMenuItem(ctx.id, ctx.body)),
    'POST /api/removables': (ctx) => {
      adminOnly(ctx)
      store.addRemovable(ctx.body.name)
    },
    'DELETE /api/removables/:id': (ctx) => (adminOnly(ctx), store.removeRemovable(ctx.id)),
    'PUT /api/delivery': (ctx) => (adminOnly(ctx), store.setDeliveryFee(ctx.body.deliveryCents)),
  }

  // ---- requests

  function sendJson(res: ServerResponse, status: number, body: unknown): void {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
    res.end(JSON.stringify(body))
  }

  function openStream(res: ServerResponse): void {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' })
    // The first ping shows the page that the stream gets through.
    res.write('retry: 2000\n\nevent: ping\ndata: 1\n\n')
    listeners.add(res)
    res.on('close', () => listeners.delete(res))
  }

  async function handleApi(req: IncomingMessage, res: ServerResponse, url: URL, host: string): Promise<void> {
    const method = req.method ?? 'GET'
    if (method === 'GET' && url.pathname === '/api/events') return openStream(res)

    const match = /^(.*?)\/(\d{1,15})$/.exec(url.pathname)
    const route = `${method} ${match ? `${match[1]}/:id` : url.pathname}`
    let token = readCookie(req)
    const ctx: Context = {
      id: Number(match?.[2] ?? -1),
      body: {},
      query: url.searchParams,
      token,
      isHost: isLoopback(req.socket.remoteAddress) && isLocalName(host),
      from: req.socket.remoteAddress ?? '',
      ensureToken: () => {
        if (!token) {
          const fresh = randomBytes(32).toString('base64url')
          res.setHeader('set-cookie', `${COOKIE}=${fresh}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Strict`)
          token = hashToken(fresh)
          ctx.token = token
        }
        return token
      },
    }

    const read = reads[route]
    if (read) return sendJson(res, 200, read(ctx))
    const write = writes[route]
    if (!write) throw new AppError('not_found', 'Page introuvable.', 404)

    const { origin } = req.headers
    if (origin && origin !== `http://${req.headers.host}`) {
      throw new AppError('origin_refused', 'Requête refusée.', 403)
    }
    ctx.body = await readBody(req)
    write(ctx)
    sendJson(res, 200, stateFor(ctx))
    announce()
  }

  function sendFile(res: ServerResponse, pathname: string): void {
    const wanted = resolve(join(root, pathname))
    const inside = wanted.startsWith(root + sep)
    const found = inside && existsSync(wanted) && statSync(wanted).isFile()
    const file = found ? wanted : join(root, 'index.html')
    if (!existsSync(file)) {
      res.writeHead(503, { 'content-type': 'text/plain; charset=utf-8' })
      res.end("La page n’est pas encore construite. Lancez : npm run build")
      return
    }
    const hashed = found && pathname.startsWith('/assets/')
    res.writeHead(200, {
      'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
      'cache-control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache',
    })
    createReadStream(file).pipe(res)
  }

  const server = createServer(async (req, res) => {
    res.setHeader('x-content-type-options', 'nosniff')
    res.setHeader('referrer-policy', 'no-referrer')
    res.setHeader(
      'content-security-policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'",
    )
    try {
      const host = hostnameOf(req.headers.host)
      // Only this computer's own names, so another website cannot pose as the app.
      const known = host && (isAddress(host) || isLocalName(host) || host.split('.')[0] === hostname.toLowerCase())
      if (!known) throw new AppError('host_refused', 'Adresse refusée.', 403)
      const url = new URL(req.url ?? '/', 'http://localhost')
      if (url.pathname.startsWith('/api/')) await handleApi(req, res, url, host)
      else sendFile(res, decodeURIComponent(url.pathname))
    } catch (error) {
      if (error instanceof AppError) {
        const { code, message, person } = error
        return sendJson(res, error.status, { code, message, person })
      }
      if (error instanceof URIError || (error as NodeJS.ErrnoException).code === 'ERR_INVALID_URL') {
        return sendJson(res, 400, { code: 'url_invalid', message: 'Adresse invalide.' })
      }
      console.error(error)
      if (!res.headersSent) sendJson(res, 500, { code: 'server', message: "L’application a rencontré une erreur. Réessayez." })
      else res.end()
    }
  })

  // Keeps streams alive, and tells open pages when the date changes.
  let lastDay = store.today()
  const timer = setInterval(() => {
    for (const res of listeners) res.write('event: ping\ndata: 1\n\n')
    if (store.today() !== lastDay) {
      lastDay = store.today()
      announce()
    }
  }, 15_000)
  timer.unref()

  return {
    server,
    store,
    close: async () => {
      clearInterval(timer)
      for (const res of listeners) res.end()
      server.closeAllConnections()
      await new Promise<void>((done) => server.close(() => done()))
      db.close()
    },
  }
}
