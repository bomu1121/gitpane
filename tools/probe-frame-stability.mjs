import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'

const root = path.resolve(import.meta.dirname, '..')
const port = 3934
const viewport = { width: 1480, height: 940 }
const yebianRoot = process.env.YEBIAN_ROOT || 'D:\\Develop\\yebian'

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
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'gitpane-probe-'))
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
    await delay(60)
  }
  throw new Error('timeout: ' + expression)
}

function hostCss() {
  return ['shell.css', 'themes.css']
    .map((name) => fs.readFileSync(path.join(yebianRoot, 'src', 'styles', name), 'utf8'))
    .join('\n')
}

const HOST_THEME_VARS = [
  '--blue', '--gold', '--gold-soft', '--gold-line', '--warning-ink', '--green', '--red',
  '--serif', '--mono', '--scrollbar-thumb', '--scrollbar-thumb-hover', '--shell-canvas',
  '--shell-sidebar-bg', '--shell-rail-bg', '--shell-surface', '--shell-ink', '--shell-ink-2',
  '--shell-ink-3', '--shell-border', '--shell-border-light', '--shell-border-strong',
  '--shell-hover', '--shell-pressed', '--shell-selected', '--sans', '--shell-font',
]

async function applyTheme(send) {
  const payload = JSON.stringify({ css: hostCss(), theme: 'neutral', mode: 'light', vars: HOST_THEME_VARS })
  await evaluate(send, `(() => {
    const { css, theme, mode, vars } = ${payload}
    let style = document.getElementById('host-theme')
    if (!style) { style = document.createElement('style'); style.id = 'host-theme'; document.head.appendChild(style) }
    style.textContent = css
    const rootEl = document.documentElement
    rootEl.dataset.theme = theme
    rootEl.dataset.mode = mode
    rootEl.style.colorScheme = mode
    const cs = getComputedStyle(rootEl)
    const tokens = {}
    for (const name of vars) { const value = cs.getPropertyValue(name).trim(); if (value) tokens[name] = value }
    window.postMessage({ type: 'pane:theme', theme, mode, tokens }, '*')
  })()`)
}

const startProbe = `(() => {
  const rect = (node) => {
    if (!node) return null
    const r = node.getBoundingClientRect()
    return { x: Math.round(r.x * 10) / 10, y: Math.round(r.y * 10) / 10, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 }
  }
  const scroll = (node) => node ? { cw: node.clientWidth, ch: node.clientHeight, sw: node.scrollWidth, sh: node.scrollHeight } : null
  const tabs = [...document.querySelectorAll('.gp-tabs > button')]
  window.__probe = { samples: [], running: true }
  const snap = () => {
    if (!window.__probe.running) return
    const statusItems = [...document.querySelectorAll('.gp-statusbar > span')].map((node) => {
      const r = node.getBoundingClientRect()
      return { cls: node.className, x: Math.round(r.x * 10) / 10, w: Math.round(r.width * 10) / 10, text: node.textContent.trim() }
    })
    window.__probe.samples.push({
      t: Math.round(performance.now()),
      content: rect(document.querySelector('.gp-content')),
      main: rect(document.querySelector('.gp-content-main')),
      detail: rect(document.querySelector('.gp-detail')),
      firstFile: rect(document.querySelector('.gp-file-row')),
      commitBox: rect(document.querySelector('.gp-commit-box')),
      statusbar: rect(document.querySelector('.gp-statusbar')),
      tabWidths: tabs.map((node) => Math.round(node.getBoundingClientRect().width * 10) / 10),
      badge: rect(document.querySelector('.gp-tab-count')),
      changesScroll: scroll(document.querySelector('.gp-changes-scroll')),
      diffCode: scroll(document.querySelector('.gp-diff-code')),
      diffSkeleton: Boolean(document.querySelector('.gp-diff-skeleton')),
      diffTitle: (document.querySelector('.gp-diff-title h3')?.textContent || '').trim(),
      detailEmpty: Boolean(document.querySelector('.gp-detail-empty')),
      detailCount: document.querySelectorAll('.gp-detail').length,
      rows: document.querySelectorAll('.gp-file-row').length,
      title: (document.querySelector('.gp-repo-title-line h1')?.textContent || '').trim(),
      statusItems,
    })
    requestAnimationFrame(snap)
  }
  requestAnimationFrame(snap)
})()`

