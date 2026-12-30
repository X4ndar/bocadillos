# Bocadillo Orders Implementation Plan

> Executed natively in this session (superpowers:executing-plans). Not a git
> repository, so there are no commit steps.

**Goal:** One page on the office network where colleagues order bocadillos, the
admin closes the day's order, and everyone sees what they pay.

**Architecture:** One Node process on one office computer serves the page and a
JSON API, and stores everything in one SQLite file. Every rule (closing, dates,
money) is enforced on the server; the page only displays what the server sends.
Server-sent events tell open pages to refresh.

**Tech stack:** Node 24 (`node:http`, `node:sqlite`, `node:test`, built-in type
stripping), TypeScript, React + Vite, Radix UI primitives, plain CSS.

**Spec:** `docs/superpowers/specs/2026-12-30-bocadillo-orders-design.md`

## Global constraints

- Interface text in French. Amounts as `19 DH` or `6,67 DH`.
- Money is integer centimes everywhere except on screen.
- One order per date, using the date on the computer running the app.
- No runtime dependency on the server side beyond Node itself.
- Works at a plain `http://<address>:3000` link, with no internet needed.

## Review focus

1. Two colleagues share a first name: the app asks instead of merging them.
2. Copying on a plain `http://` address, where browsers disable the usual
   clipboard function: copying still works.
3. A page left open since yesterday: adding is refused with a clear message.
4. The laptop sleeps or the network drops: the page says so and recovers alone.
5. Prices typed the French way (`19,50`): accepted as 19.50 DH.

## Files

| File | Responsibility |
|---|---|
| `shared/types.ts` | Shapes sent between server and page |
| `shared/money.ts` | Delivery split, formatting, parsing |
| `shared/kitchen.ts` | Grouping identical lines, text for the restaurant |
| `server/db.ts` | Schema and starting menu |
| `server/store.ts` | All order, menu and people rules |
| `server/admin.ts` | PIN, admin access, attempt limit |
| `server/app.ts` | HTTP routes, cookies, live updates, static files |
| `server/index.ts` | Start-up and printed links |
| `src/*` | The page |
| `test/*.test.ts` | Rules and HTTP tests |

## Task 1: Money and grouping

**Produces:** `splitDelivery(cents: number, people: number): number[]`,
`formatDh(cents: number): string`, `parseDh(text: string): number | null`,
`groupLines(lines: OrderLine[]): KitchenLine[]`,
`kitchenText(day: DayView): string`.

- [ ] Failing tests: `splitDelivery(2000,1)=[2000]`, `(2000,2)=[1000,1000]`,
  `(2000,3)=[667,667,666]`, `(2000,0)=[]`; every size 1 to 60 sums to 2000;
  `formatDh(1900)="19 DH"`, `formatDh(667)="6,67 DH"`; `parseDh("19,50")=1950`,
  `parseDh("abc")=null`, `parseDh("-3")=null`; identical lines from two people
  group to one with quantity 2; different removals stay apart.
- [ ] Implement, then run `npm test`: all pass.

## Task 2: Store

**Produces:** `class Store(db, now: () => Date)` with `today()`, `dayView(date)`,
`listDays()`, `chooseName(name)`, `addLine`, `updateLine`, `removeLine`,
`closeDay`, `reopenDay`, and menu, removal and delivery setters. Refusals throw
`AppError(code, message, status)`.

- [ ] Failing tests:
  - Spec example: Sara 2 Thon, Ali 1 Poulet gives 48, 35 and total 83.
  - One person with three separate items pays the whole 20 once.
  - Deleting someone's last item takes them out of the split.
  - Add, change and delete after closing all throw `day_closed`.
  - Closing an empty order throws `day_empty`.
  - Reopening allows ordering again; a past date cannot be reopened.
  - After midnight, a write carrying yesterday's date throws `day_changed`.
  - A price change alters today's open order and leaves a closed or past one.
  - `" sara "` matches `"Sara"` and throws `name_taken`.
  - A person cannot change another's line; the admin can delete it.
- [ ] Implement; `npm test` passes.

## Task 3: HTTP server

**Produces:** `createApp({ dbPath, now, distDir, hostname })` returning
`{ server, store, close }`.

- [ ] Failing tests over real HTTP: two browsers order and both see one day;
  20 orders fired together with a close, and nothing lands after it; the PIN can
  be set only from the host computer; a wrong PIN is refused and repeated
  attempts are blocked; non-admins get 403 on admin actions; a request from
  another website's origin is refused.
- [ ] Implement; `npm test` passes.

## Task 4: Screens

Design plan:

- **Idea:** the restaurant's own red board is the page. It is the one loud
  element: red ground, rounded white outline, chunky headings, price list. Beside
  it, plain white order tickets on a steel-grey counter.
- **Colour:** board red `#B91C25`, deep red `#7D0F17`, steel `#E6E9EA`, white,
  ink `#2B1517`, mustard `#F6BC3B` for what is still an estimate.
- **Type:** Lilita One for headings and big amounts (closest to the board's
  lettering), Archivo for everything else, with aligned figures. Both bundled.
- **Removed ingredients** are struck through where you tick them.
- **Layout:** board left, your ticket and everyone's amounts right and always in
  view. On a phone, the board first and a bottom bar with your amount.
- **Motion:** only in response to an action.

- [ ] Order page, name picker, item dialog, closed state.
- [ ] Admin page: PIN, close and reopen with confirmation, copy, menu, removals,
  delivery fee.
- [ ] History: list of dates and one day.
- [ ] `npm run build` and `npm run typecheck` pass.

## Task 5: Real-browser check, critique and handover

- [ ] Several people order at once; closing appears on the others by itself.
- [ ] Each Review focus item checked in the browser.
- [ ] Widths 1440, 1024, 768, 390 and 320: nothing overflows or overlaps.
- [ ] Keyboard-only ordering; contrast measured.
- [ ] Run `web-design-guidelines` and `design-critique`; fix what they find.
- [ ] `README.md` with start and firewall steps; `start.cmd`; `docs/ux-notes.md`.
