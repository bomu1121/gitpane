import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'

const root = path.resolve(import.meta.dirname, '..')
const port = 3935
const viewport = { width: 1480, height: 940 }
const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gitpane-switch-'))
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function edgePath() {
  const found = [
    process.env.EDGE_PATH,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ].filter(Boolean).find((candidate) => fs.existsSync(candidate))
  if (!found) throw new Error('Edge/Chrome not found; set EDGE_PATH.')
  return found
}

async function startVite() {
  const vite = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js')
  const child = spawn(process.execPath, [vite, '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  })
  let output = ''
  child.stdout.on('data', (chunk) => { output += String(chunk) })
  child.stderr.on('data', (chunk) => { output += String(chunk) })
  const started = Date.now()
  while (Date.now() - started < 20_000) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/`)
      if (response.ok) return child
    } catch {}
    await delay(150)
  }
  child.kill()
  throw new Error('vite did not start\n' + output)
}

async function startBrowser() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'gitpane-switch-profile-'))
  const child = spawn(edgePath(), [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-background-networking',
    '--disable-default-apps',
    '--disable-sync',
    '--mute-audio',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    `--window-size=${viewport.width},${viewport.height}`,
    'about:blank',
  ], { stdio: 'ignore', windowsHide: true })
  const activePort = path.join(profile, 'DevToolsActivePort')
  const started = Date.now()
  while (Date.now() - started < 20_000) {
    if (fs.existsSync(activePort)) {
      const lines = fs.readFileSync(activePort, 'utf8').trim().split(/\r?\n/)
      if (lines[0]) return { child, profile, port: Number(lines[0]) }
    }
    await delay(120)
  }
  child.kill()
  throw new Error('browser did not start')
}

async function connect(portNumber) {
  const list = await (await fetch(`http://127.0.0.1:${portNumber}/json/list`)).json()
  const page = list.find((item) => item.type === 'page')
  if (!page) throw new Error('no page target')
  const socket = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true })
    socket.addEventListener('error', reject, { once: true })
  })
  let sequence = 0
  const pending = new Map()
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(String(event.data))
    if (!message.id) return
    const entry = pending.get(message.id)
    if (!entry) return
    pending.delete(message.id)
    if (message.error) entry.reject(new Error(JSON.stringify(message.error)))
    else entry.resolve(message.result)
  })
  return {
    socket,
    send(method, params = {}) {
      const id = ++sequence
      socket.send(JSON.stringify({ id, method, params }))
      return new Promise((resolve, reject) => pending.set(id, { resolve, reject }))
    },
  }
}

async function evaluate(send, expression) {
  const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text || 'eval failed')
  return result.result?.value
}

async function waitFor(send, expression, timeout = 8000) {
  const started = Date.now()
  while (Date.now() - started < timeout) {
    if (await evaluate(send, expression)) return
    await delay(30)
  }
  throw new Error('timeout: ' + expression)
}

async function capture(send, name, clip) {
  const shot = await send('Page.captureScreenshot', {
    format: 'png',
    fromSurface: true,
    ...(clip ? { clip: { ...clip, scale: 1 } } : {}),
  })
  const file = path.join(outDir, `${name}.png`)
  fs.writeFileSync(file, Buffer.from(shot.data, 'base64'))
  return file
}

async function main() {
  const vite = await startVite()
  const browser = await startBrowser()
  const client = await connect(browser.port)
  const { send } = client
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', {
    width: viewport.width,
    height: viewport.height,
    deviceScaleFactor: 1,
    mobile: false,
  })
  try {
    await send('Page.navigate', {
      url: `http://127.0.0.1:${port}/?fixture=1&theme=neutral&mode=light&slow=800&long=1`,
    })
    await waitFor(send, "document.readyState === 'complete'")
    await waitFor(send, "Boolean(document.querySelector('.gp-file-row'))")
    await waitFor(send, "document.fonts.status === 'loaded'")
    await delay(20)
    await evaluate(send, "document.querySelector('.gp-file-row').click()")
    await waitFor(send, "Boolean(document.querySelector('.gp-diff-code'))")
    await delay(120)

    const clip = await evaluate(send, `(() => {
      const node = document.querySelector('.gp-detail')
      const r = node.getBoundingClientRect()
      return { x: r.x, y: r.y, width: r.width, height: r.height }
    })()`)
    const files = await evaluate(send, `[...document.querySelectorAll('.gp-repo')].map((row) => ({
      name: (row.querySelector('.gp-repo-name')?.textContent || '').trim(),
      active: row.classList.contains('is-active'),
    }))`)

    const before = await capture(send, '00-before', clip)
    await evaluate(send, "document.querySelectorAll('.gp-repo')[1].click()")
    const frames = []
    for (let index = 0; index < 12; index += 1) {
      await delay(35)
      frames.push(await capture(send, String(index + 1).padStart(2, '0'), clip))
    }
    const states = await evaluate(send, `({
      repo: (document.querySelector('.gp-repo-title-line h1')?.textContent || '').trim(),
      content: Boolean(document.querySelector('.gp-content')),
      main: Boolean(document.querySelector('.gp-content-main')),
      detail: Boolean(document.querySelector('.gp-detail')),
      detailEmpty: Boolean(document.querySelector('.gp-detail-empty')),
      skeleton: Boolean(document.querySelector('.gp-skeleton')),
      diffSkeleton: Boolean(document.querySelector('.gp-diff-skeleton')),
      rows: document.querySelectorAll('.gp-file-row').length,
      title: (document.querySelector('.gp-diff-title h3')?.textContent || '').trim(),
    })`)
    console.log(JSON.stringify({ outDir, files, clip, before, frames, states }, null, 2))
  } finally {
    client.socket.close()
    spawn('taskkill', ['/pid', String(browser.child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
    vite.kill()
    await delay(500)
    try { fs.rmSync(browser.profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }) } catch {}
  }
}

main().catch((error) => { console.error(error); process.exit(1) })
