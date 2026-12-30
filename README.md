# Bocadillos du bureau

One page on the office network where everyone orders their bocadillo, the admin
closes the day's order, and each person sees what they pay with delivery split
per person.

## Install it on an office computer

One computer in the office runs the app, and everyone else only opens a link.

### Requirements

On the computer that runs the app:

- **Windows 10 or 11**, on and signed in during ordering hours. Locked is fine.
- **[Node.js](https://nodejs.org) 24 or newer.** To see the installed version,
  run `node --version`.
- **[Git](https://git-scm.com)**, to download the app and update it with
  `update.cmd`. Without it, use **Code**, then **Download ZIP** on GitHub.
- **Internet** for the first start and for updates. Ordering itself only uses
  the office network.
- **Administrator rights** once, to open the firewall and, if they are missing,
  to install Node.js and Git.
- **Port 3000** not used by another program.
- **An office network** that colleagues' devices can reach. See
  [Several networks](#several-networks).

For everyone else: a phone or computer on the office network with an up-to-date
browser. There is nothing to install.

Docker and a separate database are not needed.

### Steps

1. Get the app. In PowerShell:

   ```powershell
   git clone https://github.com/X4ndar/bocadillos.git "$HOME\bocadillos"
   ```

2. Open that folder and double-click `start.cmd`. The first start takes a
   minute. Keep the window open; it can be minimised.
3. Open `http://localhost:3000/admin` on this computer and choose the admin
   code.
4. Double-click `autostart.cmd`, so the app comes back by itself when this
   person signs in to Windows, for example after an update.
5. Stop the computer from sleeping while it is plugged in:

   ```powershell
   powercfg /change standby-timeout-ac 0
   ```

6. Let colleagues in. Open PowerShell **as administrator** and run:

   ```powershell
   New-NetFirewallRule -DisplayName "Bocadillos du bureau" -Direction Inbound -Protocol TCP -LocalPort 3000 -RemoteAddress 10.0.0.0/8,172.16.0.0/12,192.168.0.0/16 -Action Allow
   ```

   This opens port 3000 only, and only to private network addresses, never to
   the internet. To undo it:

   ```powershell
   Remove-NetFirewallRule -DisplayName "Bocadillos du bureau"
   ```

7. Send colleagues the link marked "Pour les collègues" in the app's window.

### Move the data from another computer

Close the app on both computers. Copy `data\orders.db` from the old folder to
the same place in the new one, replacing the file there, then start the app on
the new computer only. Prices, past orders and the admin code come along.
Colleagues use the new link and give their name once more.

### Several networks

The office may have a cable network and more than one Wi-Fi. Devices on one
cannot always reach a computer on another. On each network, open the link once:

- **It opens:** nothing to do.
- **It keeps loading:** ask whoever manages the network to let that network
  reach this computer on TCP port 3000. If this computer is itself connected to
  that network as well, `start.cmd` lists a second link for it.

Ask them to reserve a fixed address for this computer too. Otherwise the link
changes when the address does.

### If nobody can open the link

If Windows once asked about Node.js and someone chose Cancel, a blocking rule
for Node.js may exist and wins over the rule above. Remove it in "Windows
Defender Firewall with Advanced Security", under Inbound Rules.

### Update it

Double-click `update.cmd`, then close the app's window and open `start.cmd`
again. Without Git, download the files again, keep the `data` folder, and delete
the `dist` folder before starting.

### Good to know

- The app stops when this computer sleeps, shuts down or its Windows session is
  closed. Locking the session is fine. Open pages say so and recover by
  themselves.
- Anyone using this computer can replace the admin code, so lock the session
  when leaving it.
- The order's date follows Node.js's own time zone data. For Morocco it can run
  one hour ahead of Windows, so a new day starts at 23:00. Updating Node.js
  should fix that once its data matches.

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
