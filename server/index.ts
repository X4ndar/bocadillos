import { hostname, networkInterfaces } from 'node:os'
import { join } from 'node:path'
import { createApp } from './app.ts'

const root = join(import.meta.dirname, '..')
const port = Number(process.env.PORT ?? 3000)
const app = createApp({
  dbPath: process.env.DB_PATH ?? join(root, 'data', 'orders.db'),
  distDir: join(root, 'dist'),
  hostname: hostname(),
})

app.server.on('error', (error: NodeJS.ErrnoException) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`\n  L’application tourne déjà, ou le port ${port} est occupé.\n  Ouvrez http://localhost:${port} pour vérifier.\n`)
    process.exit(2) // start.cmd restarts the app after any other error
  }
  throw error
})

// No address given: listens on IPv4 and IPv6, since Windows tries IPv6 first for localhost.
app.server.listen(port, () => {
  const addresses = Object.entries(networkInterfaces())
    .flatMap(([name, list]) => (list ?? []).map((a) => ({ name, ...a })))
    .filter((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.'))
  console.log(`\n  Commandes de bocadillos : prêt.\n\n  Sur cet ordinateur :   http://localhost:${port}`)
  for (const a of addresses) console.log(`  Pour les collègues :   http://${a.address}:${port}   (${a.name})`)
  console.log("\n  Gardez cette fenêtre ouverte. Ctrl+C pour arrêter.\n")
})

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => void app.close().then(() => process.exit(0)))
}