async function runScenario(send, name, action) {
  await evaluate(send, startProbe)
  await delay(160)
  const before = await evaluate(send, 'window.__probe.samples.length')
  await evaluate(send, action)
  await delay(900)
  const samples = await evaluate(send, '(() => { window.__probe.running = false; return window.__probe.samples })()')
  const slice = samples.slice(Math.max(0, before - 2))
  const rectKeys = ['content', 'main', 'detail', 'firstFile', 'commitBox', 'statusbar', 'badge']
  const report = { name, frames: slice.length, jumps: {} }
  for (const key of rectKeys) {
    const values = []
    for (const sample of slice) {
      const v = sample[key]
      const text = v ? `${v.x},${v.y},${v.w},${v.h}` : 'null'
      if (!values.length || values[values.length - 1].text !== text) values.push({ text, t: sample.t })
    }
    report.jumps[key] = values
  }
  const tabSets = []
  for (const sample of slice) {
    const text = sample.tabWidths.join('|')
    if (!tabSets.length || tabSets[tabSets.length - 1].text !== text) tabSets.push({ text, t: sample.t })
  }
  report.jumps.tabs = tabSets
  const scrollSets = []
  for (const sample of slice) {
    const a = sample.changesScroll
    const b = sample.diffCode
    const text = `${a ? a.cw + '/' + a.sw : '-'} ${b ? b.cw + '/' + b.sw : '-'}`
    if (!scrollSets.length || scrollSets[scrollSets.length - 1].text !== text) scrollSets.push({ text, t: sample.t })
  }
  report.jumps.scroll = scrollSets
  const statusSets = []
  for (const sample of slice) {
    const text = sample.statusItems.map((item) => `${item.cls}:${item.x}/${item.w}`).join(' ')
    if (!statusSets.length || statusSets[statusSets.length - 1].text !== text) statusSets.push({ text, t: sample.t })
  }
  report.jumps.status = statusSets
  const titleSets = []
  for (const sample of slice) {
    const text = `${sample.diffTitle || '-'}${sample.detailEmpty ? ' (empty)' : ''}${sample.detailCount > 1 ? ' x' + sample.detailCount : ''}`
    if (!titleSets.length || titleSets[titleSets.length - 1].text !== text) titleSets.push({ text, t: sample.t })
  }
  report.jumps.detailState = titleSets
  report.skeletonFrames = slice.filter((sample) => sample.diffSkeleton).length
  report.final = slice[slice.length - 1]
  return report
}

async function main() {
  const vite = await startVite()
  const browser = await startBrowser()
  const client = await connect(browser.port)
  const { send } = client
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: viewport.width, height: viewport.height, deviceScaleFactor: 1, mobile: false })
  try {
    await send('Page.navigate', { url: `http://127.0.0.1:${port}/?fixture=1&theme=neutral&mode=light&slow=60&long=1` })
    await waitFor(send, "document.readyState === 'complete'")
    await waitFor(send, "Boolean(document.querySelector('.gp-file-row'))")
    await waitFor(send, "document.fonts.status === 'loaded'")
    await applyTheme(send)
    await delay(320)

    const reports = []
    reports.push(await runScenario(send, 'open-first', "document.querySelector('.gp-file-row').click()"))
    reports.push(await runScenario(send, 'open-working', "document.querySelectorAll('.gp-file-row')[3].click()"))
    reports.push(await runScenario(send, 'stage-active', "document.querySelector('.gp-file-row.is-active .gp-row-action')?.click()"))
    reports.push(await runScenario(send, 'unstage-active', "document.querySelector('.gp-file-row.is-active .gp-row-action')?.click()"))
    reports.push(await runScenario(send, 'stage-all', "[...document.querySelectorAll('.gp-change-group')].find((group) => group.querySelector('.gp-group-toggle')?.textContent.includes('更改'))?.querySelector('.gp-row-action.is-group')?.click()"))
    reports.push(await runScenario(send, 'unstage-all', "document.querySelector('.gp-change-group .gp-row-action.is-group')?.click()"))
    reports.push(await runScenario(send, 'commit-flow', `(async () => {
      document.querySelectorAll('.gp-tabs > button')[0]?.click()
      await new Promise((resolve) => setTimeout(resolve, 100))
      document.querySelector('.gp-file-row')?.click()
      await new Promise((resolve) => setTimeout(resolve, 140))
      document.querySelector('.gp-file-row.is-active .gp-row-action')?.click()
      await new Promise((resolve) => setTimeout(resolve, 240))
      const box = document.querySelector('.gp-commit-box textarea')
      if (box) {
        const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set
        setter.call(box, 'probe: stable layout')
        box.dispatchEvent(new Event('input', { bubbles: true }))
      }
      await new Promise((resolve) => setTimeout(resolve, 40))
      document.querySelector('.gp-commit-button')?.click()
    })()`))
    reports.push(await runScenario(send, 'history-after-commit', `(async () => {
      document.querySelectorAll('.gp-tabs > button')[1]?.click()
      await new Promise((resolve) => setTimeout(resolve, 180))
      document.querySelector('.gp-commit-row')?.click()
    })()`))
    for (const report of reports) {
      console.log(JSON.stringify({
        name: report.name,
        frames: report.frames,
        skeletonFrames: report.skeletonFrames,
        jumps: report.jumps,
        final: {
          rows: report.final.rows,
          title: report.final.title,
          diffTitle: report.final.diffTitle,
          detailEmpty: report.final.detailEmpty,
          detailCount: report.final.detailCount,
          statusItems: report.final.statusItems,
        },
      }))
    }
  } finally {
    client.socket.close()
    spawn('taskkill', ['/pid', String(browser.child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
    vite.kill()
    await delay(600)
    try { fs.rmSync(browser.profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }) } catch {}
  }
}

main().catch((error) => { console.error(error); process.exit(1) })
