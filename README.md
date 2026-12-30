# Bocadillos du bureau

One page on the office network where everyone orders their bocadillo, the admin
closes the day's order, and each person sees what they pay with delivery split
per person.

## Start it

One computer in the office runs the app. It needs [Node.js](https://nodejs.org)
24 or newer.

1. Double-click `start.cmd`. Keep the window open while people order.
2. The window lists the links. Open `http://localhost:3000/admin` on this
   computer and choose the admin code.
3. Send colleagues the link marked "Pour les collègues". If there are several,
   pick the one for the network they are on.

After updating the files, delete the `dist` folder before starting, so the page
is rebuilt.

### If colleagues cannot open the link

First check that they are on the same network as this computer. Run `ipconfig`
on both: the IPv4 addresses should start with the same three numbers, for
example `172.16.60`. A computer on Wi-Fi may be on a different network from one
on a cable. If this computer joins several networks, `start.cmd` lists a link
for each.

Windows blocks incoming connections by default. Open PowerShell **as
administrator** on the computer running the app and run:

```powershell
New-NetFirewallRule -DisplayName "Bocadillos du bureau" -Direction Inbound -Protocol TCP -LocalPort 3000 -RemoteAddress LocalSubnet -Action Allow
```

This opens port 3000 only, and only to computers on the same local network. To
undo it:

```powershell
Remove-NetFirewallRule -DisplayName "Bocadillos du bureau"
```

If Windows once asked about Node.js and someone chose Cancel, a blocking rule
for Node.js may exist and wins over this one. Remove it in "Windows Defender
Firewall with Advanced Security", under Inbound Rules.

### Good to know

- The app stops when this computer sleeps or shuts down. Open pages say so and
  recover by themselves.
- The link can change when the computer gets a new address. The start window
  always shows the current one.
- The order's date follows Node.js's own time zone data. On this laptop it runs
  one hour ahead of Windows for Morocco, so a new day starts at 23:00. Updating
  Node.js should fix that once its data matches.

## Each day

1. Colleagues open the link and add items. The first time, the app asks for
   their name and remembers it for that computer or phone. Amounts are estimates while
   the order is open.
2. The admin opens **Admin** and chooses **Clôturer la commande**. Nobody can
   order or change anything after that.
3. **Copier la commande** copies the complete order, ready to paste to the
   restaurant.
4. Everyone sees their final amount. Past orders are under **Historique**.

Closed too early? **Rouvrir** works until the end of the day.

Prices, menu items, supplements, removable ingredients and the delivery fee are under
**Admin**, then **Carte et prix**.

## Rules the app enforces

- Delivery is split between people, not items. When it does not divide evenly,
  the first people to order pay one centime more, so the sum is always exact.
- Supplements are ticked on an item and paid on top of it. They cannot be
  ordered alone.
- A price change updates today's open order. Closed and past orders keep theirs.
- Names are not protected by a password: anyone can pick any name.
- The name is remembered per browser and per link. Another browser, or a new
  address for the computer running the app, asks once more; people who have
  already ordered can then pick their name from the list.
- A forgotten admin code can be replaced only on the computer running the app.

## Data and backup

Everything is in `data/orders.db`. Stop the app and copy that file to back it up.

## For developers

```powershell
npm install
npm test
npm run typecheck
npm run build
```

`npm run dev` serves the page with live reload; run `npm start` beside it. Set
`PORT` or `DB_PATH` to change the port or the data file.

The design and plan are in `docs/superpowers/`, and a short script for testing
with colleagues is in `docs/ux-notes.md`.
