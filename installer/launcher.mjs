// Windows launcher (run by the bundled node.exe from the Start-menu shortcut).
// Starts the production server on 127.0.0.1 (a free port), opens the browser, and stops the
// server when this window is closed. Data and settings live in %APPDATA%\PriceChangeExplainerExtended.
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { createServer } from 'node:net'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomBytes } from 'node:crypto'

const appDir = dirname(fileURLToPath(import.meta.url))
const home = join(process.env.APPDATA || join(process.env.USERPROFILE || appDir, 'AppData', 'Roaming'), 'PriceChangeExplainerExtended')
mkdirSync(join(home, 'data'), { recursive: true })

function freePort(start) {
  return new Promise((resolve) => {
    const s = createServer()
    s.once('error', () => resolve(freePort(start + 1)))
    s.listen(start, '127.0.0.1', () => s.close(() => resolve(start)))
  })
}

const port = await freePort(3000)
const url = `http://127.0.0.1:${port}/`
const child = spawn(process.execPath, [join(appDir, '.output', 'server', 'index.mjs')], {
  cwd: appDir,
  stdio: 'inherit',
  env: {
    ...process.env,
    NODE_ENV: 'production',
    HOST: '127.0.0.1',
    PORT: String(port),
    NUXT_DATA_DIR: join(home, 'data'),
    NUXT_SETTINGS_FILE: join(home, 'settings.json'),
    NUXT_SESSION_SECRET: process.env.NUXT_SESSION_SECRET || randomBytes(32).toString('hex'),
  },
})
console.log('='.repeat(64))
console.log(` Supplier price portal is starting at ${url}`)
console.log(' Close this window to stop it. Your data: ' + home)
console.log('='.repeat(64))
for (let i = 0; i < 60; i++) {
  try { if ((await fetch(`${url}api/health`)).ok) break } catch { /* starting */ }
  await new Promise(r => setTimeout(r, 500))
}
spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref()
const stop = () => { child.kill(); process.exit(0) }
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
process.on('SIGHUP', stop)
child.on('exit', code => process.exit(code ?? 0))
