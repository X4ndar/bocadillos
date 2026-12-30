import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { get, type IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createApp, type App } from '../server/app.ts'
import type { AppState } from '../shared/types.ts'

let app: App
let port: number

before(async () => {
  app = createApp({ dbPath: ':memory:', distDir: 'does-not-exist', hostname: 'office-pc' })
  await new Promise<void>((done) => app.server.listen(0, '127.0.0.1', done))
  port = (app.server.address() as AddressInfo).port
})
after(() => app.close())

/** One person's browser: keeps its own cookie. */
class Browser {
  cookie = ''

  async call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const origin = `http://127.0.0.1:${port}`
    const res = await fetch(origin + path, {
      method,
      headers: {
        origin,
        ...(method === 'GET' ? {} : { 'content-type': 'application/json' }),
        ...(this.cookie ? { cookie: this.cookie } : {}),
        ...headers,
      },
      ...(method === 'GET' ? {} : { body: JSON.stringify(body ?? {}) }),
    })
    const set = res.headers.get('set-cookie')
    if (set) this.cookie = set.split(';')[0]!
    return { status: res.status, body: (await res.json()) as any, setCookie: set }
  }

  async state(): Promise<AppState> {
    return (await this.call('GET', '/api/state')).body
  }

  async order(name: string, qty = 1) {
    const state = await this.state()
    const item = state.menu.find((m) => m.name === name)!
    return this.call('POST', '/api/lines', { date: state.today, menuItemId: item.id, qty, removed: [], extras: [], note: '' })
  }
}

const joined = async (name: string) => {
  const browser = new Browser()
  assert.equal((await browser.call('POST', '/api/me', { name })).status, 200)
  return browser
}

const admin = async () => {
  const browser = new Browser()
  assert.equal((await browser.call('POST', '/api/admin/pin', { pin: '4821' })).status, 200)
  return browser
}

test('two computers share one order', async () => {
  const sara = await joined('Sara')
  const ali = await joined('Ali')
  assert.equal((await sara.order('Bocadillo Thon', 2)).status, 200)
  assert.equal((await ali.order('Bocadillo Poulet')).status, 200)
  const [a, b] = await Promise.all([sara.state(), ali.state()])
  assert.deepEqual(a.day, b.day)
  assert.equal(a.me!.name, 'Sara')
  assert.equal(b.me!.name, 'Ali')
  assert.equal(a.day.totalCents, 8300)
})

test('the same name on a second computer is confirmed first', async () => {
  const other = new Browser()
  const refused = await other.call('POST', '/api/me', { name: 'sara' })
  assert.equal(refused.status, 409)
  assert.equal(refused.body.person.name, 'Sara')
  assert.equal((await other.call('POST', '/api/me', { personId: refused.body.person.id })).status, 200)
  assert.equal((await other.state()).me!.name, 'Sara')
})

test('ordering needs a name', async () => {
  const res = await new Browser().order('Soda')
  assert.deepEqual([res.status, res.body.code], [401, 'name_needed'])
})

test('admin actions are refused to everyone else', async () => {
  const sara = await joined('Sara Two')
  const { today } = await sara.state()
  const tries: [string, string, unknown][] = [
    ['POST', '/api/day/close', { date: today }],
    ['POST', '/api/day/reopen', { date: today }],
    ['POST', '/api/menu', { category: 'boissons', name: 'Eau', priceCents: 500 }],
    ['PATCH', '/api/menu/1', { priceCents: 1 }],
    ['POST', '/api/removables', { name: 'x' }],
    ['DELETE', '/api/removables/1', {}],
    ['PUT', '/api/delivery', { deliveryCents: 0 }],
  ]
  for (const [method, path, body] of tries) {
    assert.equal((await sara.call(method, path, body)).status, 403, `${method} ${path}`)
  }
})

test('the cookie cannot be read by scripts or sent from other sites', async () => {
  const { setCookie } = await new Browser().call('POST', '/api/me', { name: 'Cookie' })
  assert.match(setCookie!, /HttpOnly/)
  assert.match(setCookie!, /SameSite=Strict/)
})

test('requests from another website are refused', async () => {
  const sara = await joined('Sara Three')
  const res = await sara.call('POST', '/api/me', { name: 'Evil' }, { origin: 'http://evil.example' })
  assert.equal(res.status, 403)
  const plain = await sara.call('POST', '/api/me', { name: 'Evil' }, { 'content-type': 'text/plain' })
  assert.equal(plain.status, 415)
})

/** Raw request, because fetch does not let a page choose the Host header. */
const withHost = (host: string, path = '/api/state') =>
  new Promise<{ status: number; body: any }>((done, fail) => {
    get({ host: '127.0.0.1', port, path, headers: { host } }, (res: IncomingMessage) => {
      let text = ''
      res.on('data', (part) => (text += part))
      res.on('end', () => done({ status: res.statusCode!, body: JSON.parse(text) }))
    }).on('error', fail)
  })

test('only the host computer is treated as the host', async () => {
  assert.equal((await withHost(`localhost:${port}`)).body.isHost, true)
  assert.equal((await withHost(`192.168.1.20:${port}`)).body.isHost, false)
  assert.equal((await withHost(`office-pc.lan:${port}`)).status, 200)
  assert.equal((await withHost(`evil.example:${port}`)).status, 403)
})

test('open pages are told when something changes', async () => {
  const sara = await joined('Live')
  const events: string[] = []
  const stream = await new Promise<IncomingMessage>((done) =>
    get({ host: '127.0.0.1', port, path: '/api/events' }, done))
  stream.setEncoding('utf8')
  const changed = new Promise<void>((done) =>
    stream.on('data', (part: string) => {
      events.push(part)
      if (events.join('').includes('event: change')) done()
    }))
  await sara.order('Soda')
  await changed
  stream.destroy()
  // Said at once, so a page knows whether the stream gets through to it.
  assert.match(events.join(''), /^retry: 2000\n\nevent: ping\n/)
})

test('nothing gets in after the close, even at the same moment', async () => {
  const boss = await admin()
  const people = await Promise.all(Array.from({ length: 20 }, (_, i) => joined(`Rush ${i}`)))
  const state = await boss.state()
  const soda = state.menu.find((m) => m.name === 'Soda')!.id
  const line = { date: state.today, menuItemId: soda, qty: 1, removed: [], extras: [], note: '' }

  const requests = people.map((p) => p.call('POST', '/api/lines', line))
  requests.splice(10, 0, boss.call('POST', '/api/day/close', { date: state.today }))
  const results = await Promise.all(requests)
  const close = results.splice(10, 1)[0]!
  assert.equal(close.status, 200)

  const accepted = results.filter((r) => r.status === 200).length
  const refused = results.filter((r) => r.body.code === 'day_closed').length
  assert.equal(accepted + refused, 20)
  const { day } = await boss.state()
  assert.equal(day.status, 'closed')
  assert.equal(day.people.filter((p) => p.name.startsWith('Rush')).length, accepted)
  assert.equal((await people[0]!.call('POST', '/api/lines', line)).body.code, 'day_closed')
})

test('repeated wrong PINs are blocked, and the host can choose a new one', async () => {
  const guest = new Browser()
  for (let i = 0; i < 5; i++) {
    assert.equal((await guest.call('POST', '/api/admin/login', { pin: '0000' })).body.code, 'pin_wrong')
  }
  assert.equal((await guest.call('POST', '/api/admin/login', { pin: '4821' })).body.code, 'pin_wait')
  assert.equal((await guest.call('POST', '/api/admin/pin', { pin: '12' })).body.code, 'pin_invalid')
  const boss = await admin()
  assert.equal((await boss.state()).isAdmin, true)
  await boss.call('POST', '/api/admin/logout')
  assert.equal((await boss.state()).isAdmin, false)
  assert.equal((await guest.call('POST', '/api/admin/login', { pin: '4821' })).status, 200)
})

test('broken requests get a clear refusal, not a crash', async () => {
  const sara = await joined('Broken')
  const origin = `http://127.0.0.1:${port}`
  const headers = { origin, 'content-type': 'application/json', cookie: sara.cookie }
  const send = (body: string) => fetch(`${origin}/api/lines`, { method: 'POST', headers, body })
  assert.equal((await send('{oops')).status, 400)
  assert.equal((await send('null')).status, 400)
  assert.equal((await send(JSON.stringify({ note: 'x'.repeat(20_000) }))).status, 413)
  assert.equal((await sara.call('GET', '/api/nothing')).status, 404)
  assert.equal((await sara.call('GET', '/api/state?date=2999-01-01')).status, 404)
  assert.equal((await sara.call('GET', '/api/state?date=../../x')).status, 404)
})
