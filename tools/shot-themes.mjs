import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'

const root = path.resolve(import.meta.dirname, '..')
const shots = path.join(root, 'shots', 'headless')
const port = 3933
const viewport = { width: 1480, height: 940 }

const yebianRoot = process.env.YEBIAN_ROOT || 'D:\\Develop\\yebian'
const hostCssFiles = ['shell.css', 'themes.css']

function readHostCss() {
  const parts = hostCssFiles.map((name) => {
    const file = path.join(yebianRoot, 'src', 'styles', name)
    if (!fs.existsSync(file)) {
      throw new Error(
        'Host theme source missing: ' + file + '. Point YEBIAN_ROOT at the notes checkout; ' +
          'the headless run must not fall back to a local palette.',
      )
    }
    return fs.readFileSync(file, 'utf8')
  })
  return parts.join('\n')
}

function guardPaletteDuplication() {
  const source = fs.readFileSync(path.join(root, 'src', 'styles.css'), 'utf8')
  const usages = source
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('--gp-'))
    .join('\n')
    .match(/var\(--(paper|surface|rail|ink|ink-2|ink-3|line|line-2|blue|gold|gold-soft|gold-line|warning-ink|green|red)\b/g)
  if (usages) {
    throw new Error('styles.css still reads host-owned variables directly: ' + [...new Set(usages)].join(', '))
  }
}

const HOST_THEME_VARS = [
  '--blue',
  '--gold',
  '--gold-soft',
  '--gold-line',
  '--warning-ink',
  '--green',
  '--red',
  '--serif',
  '--mono',
  '--scrollbar-thumb',
  '--scrollbar-thumb-hover',
  '--shell-canvas',
  '--shell-sidebar-bg',
  '--shell-rail-bg',
  '--shell-surface',
  '--shell-ink',
  '--shell-ink-2',
  '--shell-ink-3',
  '--shell-border',
  '--shell-border-light',
  '--shell-border-strong',
  '--shell-hover',
  '--shell-pressed',
  '--shell-selected',
  '--sans',
  '--shell-font',
]

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function waitForHttp(url, timeout = 20_000) {
  const started = Date.now()
  while (Date.now() - started < timeout) {
    try {
      const response = await fetch(url)
      if (response.ok) return
    } catch {
      // Vite is still starting.
    }
    await delay(150)
  }
  throw new Error(`Timed out waiting for ${url}`)
}

function edgePath() {
  const candidates = [
    process.env.EDGE_PATH,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ].filter(Boolean)
  const found = candidates.find((candidate) => fs.existsSync(candidate))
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
  child.stdout.on('data', (chunk) => {
    output += String(chunk)
  })
  child.stderr.on('data', (chunk) => {
    output += String(chunk)
  })
  try {
    await waitForHttp(`http://127.0.0.1:${port}/`)
  } catch (error) {
    child.kill()
    throw new Error(`${error.message}\n${output}`)
  }
  return child
}

async function startBrowser() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'gitpane-headless-'))
  const child = spawn(edgePath(), [
    '--headless=new',
    '--disable-gpu',
    '--disable-features=OverlayScrollbar',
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
      const text = fs.readFileSync(activePort, 'utf8').trim().split(/\r?\n/)
      if (text[0]) return { child, profile, port: Number(text[0]) }
    }
    await delay(120)
  }
  child.kill()
  throw new Error('Timed out waiting for the headless browser.')
}

async function connect(portNumber) {
  const list = await (await fetch(`http://127.0.0.1:${portNumber}/json/list`)).json()
  const page = list.find((item) => item.type === 'page')
  if (!page) throw new Error('No page target in the headless browser.')
  const socket = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true })
    socket.addEventListener('error', reject, { once: true })
  })
  let sequence = 0
  const pending = new Map()
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(String(event.data))
    if (message.method === 'Runtime.exceptionThrown') {
      const details = message.params?.exceptionDetails || {}
      const text = details.exception?.description || details.text || 'unknown exception'
      console.log('PAGE EXCEPTION ' + String(text).slice(0, 2000))
    }
    if (message.method === 'Runtime.consoleAPICalled' && message.params?.type === 'error') {
      const text = (message.params.args || [])
        .map((arg) => arg.value || arg.description || '')
        .join(' ')
      console.log('PAGE CONSOLE ' + String(text).slice(0, 2000))
    }
    if (!message.id) return
    const entry = pending.get(message.id)
    if (!entry) return
    pending.delete(message.id)
    if (message.error) entry.reject(new Error(JSON.stringify(message.error)))
    else entry.resolve(message.result)
  })
  function send(method, params = {}) {
    const id = ++sequence
    socket.send(JSON.stringify({ id, method, params }))
    return new Promise((resolve, reject) => pending.set(id, { resolve, reject }))
  }
  return { socket, send }
}

async function evaluate(send, expression) {
  const result = await send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  })
  if (result.exceptionDetails) {
    const detail = result.exceptionDetails.exception?.description || result.exceptionDetails.text || 'Page evaluation failed'
    throw new Error(detail)
  }
  return result.result?.value
}

async function waitFor(send, expression, timeout = 8_000) {
  const started = Date.now()
  while (Date.now() - started < timeout) {
    const value = await evaluate(send, expression)
    if (value) return
    await delay(80)
  }
  throw new Error(`Timed out waiting for: ${expression}`)
}

async function applyHostTheme(send, hostCss, theme, mode, extraTokens = null) {
  const payload = JSON.stringify({ css: hostCss, theme, mode, vars: HOST_THEME_VARS, extraTokens })
  return evaluate(send, `(() => {
    const { css, theme, mode, vars, extraTokens } = ${payload}
    let style = document.getElementById('host-theme')
    if (!style) {
      style = document.createElement('style')
      style.id = 'host-theme'
      document.head.appendChild(style)
    }
    style.textContent = css
    const rootEl = document.documentElement
    for (const name of vars) rootEl.style.removeProperty(name)
    rootEl.dataset.theme = theme
    rootEl.dataset.mode = mode
    rootEl.style.colorScheme = mode
    const cs = getComputedStyle(rootEl)
    const tokens = {}
    for (const name of vars) {
      const value = cs.getPropertyValue(name).trim()
      if (value) tokens[name] = value
    }
    Object.assign(tokens, extraTokens || {})
    window.postMessage({ type: 'pane:theme', theme, mode, tokens }, '*')
    return Object.keys(tokens).length
  })()`)
}
const scenarios = [
  { name: 'neutral-light-changes', theme: 'neutral', mode: 'light' },
  { name: 'neutral-dark-changes', theme: 'neutral', mode: 'dark' },
  { name: 'warm-light-changes', theme: 'warm', mode: 'light' },
  { name: 'warm-dark-changes', theme: 'warm', mode: 'dark' },
  { name: 'graphite-light-changes', theme: 'graphite', mode: 'light' },
  { name: 'graphite-dark-changes', theme: 'graphite', mode: 'dark' },
  { name: 'noblue-light-changes', theme: 'noblue', mode: 'light' },
  { name: 'noblue-dark-changes', theme: 'noblue', mode: 'dark' },
  {
    name: 'warm-dark-history',
    theme: 'warm',
    mode: 'dark',
    action: "document.querySelectorAll('.gp-tabs button')[1].click()",
  },
  {
    name: 'graphite-dark-commit',
    theme: 'graphite',
    mode: 'dark',
    action: [
      "document.querySelectorAll('.gp-tabs button')[1].click()",
      "new Promise((resolve) => setTimeout(() => { document.querySelector('.gp-commit-row').click(); resolve() }, 160))",
    ].join(';'),
  },
  {
    name: 'neutral-light-diff',
    theme: 'neutral',
    mode: 'light',
    action: "document.querySelector('.gp-file-row').click()",
  },
  {
    name: 'neutral-light-history-full-width',
    theme: 'neutral',
    mode: 'light',
    action: `(async () => {
      const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
      document.querySelector('.gp-file-row').click()
      await wait(320)
      document.querySelectorAll('.gp-tabs button')[1].click()
      await wait(520)
      const rect = (node) => {
        if (!node) return null
        const box = node.getBoundingClientRect()
        return [Math.round(box.x), Math.round(box.y), Math.round(box.width), Math.round(box.height)]
      }
      window.__historyProbe = {
        content: rect(document.querySelector('.gp-content')),
        main: rect(document.querySelector('.gp-content-main')),
        detail: rect(document.querySelector('.gp-detail')),
        placeholder: Boolean(document.querySelector('.gp-detail-empty')),
        split: Boolean(document.querySelector('.gp-content.is-split')),
        rows: document.querySelectorAll('.gp-commit-row').length,
        tab: (document.querySelector('.gp-tabs button.is-active')?.textContent || '').trim(),
      }
    })()`,
  },
  {
    name: 'neutral-light-split-diff',
    theme: 'neutral',
    mode: 'light',
    action: "document.querySelector('.gp-file-row').click()",
  },
  {
    name: 'neutral-dark-split-diff',
    theme: 'neutral',
    mode: 'dark',
    action: "document.querySelector('.gp-file-row').click()",
  },
  {
    name: 'neutral-light-long-diff-line',
    theme: 'neutral',
    mode: 'light',
    action: `(async () => {
      document.querySelector('.gp-file-row').click()
      await new Promise((resolve) => setTimeout(resolve, 280))
      const code = document.querySelector('.gp-diff-code')
      const text = document.querySelector('.gp-diff-cell.is-add .gp-diff-text')
      if (!code || !text) return
      text.textContent = 'export const veryLongLine = "' + '长行横向滚动验证'.repeat(48) + '";'
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      const row = document.querySelector('.gp-diff-row')
      const cells = row ? [...row.children] : []
      const pane = code.getBoundingClientRect()
      const before = {
        clientWidth: code.clientWidth,
        scrollWidth: code.scrollWidth,
        overflowX: getComputedStyle(code).overflowX,
        leftWidth: cells[0] ? Math.round(cells[0].getBoundingClientRect().width) : 0,
        rightWidth: cells[1] ? Math.round(cells[1].getBoundingClientRect().width) : 0,
        textWidth: Math.round(text.getBoundingClientRect().width),
      }
      code.scrollLeft = code.scrollWidth
      await new Promise((resolve) => requestAnimationFrame(resolve))
      window.__longLineProbe = {
        ...before,
        scrollLeft: code.scrollLeft,
        tailOverflow: Math.round(text.getBoundingClientRect().right - pane.right),
      }
    })()`,
  },
  {
    name: 'neutral-light-branch-switch',
    theme: 'neutral',
    mode: 'light',
    action: `(async () => {
      const chip = document.querySelector('.gp-branch-chip')
      if (!chip) return
      chip.click()
      await new Promise((resolve) => setTimeout(resolve, 320))
      const readRows = () =>
        [...document.querySelectorAll('.gp-branch-row')].map((row) => ({
          label: (row.querySelector('.gp-branch-name')?.textContent || '').trim(),
          detail: (row.querySelector('.gp-branch-detail')?.textContent || '').trim(),
        }))
      const groupsBefore = [...document.querySelectorAll('.gp-branch-group')].map((row) => ({
        label: (row.textContent || '').trim(),
        expanded: row.getAttribute('aria-expanded') === 'true',
      }))
      const collapsedRows = readRows().length
      const remoteGroup = [...document.querySelectorAll('.gp-branch-group')].find((row) =>
        (row.textContent || '').includes('远程'),
      )
      remoteGroup?.click()
      await new Promise((resolve) => setTimeout(resolve, 120))
      const rows = [...document.querySelectorAll('.gp-branch-row')]
      const items = readRows()
      const expandedRows = items.length
      const target = rows.find((row) => (row.querySelector('.gp-branch-name')?.textContent || '').trim() === 'develop')
      target?.click()
      await new Promise((resolve) => setTimeout(resolve, 80))
      const confirm = [...document.querySelectorAll('.gp-dialog-foot .gp-button')].find((button) =>
        (button.textContent || '').includes('确定'),
      )
      confirm?.click()
      await new Promise((resolve) => setTimeout(resolve, 900))
      window.__branchProbe = {
        items,
        groupsBefore,
        collapsedRows,
        expandedRows,
        chip: (document.querySelector('.gp-branch-label')?.textContent || '').trim(),
        toast: (document.querySelector('.gp-toast')?.textContent || '').trim(),
        pickerOpen: Boolean(document.querySelector('.gp-dialog')),
      }
    })()`,
  },
  {
    name: 'neutral-light-expanded-fold',
    theme: 'neutral',
    mode: 'light',
    action: `(async () => {
      document.querySelector('.gp-file-row').click()
      await new Promise((resolve) => setTimeout(resolve, 220))
      const folds = [...document.querySelectorAll('.gp-diff-fold')]
      folds[1]?.click()
    })()`,
  },
  {
    name: 'neutral-light-resizable-split',
    theme: 'neutral',
    mode: 'light',
    action: `(async () => {
      document.querySelector('.gp-file-row').click()
      await new Promise((resolve) => setTimeout(resolve, 260))
      const handle = document.querySelector('.gp-split-handle')
      const main = document.querySelector('.gp-content-main')
      if (!handle || !main) return
      const before = main.getBoundingClientRect().width
      const rect = handle.getBoundingClientRect()
      const base = { bubbles: true, button: 0, pointerId: 41, isPrimary: true }
      handle.dispatchEvent(new PointerEvent('pointerdown', { ...base, clientX: rect.left + 3 }))
      handle.dispatchEvent(new PointerEvent('pointermove', { ...base, clientX: rect.left + 123 }))
      handle.dispatchEvent(new PointerEvent('pointerup', { ...base, clientX: rect.left + 123 }))
      await new Promise((resolve) => setTimeout(resolve, 180))
      window.__splitProbe = {
        before: Math.round(before),
        after: Math.round(main.getBoundingClientRect().width),
        aria: Number(handle.getAttribute('aria-valuenow')),
      }
      localStorage.setItem('gitpane.listWidth', '380')
    })()`,
  },
  {
    name: 'neutral-light-empty-detail',
    theme: 'neutral',
    mode: 'light',
    action: `(async () => {
      document.querySelector('.gp-file-row').click()
      await new Promise((resolve) => setTimeout(resolve, 180))
      document.querySelector('.gp-diff .gp-icon-button')?.click()
    })()`,
  },
  {
    name: 'neutral-light-pull',
    theme: 'neutral',
    mode: 'light',
    action: `(async () => {
      document.querySelector('.gp-pull-toggle')?.click()
      await new Promise((resolve) => setTimeout(resolve, 40))
      ;[...document.querySelectorAll('.gp-pull-menu button')].find((button) => button.textContent.includes('拉取自'))?.click()
    })()`,
  },
  {
    name: 'neutral-light-pull-menu',
    theme: 'neutral',
    mode: 'light',
    action: "document.querySelector('.gp-pull-toggle')?.click()",
  },
  {
    name: 'neutral-light-more-menu',
    theme: 'neutral',
    mode: 'light',
    action: "document.querySelector('.gp-title-actions [aria-label=\"更多 Git 操作\"]')?.click()",
  },
  {
    name: 'neutral-light-more-pullpush',
    theme: 'neutral',
    mode: 'light',
    waitAfter: 420,
    action: `(async () => {
      document.querySelector('.gp-title-actions [aria-label="更多 Git 操作"]')?.click()
      await new Promise((resolve) => setTimeout(resolve, 60))
      const row = [...document.querySelectorAll('.gp-menu-subrow > .gp-menu-item')]
        .find((node) => node.textContent.includes('拉取，推送'))
      row?.click()
    })()`,
  },
  {
    name: 'live-theme-switch',
    theme: 'neutral',
    mode: 'light',
    switchTo: { theme: 'graphite', mode: 'dark' },
  },
  {
    name: 'neutral-light-file-icons',
    theme: 'neutral',
    mode: 'light',
    waitAfter: 0,
    action: `(async () => {
      const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
      document.querySelector('.gp-file-row')?.click()
      await sleep(320)
      const rows = [...document.querySelectorAll('.gp-file-row')].map((row) => {
        const icon = row.querySelector('.gp-seti')
        const name = row.querySelector('.gp-file-name')?.textContent || ''
        return {
          name,
          char: icon?.dataset.char || '',
          font: icon ? getComputedStyle(icon).fontFamily : '',
          width: icon ? getComputedStyle(icon).width : '',
          color: icon ? getComputedStyle(icon).color : '',
          meta: (row.querySelector('.gp-file-meta')?.textContent || '').replace(/\\s+/g, ' ').trim(),
        }
      })
      window.__switchSamples = {
        rows,
        header: (document.querySelector('.gp-diff-title h3')?.textContent || '').trim(),
        headerIcon: Boolean(document.querySelector('.gp-diff-title h3 .gp-seti')),
        headerChar: document.querySelector('.gp-diff-title h3 .gp-seti')?.dataset.char || '',
        fontStatus: document.fonts.status,
      }
    })()`,
  },
  {
    name: 'interaction-contract',
    theme: 'neutral',
    mode: 'light',
    waitAfter: 0,
    action: `(async () => {
      const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
      const press = (element, key) => element.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
      const activeLabel = () => (document.querySelector('.gp-menu-item.is-active > span')?.textContent || '').trim()
      const box = (element) => {
        if (!element) return null
        const rect = element.getBoundingClientRect()
        const style = getComputedStyle(element)
        return {
          height: Math.round(rect.height * 100) / 100,
          width: Math.round(rect.width * 100) / 100,
          fontSize: style.fontSize,
          paddingTop: style.paddingTop,
          paddingBottom: style.paddingBottom,
          paddingLeft: style.paddingLeft,
          paddingRight: style.paddingRight,
          marginTop: style.marginTop,
          marginBottom: style.marginBottom,
        }
      }
      const report = {}
      report.fileRow = box(document.querySelector('.gp-file-row'))
      report.groupHead = box(document.querySelector('.gp-group-head'))
      document.querySelectorAll('.gp-tabs > button')[1]?.click()
      await sleep(320)
      report.commitRow = box(document.querySelector('.gp-commit-row'))
      document.querySelectorAll('.gp-tabs > button')[0]?.click()
      await sleep(220)

      document.querySelector('.gp-title-actions [aria-label="更多 Git 操作"]')?.click()
      await sleep(80)
      const menu = document.querySelector('.gp-menu:not(.is-sub)')
      const list = menu?.querySelector('.gp-menu-list')
      report.menu = box(menu)
      report.menuItem = box(menu?.querySelector('.gp-menu-item'))
      report.menuSeparator = box(menu?.querySelector('.gp-menu-sep'))
      report.menuList = box(list)
      report.focusedOnOpen = document.activeElement === list
      report.firstLabel = (menu?.querySelector('.gp-menu-item > span')?.textContent || '').trim()
      if (list) {
        press(list, 'End')
        await sleep(30)
        report.endLabel = activeLabel()
        press(list, 'Home')
        await sleep(30)
        report.homeLabel = activeLabel()
        press(list, 'ArrowDown')
        await sleep(30)
        report.arrowDownLabel = activeLabel()
        press(list, '分')
        await sleep(30)
        report.typeaheadLabel = activeLabel()
        press(list, 'ArrowRight')
        await sleep(80)
        const submenuList = document.querySelector('.gp-menu.is-sub .gp-menu-list')
        report.submenuOpen = Boolean(document.querySelector('.gp-menu.is-sub'))
        report.submenuFocused = Boolean(submenuList) && document.activeElement === submenuList
        if (submenuList) {
          press(submenuList, 'ArrowLeft')
          await sleep(60)
        }
        report.submenuClosedByLeft = !document.querySelector('.gp-menu.is-sub')
        report.parentRefocused = document.activeElement === list
        press(list, 'Escape')
        await sleep(50)
        report.escapeClosed = !document.querySelector('.gp-menu')
      }

      document.querySelector('.gp-title-actions [aria-label="更多 Git 操作"]')?.click()
      await sleep(80)
      const checkoutRow = [...document.querySelectorAll('.gp-menu:not(.is-sub) .gp-menu-item')]
        .find((node) => node.textContent.includes('签出到'))
      checkoutRow?.click()
      await sleep(320)
      const dialog = document.querySelector('.gp-dialog[aria-label="签出到"]')
      const input = dialog?.querySelector('input')
      report.dialogOpen = Boolean(dialog)
      report.dialogSelectedFirst = Boolean(dialog?.querySelector('.gp-branch-row.is-selected'))
      report.branchRow = box(dialog?.querySelector('.gp-branch-row'))
      report.branchRows = [...(dialog?.querySelectorAll('.gp-branch-row') || [])].map((node) => node.dataset.value)
      if (input) {
        press(input, 'ArrowDown')
        await sleep(50)
        report.selectedAfterDown = dialog?.querySelector('.gp-branch-row.is-selected')?.dataset.value || ''
        press(input, 'Enter')
        await sleep(320)
      }
      report.dialogClosedByEnter = !document.querySelector('.gp-dialog[aria-label="签出到"]')
      window.__switchSamples = report
      return report
    })()`,
  },
  {
    name: 'neutral-light-branch-picker',
    theme: 'neutral',
    mode: 'light',
    action: `(async () => {
      document.querySelector('.gp-title-actions [aria-label="更多 Git 操作"]')?.click()
      await new Promise((resolve) => setTimeout(resolve, 60))
      const row = [...document.querySelectorAll('.gp-menu:not(.is-sub) .gp-menu-item')]
        .find((node) => node.textContent.includes('签出到'))
      row?.click()
      await new Promise((resolve) => setTimeout(resolve, 260))
    })()`,
  },
  {
    name: 'neutral-light-branch-stable',
    theme: 'neutral',
    mode: 'light',
    query: '&manyBranches=1',
    action: `(async () => {
      const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
      const raf = () => new Promise((resolve) => requestAnimationFrame(() => resolve()))
      const chip = document.querySelector('.gp-branch-chip')
      if (!chip) return
      chip.click()
      await wait(80)
      const dialog = document.querySelector('.gp-dialog[aria-label="切换分支"]')
      const list = dialog?.querySelector('.gp-branch-list')
      const input = dialog?.querySelector('.gp-search input')
      const body = dialog?.querySelector('.gp-dialog-body')
      if (!dialog || !list || !input) return
      const box = (node) => {
        const rect = node.getBoundingClientRect()
        return [rect.x, rect.y, rect.width, rect.height].map((value) => Math.round(value * 100) / 100)
      }
      const sample = (tag) => {
        const row = list.querySelector('.gp-branch-row')
        return {
          tag,
          dialog: box(dialog),
          list: box(list),
          rowWidth: row ? Math.round(row.getBoundingClientRect().width * 100) / 100 : 0,
          rows: list.querySelectorAll('.gp-branch-row').length,
          scrollHeight: list.scrollHeight,
          clientHeight: list.clientHeight,
          bodyScrollTop: body?.scrollTop || 0,
          pageScrollTop: document.documentElement.scrollTop,
        }
      }
      const samples = [sample('open')]
      setNativeValue(input, 'topic')
      await raf()
      await raf()
      await wait(40)
      samples.push(sample('filtered'))
      setNativeValue(input, '')
      await raf()
      await raf()
      await wait(40)
      samples.push(sample('cleared'))
      const remote = [...dialog.querySelectorAll('.gp-branch-group')].find((node) =>
        (node.textContent || '').includes('远程'),
      )
      remote?.click()
      await raf()
      await raf()
      await wait(160)
      samples.push(sample('expanded'))
      const visibleRows = [...list.querySelectorAll('.gp-branch-row')].map((row) => row.dataset.value || '')
      const expectedSelected = visibleRows[24] || ''
      for (let index = 0; index < 24; index += 1) {
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
        await raf()
      }
      await wait(40)
      const selectedRow = list.querySelector('.gp-branch-row.is-selected')
      const rowRect = selectedRow?.getBoundingClientRect()
      const listRect = list.getBoundingClientRect()
      const header = selectedRow?.closest('.gp-branch-section')?.querySelector('.gp-branch-group')
      const keyboard = {
        dialog: box(dialog),
        expectedSelected,
        selected: selectedRow?.dataset.value || '',
        scrollTop: list.scrollTop,
        visibleTop: rowRect ? rowRect.top >= listRect.top + (header?.offsetHeight || 0) - 0.5 : false,
        visibleBottom: rowRect ? rowRect.bottom <= listRect.bottom + 0.5 : false,
        bodyScrollTop: body?.scrollTop || 0,
        pageScrollTop: document.documentElement.scrollTop,
      }
      remote?.click()
      await raf()
      await raf()
      await wait(160)
      samples.push(sample('collapsed'))
      window.__branchStability = { samples, keyboard }
      function setNativeValue(element, value) {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
        setter?.call(element, value)
        element.dispatchEvent(new Event('input', { bubbles: true }))
      }
    })()`,
  },
  {
    name: 'switch-repo-skeleton',
    theme: 'neutral',
    mode: 'light',
    slow: 900,
    waitAfter: 0,
    action: `(async () => {
      document.querySelectorAll('.gp-repo')[1]?.click()
      await new Promise((resolve) => setTimeout(resolve, 12))
    })()`,
  },
  {
    name: 'switch-repo-back',
    theme: 'neutral',
    mode: 'light',
    slow: true,
    action: `(async () => {
      const rooms = [...document.querySelectorAll('.gp-repo')]
      const snap = (label) => {
        const content = document.querySelector('.gp-content')
        return {
          label,
          title: (document.querySelector('.gp-repo-title-line h1')?.textContent || '').trim(),
          skeleton: Boolean(document.querySelector('.gp-skeleton')),
          main: Boolean(document.querySelector('.gp-content-main')),
          spinner: Boolean(document.querySelector('.gp-loading-main')),
          children: content ? content.children.length : -1,
        }
      }
      rooms[1]?.click()
      await new Promise((resolve) => setTimeout(resolve, 200))
      const beforeBack = snap('after-switch')
      rooms[0]?.click()
      await new Promise((resolve) => setTimeout(resolve, 0))
      const backSync = snap('back-sync')
      await new Promise((resolve) => setTimeout(resolve, 24))
      const backLater = snap('back-later')
      window.__switchSamples = [beforeBack, backSync, backLater]
    })()`,
  },
  {
    name: 'startup-skeleton-shot',
    theme: 'warm',
    mode: 'dark',
    slow: 1200,
    skipReadyWait: true,
    waitAfter: 0,
    action: "new Promise((resolve) => setTimeout(resolve, 40))",
  },
  {
    name: 'startup-first-paint',
    theme: 'warm',
    mode: 'dark',
    slow: 220,
    skipReadyWait: true,
    action: `(async () => {
      const samples = []
      const started = performance.now()
      const snap = () => {
        const body = document.querySelector('.gp-body')
        const content = document.querySelector('.gp-content')
        samples.push({
          t: Math.round(performance.now() - started),
          welcome: Boolean(document.querySelector('.gp-welcome')),
          rail: Boolean(document.querySelector('.gp-rail')),
          skeleton: Boolean(document.querySelector('.gp-skeleton')),
          main: Boolean(document.querySelector('.gp-content-main')),
          bodyHeight: body ? Math.round(body.getBoundingClientRect().height) : -1,
          railWidth: document.querySelector('.gp-rail') ? Math.round(document.querySelector('.gp-rail').getBoundingClientRect().width) : -1,
          contentHeight: content ? Math.round(content.getBoundingClientRect().height) : -1,
        })
      }
      snap()
      for (let i = 0; i < 7; i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 16))
        snap()
      }
      for (let i = 0; i < 6; i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 40))
        snap()
      }
      await new Promise((resolve) => setTimeout(resolve, 320))
      snap()
      window.__switchSamples = samples
    })()`,
  },
  {
    name: 'switch-history-stable',
    theme: 'warm',
    mode: 'dark',
    slow: 90,
    action: `(async () => {
      const snap = (label) => ({
        label,
        title: (document.querySelector('.gp-repo-title-line h1')?.textContent || '').trim(),
        empty: Boolean(document.querySelector('.gp-history .gp-empty-state')),
        skeleton: Boolean(document.querySelector('.gp-skeleton')),
        rows: document.querySelectorAll('.gp-commit-row').length,
      })
      document.querySelectorAll('.gp-tabs button')[1]?.click()
      await new Promise((resolve) => setTimeout(resolve, 240))
      const before = snap('before')
      document.querySelectorAll('.gp-repo')[1]?.click()
      await new Promise((resolve) => setTimeout(resolve, 0))
      const sync = snap('sync')
      await new Promise((resolve) => setTimeout(resolve, 40))
      const t40 = snap('t40')
      await new Promise((resolve) => setTimeout(resolve, 140))
      const t180 = snap('t180')
      window.__switchSamples = [before, sync, t40, t180]
    })()`,
  },
  {
    name: 'commit-switch-stable',
    theme: 'neutral',
    mode: 'light',
    slow: 90,
    waitAfter: 0,
    action: `(async () => {
      const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
      const waitFor = async (check) => {
        const started = Date.now()
        while (Date.now() - started < 7000) {
          const value = check()
          if (value) return value
          await sleep(16)
        }
        throw new Error('commit-switch-stable wait timeout')
      }
      const rect = (node) => {
        if (!node) return null
        const r = node.getBoundingClientRect()
        return [Math.round(r.x * 10) / 10, Math.round(r.y * 10) / 10, Math.round(r.width * 10) / 10, Math.round(r.height * 10) / 10]
      }
      const snap = () => ({
        detail: rect(document.querySelector('.gp-detail')),
        filesHead: rect(document.querySelector('.gp-commit-files-head')),
        copy: rect(document.querySelector('.gp-copy-hash')),
        hash: rect(document.querySelector('.gp-full-hash')),
        loading: Boolean(document.querySelector('.gp-commit-files.is-loading')),
        dots: Boolean(document.querySelector('.gp-commit-loading-dots')),
        skeleton: document.querySelectorAll('.gp-commit-file.is-skeleton').length,
        rows: document.querySelectorAll('.gp-commit-file:not(.is-skeleton)').length,
        text: (document.querySelector('.gp-commit-detail')?.innerText || '').includes('正在读取'),
        title: (document.querySelector('.gp-commit-detail .gp-detail-head h3')?.textContent || '').trim(),
      })
      document.querySelectorAll('.gp-tabs button')[1]?.click()
      await waitFor(() => document.querySelectorAll('.gp-commit-row').length > 2)
      document.querySelectorAll('.gp-commit-row')[0].click()
      await waitFor(() => document.querySelectorAll('.gp-commit-file').length > 0)
      await sleep(80)
      const before = snap()
      const samples = [before]
      document.querySelectorAll('.gp-commit-row')[1].click()
      for (let index = 0; index < 24; index += 1) {
        await new Promise((resolve) => requestAnimationFrame(resolve))
        samples.push(snap())
      }
      await sleep(240)
      const after = snap()
      document.querySelectorAll('.gp-commit-row')[0].click()
      await new Promise((resolve) => requestAnimationFrame(resolve))
      const cached = snap()
      window.__switchSamples = { before, samples, after, cached }
    })()`,
  },
  {
    name: 'switch-repo-stable',
    theme: 'neutral',
    mode: 'light',
    slow: true,
    action: `(async () => {
      const rooms = [...document.querySelectorAll('.gp-repo')]
      const samples = []
      const snap = (label) => {
        const content = document.querySelector('.gp-content')
        samples.push({
          label,
          title: (document.querySelector('.gp-repo-title-line h1')?.textContent || '').trim(),
          skeleton: Boolean(document.querySelector('.gp-skeleton')),
          main: Boolean(document.querySelector('.gp-content-main')),
          spinner: Boolean(document.querySelector('.gp-loading-main')),
          children: content ? content.children.length : -1,
          height: content ? Math.round(content.getBoundingClientRect().height) : -1,
        })
      }
      snap('before')
      rooms[1]?.click()
      snap('sync')
      for (const wait of [16, 40, 80, 130]) {
        await new Promise((resolve) => setTimeout(resolve, wait))
        snap('t' + wait)
      }
      window.__switchSamples = samples
    })()`,
  },
  {
    name: 'operation-stability',
    theme: 'neutral',
    mode: 'light',
    slow: 60,
    query: '&long=1',
    waitAfter: 0,
    action: `(async () => {
      const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
      const waitFor = async (check) => {
        const started = Date.now()
        while (Date.now() - started < 6000) {
          const value = check()
          if (value) return value
          await sleep(16)
        }
        throw new Error('operation-stability wait timeout')
      }
      const rect = (node) => {
        if (!node) return null
        const r = node.getBoundingClientRect()
        return [Math.round(r.x * 10) / 10, Math.round(r.y * 10) / 10, Math.round(r.width * 10) / 10, Math.round(r.height * 10) / 10]
      }
      const scroll = (node) => node ? [node.clientWidth, node.scrollWidth, node.clientHeight, node.scrollHeight] : null
      const statusItems = () => [...document.querySelectorAll('.gp-statusbar > span')].slice(-3).map((node) => Math.round(node.getBoundingClientRect().x * 10) / 10)
      const snap = () => ({
        phase: window.__phase || 'idle',
        t: Math.round(performance.now()),
        content: rect(document.querySelector('.gp-content')),
        main: rect(document.querySelector('.gp-content-main')),
        detail: rect(document.querySelector('.gp-detail')),
        detailCount: document.querySelectorAll('.gp-detail').length,
        commit: rect(document.querySelector('.gp-commit-box')),
        statusbar: rect(document.querySelector('.gp-statusbar')),
        tabs: [...document.querySelectorAll('.gp-tabs > button')].map((node) => Math.round(node.getBoundingClientRect().width * 10) / 10),
        badge: rect(document.querySelector('.gp-tab-count')),
        statusItems: statusItems(),
        skeleton: Boolean(document.querySelector('.gp-diff-skeleton')),
        quiet: Boolean(document.querySelector('.wf-quiet.is-visible')),
        diff: scroll(document.querySelector('.gp-diff-code')),
        empty: Boolean(document.querySelector('.gp-detail-empty')),
        rows: document.querySelectorAll('.gp-file-row').length,
        diffTitle: (document.querySelector('.gp-diff-title h3')?.textContent || '').trim(),
      })
      const frames = []
      let recording = true
      const tick = () => {
        if (!recording) return
        frames.push(snap())
        requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)

      await waitFor(() => document.querySelector('.gp-file-row'))
      window.__phase = 'first-open'
      document.querySelector('.gp-file-row').click()
      await waitFor(() => document.querySelector('.gp-diff-code'))
      await sleep(100)

      window.__phase = 'switch-file'
      document.querySelectorAll('.gp-file-row')[3].click()
      await sleep(200)

      window.__phase = 'stage'
      document.querySelector('.gp-file-row.is-active .gp-row-action')?.click()
      await sleep(260)

      window.__phase = 'unstage'
      document.querySelector('.gp-file-row.is-active .gp-row-action')?.click()
      await sleep(260)

      window.__phase = 'stage-all'
      ;[...document.querySelectorAll('.gp-change-group')].find((group) => group.querySelector('.gp-group-toggle')?.textContent.includes('更改'))?.querySelector('.gp-row-action.is-group')?.click()
      await sleep(260)

      window.__phase = 'unstage-all'
      document.querySelector('.gp-change-group .gp-row-action.is-group')?.click()
      await sleep(260)

      window.__phase = 'commit'
      document.querySelector('.gp-file-row')?.click()
      await sleep(180)
      document.querySelector('.gp-file-row.is-active .gp-row-action')?.click()
      await sleep(260)
      const box = document.querySelector('.gp-commit-box textarea')
      if (box) {
        const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set
        setter.call(box, 'probe: stable layout')
        box.dispatchEvent(new Event('input', { bubbles: true }))
      }
      await sleep(60)
      document.querySelector('.gp-commit-button')?.click()
      await sleep(360)

      window.__phase = 'history-list'
      document.querySelectorAll('.gp-tabs > button')[1]?.click()
      await sleep(220)

      window.__phase = 'history'
      document.querySelector('.gp-commit-row')?.click()
      await sleep(300)

      recording = false
      await sleep(40)
      window.__switchSamples = frames
    })()`,
  },
  {
    name: 'file-switch-stable',
    theme: 'neutral',
    mode: 'light',
    slow: 260,
    query: '&long=1',
    waitAfter: 0,
    action: `(async () => {
      const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
      const waitFor = async (check) => {
        const started = Date.now()
        while (Date.now() - started < 6000) {
          const value = check()
          if (value) return value
          await sleep(16)
        }
        throw new Error('file-switch-stable wait timeout')
      }
      const rect = (node) => {
        if (!node) return null
        const r = node.getBoundingClientRect()
        return [Math.round(r.x * 10) / 10, Math.round(r.y * 10) / 10, Math.round(r.width * 10) / 10, Math.round(r.height * 10) / 10]
      }
      const snap = () => ({
        content: rect(document.querySelector('.gp-content')),
        main: rect(document.querySelector('.gp-content-main')),
        detail: rect(document.querySelector('.gp-detail')),
        commit: rect(document.querySelector('.gp-commit-box')),
        statusbar: rect(document.querySelector('.gp-statusbar')),
        detailCount: document.querySelectorAll('.gp-detail').length,
        skeleton: Boolean(document.querySelector('.gp-diff-skeleton')),
        empty: Boolean(document.querySelector('.gp-detail-empty')),
        code: Boolean(document.querySelector('.gp-diff-code')),
        title: (document.querySelector('.gp-diff-title h3')?.textContent || '').trim(),
        diffPath: (document.querySelector('.gp-diff-path')?.textContent || '').trim(),
        kicker: (document.querySelector('.gp-detail-kicker')?.textContent || '').trim(),
        spinner: Boolean(document.querySelector('.gp-diff-sync')),
      })
      await waitFor(() => document.querySelector('.gp-file-row'))
      document.querySelector('.gp-file-row').click()
      await waitFor(() => document.querySelector('.gp-diff-code'))
      await sleep(80)
      const before = snap()
      const samples = [before]
      document.querySelectorAll('.gp-file-row')[3].click()
      for (let index = 0; index < 20; index += 1) {
        await new Promise((resolve) => requestAnimationFrame(resolve))
        samples.push(snap())
      }
      await sleep(240)
      samples.push(snap())
      window.__switchSamples = { before, samples, after: snap() }
    })()`,
  },
  {
    name: 'switch-repo-detail-stable',
    theme: 'neutral',
    mode: 'light',
    slow: 80,
    query: '&long=1',
    waitAfter: 0,
    action: `(async () => {
      const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
      const waitFor = async (check) => {
        const started = Date.now()
        while (Date.now() - started < 6000) {
          const value = check()
          if (value) return value
          await sleep(16)
        }
        throw new Error('switch-repo-detail-stable wait timeout')
      }
      const rect = (node) => {
        if (!node) return null
        const r = node.getBoundingClientRect()
        return [Math.round(r.x * 10) / 10, Math.round(r.y * 10) / 10, Math.round(r.width * 10) / 10, Math.round(r.height * 10) / 10]
      }
      const snap = () => ({
        t: Math.round(performance.now()),
        title: (document.querySelector('.gp-repo-title-line h1')?.textContent || '').trim(),
        content: rect(document.querySelector('.gp-content')),
        main: rect(document.querySelector('.gp-content-main')),
        detail: rect(document.querySelector('.gp-detail')),
        detailCount: document.querySelectorAll('.gp-detail').length,
        commit: rect(document.querySelector('.gp-commit-box')),
        statusbar: rect(document.querySelector('.gp-statusbar')),
        tabs: [...document.querySelectorAll('.gp-tabs > button')].map((node) => Math.round(node.getBoundingClientRect().width * 10) / 10),
        badge: rect(document.querySelector('.gp-tab-count')),
        statusItems: [...document.querySelectorAll('.gp-statusbar > span')].slice(-3).map((node) => Math.round(node.getBoundingClientRect().x * 10) / 10),
        skeleton: Boolean(document.querySelector('.gp-diff-skeleton')),
        empty: Boolean(document.querySelector('.gp-detail-empty')),
        diffTitle: (document.querySelector('.gp-diff-title h3')?.textContent || '').trim(),
        diffPath: (document.querySelector('.gp-diff-path')?.textContent || '').trim(),
        kicker: (document.querySelector('.gp-detail-kicker')?.textContent || '').trim(),
        spinner: Boolean(document.querySelector('.gp-diff-sync')),
      })

      // Let the background status prefetch finish, then open a diff so the
      // repo switch also exercises the reserved detail column.
      await sleep(750)
      document.querySelector('.gp-file-row')?.click()
      await waitFor(() => document.querySelector('.gp-diff-code'))
      await sleep(120)

      const samples = [snap()]
      document.querySelectorAll('.gp-repo')[1]?.click()
      for (let i = 0; i < 24; i += 1) {
        await new Promise((resolve) => requestAnimationFrame(resolve))
        samples.push(snap())
      }
      await sleep(220)
      samples.push(snap())
      window.__switchSamples = samples
    })()`,
  },
  {
    name: 'operation-race',
    theme: 'neutral',
    mode: 'light',
    slow: 120,
    query: '&long=1',
    waitAfter: 0,
    action: `(async () => {
      const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
      const waitFor = async (check) => {
        const started = Date.now()
        while (Date.now() - started < 6000) {
          const value = check()
          if (value) return value
          await sleep(16)
        }
        throw new Error('operation-race wait timeout')
      }
      const working = [...document.querySelectorAll('.gp-change-group')].find((group) =>
        group.querySelector('.gp-group-toggle')?.textContent.includes('更改'),
      )
      const firstWorking = working?.querySelector('.gp-file-row')
      if (!firstWorking) throw new Error('operation-race: no working file')
      firstWorking.click()
      await waitFor(() => document.querySelector('.gp-diff-code'))
      await sleep(80)

      const other = document.querySelectorAll('.gp-file-row')[0]
      const otherName = (other?.querySelector('.gp-file-name')?.textContent || '').trim()
      if (!otherName) throw new Error('operation-race: no second file')

      // Start a slow stage, then move the selection before status returns. The
      // late response must not pull the detail pane back to the staged file.
      document.querySelector('.gp-file-row.is-active .gp-row-action')?.click()
      await sleep(16)
      other.click()
      await waitFor(() => (document.querySelector('.gp-diff-title h3')?.textContent || '').trim() === otherName)
      await sleep(420)

      window.__switchSamples = {
        other: otherName,
        active: (document.querySelector('.gp-file-row.is-active .gp-file-name')?.textContent || '').trim(),
        diffTitle: (document.querySelector('.gp-diff-title h3')?.textContent || '').trim(),
        detailCount: document.querySelectorAll('.gp-detail').length,
        skeleton: Boolean(document.querySelector('.gp-diff-skeleton')),
      }
    })()`,
  },
  {
    name: 'warm-light-narrow',
    theme: 'warm',
    mode: 'light',
    width: 1040,
    height: 720,
  },
]

async function main() {
  fs.mkdirSync(shots, { recursive: true })
  guardPaletteDuplication()
  const hostCss = readHostCss()
  const vite = await startVite()
  const browser = await startBrowser()
  const client = await connect(browser.port)
  const { send } = client
  await send('Page.enable')
  await send('Runtime.enable')
  try {
    for (const scenario of scenarios) {
      const width = scenario.width || viewport.width
      const height = scenario.height || viewport.height
      await send('Emulation.setDeviceMetricsOverride', {
        width,
        height,
        deviceScaleFactor: 1,
        mobile: false,
      })
      const url = `http://127.0.0.1:${port}/?fixture=1&theme=${scenario.theme}&mode=${scenario.mode}${scenario.slow ? '&slow=' + (scenario.slow === true ? 90 : scenario.slow) : ''}${scenario.query || ''}`
      await send('Page.navigate', { url })
      await waitFor(send, "document.readyState === 'complete'")
      if (!scenario.skipReadyWait) {
        await waitFor(send, "Boolean(document.querySelector('.gp-repo'))")
        await waitFor(send, "Boolean(document.querySelector('.gp-file-row'))")
      }
      await waitFor(send, "document.fonts.status === 'loaded'")
      const appliedTokens = await applyHostTheme(send, hostCss, scenario.theme, scenario.mode)
      if (appliedTokens < 20) {
        throw new Error(scenario.name + ': host token bridge applied only ' + appliedTokens + ' tokens')
      }
      if (scenario.switchTo) {
        await applyHostTheme(send, hostCss, scenario.switchTo.theme, scenario.switchTo.mode, {
          '--scrollbar-thumb': 'rgb(1 2 3 / 0.5)',
        })
        await delay(200)
      }
      if (scenario.action) {
        await evaluate(send, scenario.action)
        await delay(260)
      }
      await delay(scenario.waitAfter ?? 220)
      const audit = await evaluate(send, `(() => {
        const root = document.documentElement
        const small = [...document.querySelectorAll('body *')].filter((node) => {
          if (node.children.length || !node.textContent.trim()) return false
          return parseFloat(getComputedStyle(node).fontSize) < 10.5
        }).slice(0, 8).map((node) => ({ tag: node.tagName, cls: node.className, size: getComputedStyle(node).fontSize, text: node.textContent.trim().slice(0, 24) }))
        const rootStyle = getComputedStyle(root)
        const tokens = {}
        for (const name of ['--gp-bg', '--gp-surface', '--gp-fg', '--gp-fg-2', '--gp-fg-3', '--gp-border', '--gp-green', '--gp-red', '--gp-gold', '--gp-border-strong', '--gp-selected', '--gp-diff-bg', '--gp-diff-add-bg', '--gp-diff-del-bg', '--gp-code-string', '--gp-code-number', '--gp-code-keyword', '--gp-code-function', '--gp-code-tag', '--gp-code-attribute']) {
          tokens[name] = rootStyle.getPropertyValue(name).trim()
        }
        return {
          theme: root.dataset.theme,
          mode: root.dataset.mode,
          tokens,
          repoAvatar: (() => {
            const avatar = document.querySelector('.gp-repo-avatar')
            if (!avatar) return null
            return { display: getComputedStyle(avatar).display, width: Math.round(avatar.getBoundingClientRect().width) }
          })(),
          branchProbe: window.__branchProbe || null,
          branchStability: window.__branchStability || null,
          historyProbe: window.__historyProbe || null,
          font: getComputedStyle(document.body).fontFamily,
          headActions: [...document.querySelectorAll('.gp-head-actions > button, .gp-head-actions > .gp-pull-split > button')]
            .map((node) => (node.textContent || '').trim())
            .filter(Boolean),
          pullMenu: Boolean(document.querySelector('.gp-pull-menu')),
          pullDialog: Boolean(document.querySelector('.gp-dialog[aria-label="拉取自"]')),
          menuLabels: [...document.querySelectorAll('.gp-menu:not(.is-sub) > .gp-menu-list > .gp-menu-item, .gp-menu:not(.is-sub) > .gp-menu-list > .gp-menu-subrow > .gp-menu-item')]
            .map((node) => (node.querySelector('span')?.textContent || '').trim()),
          submenuLabels: [...document.querySelectorAll('.gp-menu.is-sub .gp-menu-item')]
            .map((node) => (node.querySelector('span')?.textContent || '').trim()),
          gpBg: tokens['--gp-bg'],
          gpFg: tokens['--gp-fg'],
          gpSurface: tokens['--gp-surface'],
          shellCanvas: rootStyle.getPropertyValue('--shell-canvas').trim(),
          shellInk: rootStyle.getPropertyValue('--shell-ink').trim(),
          shellSurface: rootStyle.getPropertyValue('--shell-surface').trim(),
          scrollThumb: rootStyle.getPropertyValue('--scrollbar-thumb').trim(),
          overflowX: document.body.scrollWidth - document.body.clientWidth,
          overflowY: document.body.scrollHeight - document.body.clientHeight,
          small,
          commitFileIcons: [...document.querySelectorAll('.gp-commit-file .gp-seti')].map((icon) => ({
            char: icon.dataset.char || '',
            font: getComputedStyle(icon).fontFamily,
            width: getComputedStyle(icon).width,
          })),
          diffView: (() => {
            const code = document.querySelector('.gp-diff-code')
            const row = document.querySelector('.gp-diff-row')
            const cells = row ? [...row.children] : []
            const boxes = cells.map((cell) => cell.getBoundingClientRect())
            return {
              rows: document.querySelectorAll('.gp-diff-row').length,
              cols: cells.length,
              left: boxes[0] ? Math.round(boxes[0].width * 10) / 10 : 0,
              right: boxes[1] ? Math.round(boxes[1].width * 10) / 10 : 0,
              gutters: row ? row.querySelectorAll('.gp-diff-no').length : 0,
              folds: [...document.querySelectorAll('.gp-diff-fold')].map((node) => (node.textContent || '').trim()).slice(0, 4),
              openFolds: document.querySelectorAll('.gp-diff-fold.is-open').length,
              scope: (document.querySelector('.gp-diff-scope')?.textContent || '').trim(),
              tokens: {
                kw: document.querySelectorAll('.gp-diff-code .tk-kw').length,
                str: document.querySelectorAll('.gp-diff-code .tk-str').length,
                num: document.querySelectorAll('.gp-diff-code .tk-num').length,
                tag: document.querySelectorAll('.gp-diff-code .tk-tag').length,
                attr: document.querySelectorAll('.gp-diff-code .tk-attr').length,
              },
              scrollTop: code ? Math.round(code.scrollTop) : -1,
            }
          })(),
          diffPalette: (() => {
            const code = document.querySelector('.gp-diff-code')
            const text = document.querySelector('.gp-diff-code .gp-diff-text')
            const stringToken = document.querySelector('.gp-diff-code .gp-diff-cell.is-add .tk-str')
            const cell = stringToken?.closest('.gp-diff-cell')
            if (!code || !text || !stringToken || !cell) return null
            const rgb = (value) => {
              const body = value.slice(value.indexOf('(') + 1, value.lastIndexOf(')')).trim()
              if (value.startsWith('color(srgb')) {
                return body.split(' ').filter(Boolean).slice(1, 4).map((part) => Number(part) * 255)
              }
              return body.split(',').slice(0, 3).map((part) => Number(part.trim()))
            }
            const channel = (value) => {
              const v = value / 255
              return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
            }
            const luminance = (value) => {
              const [r, g, b] = rgb(value)
              return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
            }
            const contrast = (a, b) => {
              const l1 = luminance(a)
              const l2 = luminance(b)
              return Math.round(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)) * 100) / 100
            }
            const background = getComputedStyle(cell).backgroundColor
            return {
              codeBg: getComputedStyle(code).backgroundColor,
              cellBg: background,
              text: getComputedStyle(text).color,
              string: getComputedStyle(stringToken).color,
              textContrast: contrast(getComputedStyle(text).color, background),
              stringContrast: contrast(getComputedStyle(stringToken).color, background),
            }
          })(),
          longLineProbe: window.__longLineProbe || null,
          splitView: (() => {
            const content = document.querySelector('.gp-content')
            const main = document.querySelector('.gp-content-main')
            const detail = document.querySelector('.gp-detail')
            const handle = document.querySelector('.gp-split-handle')
            return {
              active: Boolean(content?.classList.contains('is-split')),
              main: main ? Math.round(main.getBoundingClientRect().width) : 0,
              detail: detail ? Math.round(detail.getBoundingClientRect().width) : 0,
              handle: Boolean(handle),
              probe: window.__splitProbe || null,
            }
          })(),
          switchSamples: window.__switchSamples || null,
        }
      })()`)
      const shot = await send('Page.captureScreenshot', { format: 'png', fromSurface: true })
      const target = path.join(shots, `${scenario.name}.png`)
      fs.writeFileSync(target, Buffer.from(shot.data, 'base64'))
      const unresolved = Object.entries(audit.tokens).filter(([, value]) => !value).map(([name]) => name)
      if (unresolved.length) {
        throw new Error(scenario.name + ': unresolved tokens ' + unresolved.join(', '))
      }
      if (audit.gpFg !== audit.shellInk || audit.gpSurface !== audit.shellSurface) {
        throw new Error(scenario.name + ': foreground/surface do not follow the host shell')
      }
      if (audit.gpBg !== audit.shellCanvas) {
        throw new Error(`${scenario.name}: --gp-bg ${audit.gpBg} does not follow --shell-canvas ${audit.shellCanvas}`)
      }
      if (/Sora/i.test(audit.font)) {
        throw new Error(`${scenario.name}: body font still contains Sora`)
      }
      if (audit.headActions.length && (!audit.headActions.includes('拉取') || audit.headActions.some((label) => label.includes('稳定')))) {
        throw new Error(`${scenario.name}: head actions are not standard pull/fetch ` + JSON.stringify(audit.headActions))
      }
      if (scenario.name === 'neutral-light-pull-menu' && !audit.pullMenu) {
        throw new Error(`${scenario.name}: pull menu did not open`)
      }
      if (scenario.name === 'neutral-light-pull' && !audit.pullDialog) {
        throw new Error(`${scenario.name}: pull dialog did not open`)
      }
      if (scenario.name === 'neutral-light-more-menu') {
        const expected = ['拉取', '推送', '克隆', '签出到...', '抓取', '提交', '更改', '拉取，推送', '分支', '远程', '存储', '标记', '工作树', '显示 GIT 输出']
        if (JSON.stringify(audit.menuLabels) !== JSON.stringify(expected)) {
          throw new Error(scenario.name + ': menu does not match VS Code scm/title ' + JSON.stringify(audit.menuLabels))
        }
      }
      if (scenario.name === 'neutral-light-more-pullpush') {
        const expected = ['同步', '同步(变基)', '拉取', '拉取(变基)', '拉取自...', '推送', '推送(强制)', '推送到...', '推送到...(强制)', '抓取', '抓取(删除)', '从所有远程存储库中抓取']
        if (JSON.stringify(audit.submenuLabels) !== JSON.stringify(expected)) {
          throw new Error(scenario.name + ': pull/push submenu does not match VS Code ' + JSON.stringify(audit.submenuLabels))
        }
      }
      if (scenario.name === 'interaction-contract') {
        const report = audit.switchSamples || {}
        const near = (value, expected) => typeof value === 'number' && Math.abs(value - expected) < 0.5
        const check = (condition, message) => {
          if (!condition) throw new Error(scenario.name + ': ' + message + ' ' + JSON.stringify(report))
        }
        check(near(report.fileRow?.height, 24), 'file row is not 24px')
        check(near(report.groupHead?.height, 24), 'group head is not 24px')
        check(near(report.commitRow?.height, 24), 'commit row is not 24px')
        check(near(report.menuItem?.height, 24), 'menu item is not 24px')
        check(report.menuItem?.fontSize === '13px', 'menu font is not 13px')
        check(
          near(report.menuSeparator?.height, 1) &&
            report.menuSeparator?.marginTop === '5px' &&
            report.menuSeparator?.marginBottom === '5px',
          'separator does not match VS Code geometry',
        )
        check(report.menu?.paddingTop === '4px' && report.menu?.paddingBottom === '4px', 'menu padding is not 4px 0')
        check(
          report.menuList?.paddingLeft === '4px' && report.menuList?.paddingRight === '4px',
          'menu list padding is not 0 4px',
        )
        check(report.focusedOnOpen, 'menu did not take focus on open')
        check(report.firstLabel === '拉取', 'first command is not 拉取')
        check(report.endLabel === '显示 GIT 输出', 'End did not jump to the last command')
        check(report.homeLabel === '拉取', 'Home did not jump to the first command')
        check(report.arrowDownLabel === '推送', 'ArrowDown did not move one row')
        check(report.typeaheadLabel === '分支', 'typeahead did not resolve 分支')
        check(report.submenuOpen && report.submenuFocused, 'ArrowRight did not open and focus the submenu')
        check(report.submenuClosedByLeft && report.parentRefocused, 'ArrowLeft did not return to the parent menu')
        check(report.escapeClosed, 'Escape did not close the menu')
        check(report.dialogOpen, '签出到 dialog did not open')
        check(report.dialogSelectedFirst, 'branch picker did not select the first row')
        check(near(report.branchRow?.height, 24), 'branch row is not 24px')
        const rows = report.branchRows || []
        check(rows.length > 1, 'branch picker has no rows')
        check(report.selectedAfterDown === rows[1], 'ArrowDown did not move the branch selection')
        check(report.dialogClosedByEnter, 'Enter did not confirm and close the branch picker')
      }
      if (scenario.name === 'neutral-light-file-icons') {
        const report = audit.switchSamples || {}
        const rows = report.rows || []
        const fail = (message) => {
          throw new Error(scenario.name + ': ' + message + ' ' + JSON.stringify(report))
        }
        if (rows.length < 7) fail('file rows missing')
        for (const row of rows) {
          if (row.char.length !== 1) fail('missing Seti glyph for ' + row.name)
          if (!/seti/i.test(row.font)) fail('Seti font is not applied to ' + row.name)
          if (row.width !== '16px') fail('file icon is not 16px for ' + row.name)
          if (!row.meta.includes('yebian')) fail('repo name is missing from ' + row.name)
        }
        const byName = Object.fromEntries(rows.map((row) => [row.name, row]))
        const expected = {
          'App.vue': '\ue09d',
          'api.ts': '\ue099',
          'lib.rs': '\ue082',
          'plugins.css': '\ue01d',
          'GITPANE.md': '\ue060',
          'old-shell.png': '\ue04c',
        }
        for (const [name, char] of Object.entries(expected)) {
          if (!byName[name]) fail('fixture row missing: ' + name)
          if (byName[name].char !== char) fail('wrong Seti glyph for ' + name)
        }
        if (byName['App.vue']?.color !== 'rgb(127, 174, 66)') fail('Vue icon does not use the Seti light color')
        if (report.header !== 'App.vue') fail('diff title picked up the icon glyph: ' + report.header)
        if (!report.headerIcon || report.headerChar !== '\ue09d') fail('diff title is missing the file icon')
        if (report.fontStatus !== 'loaded') fail('Seti font did not load')
      }
      if (scenario.name === 'graphite-dark-commit') {
        const icons = audit.commitFileIcons || []
        if (icons.length !== 5) throw new Error(scenario.name + ': commit file icons missing ' + JSON.stringify(icons))
        if (icons.some((icon) => icon.char.length !== 1 || !/seti/i.test(icon.font) || icon.width !== '15px')) {
          throw new Error(scenario.name + ': commit file icons are not Seti glyphs ' + JSON.stringify(icons))
        }
      }
      if (scenario.name === 'neutral-light-split-diff' || scenario.name === 'neutral-dark-split-diff') {
        const view = audit.diffView || {}
        const fail = (message) => {
          throw new Error(scenario.name + ': ' + message + ' ' + JSON.stringify(view))
        }
        if (!view.rows || view.rows < 10) fail('split rows are missing')
        if (view.cols !== 2) fail('diff is not rendered as two columns')
        if (!(view.left > 80 && view.right > 80) || Math.abs(view.left - view.right) > 1.5) {
          fail('columns are not balanced')
        }
        if (view.gutters !== 2) fail('each row needs two line-number gutters')
        if (!view.folds || view.folds.length < 2) fail('unchanged regions are not folded')
        if (!view.folds.some((text) => text.includes('个隐藏的行'))) fail('fold bars are missing the hidden-line label')
        if (!view.tokens || view.tokens.num + view.tokens.tag + view.tokens.attr < 3) {
          fail('syntax highlighting is missing')
        }
        if (!view.tokens.str) fail('string syntax token is missing')
        const palette = audit.diffPalette
        if (!palette || palette.textContrast < 4.5 || palette.stringContrast < 4.5) {
          throw new Error(scenario.name + ': diff text contrast is too low ' + JSON.stringify(palette))
        }
        if (!view.scope || !view.scope.includes('style scoped') || !view.scope.includes('.security-group-name-input')) {
          fail('scope breadcrumb is wrong')
        }
      }
      if (scenario.name === 'neutral-light-long-diff-line') {
        const probe = audit.longLineProbe
        if (!probe) throw new Error(scenario.name + ': long-line probe missing')
        if (probe.overflowX !== 'auto') throw new Error(scenario.name + ': diff pane is not horizontally scrollable ' + JSON.stringify(probe))
        if (probe.scrollWidth <= probe.clientWidth + 80) throw new Error(scenario.name + ': long line did not widen the editor ' + JSON.stringify(probe))
        if (probe.scrollLeft <= 0) throw new Error(scenario.name + ': horizontal scroll did not move ' + JSON.stringify(probe))
        if (Math.abs(probe.leftWidth - probe.rightWidth) > 1) throw new Error(scenario.name + ': columns are no longer balanced ' + JSON.stringify(probe))
        if (!(probe.textWidth > probe.clientWidth)) throw new Error(scenario.name + ': probe line is not wider than the pane ' + JSON.stringify(probe))
        if (probe.tailOverflow > 1) throw new Error(scenario.name + ': long line tail is still clipped at max scroll ' + JSON.stringify(probe))
      }
      if (scenario.name === 'neutral-light-branch-switch') {
        const probe = audit.branchProbe
        if (!probe) throw new Error(scenario.name + ': branch probe missing')
        if (!probe.items?.some((item) => item.label === 'develop')) {
          throw new Error(scenario.name + ': branch picker is missing the local branch ' + JSON.stringify(probe))
        }
        if (!probe.items?.some((item) => item.detail === '当前')) {
          throw new Error(scenario.name + ': branch picker did not mark the current branch ' + JSON.stringify(probe))
        }
        if (probe.items?.some((item) => item.label === 'origin')) {
          throw new Error(scenario.name + ': symbolic remote HEAD leaked into the branch picker ' + JSON.stringify(probe))
        }
        const localGroup = probe.groupsBefore?.find((group) => group.label.startsWith('本地'))
        const remoteGroup = probe.groupsBefore?.find((group) => group.label.startsWith('远程'))
        if (!localGroup?.expanded) throw new Error(scenario.name + ': local group is not open ' + JSON.stringify(probe))
        if (remoteGroup?.expanded !== false) {
          throw new Error(scenario.name + ': remote group is not folded by default ' + JSON.stringify(probe))
        }
        if (!(probe.collapsedRows < probe.expandedRows)) {
          throw new Error(scenario.name + ': expanding the remote group changed nothing ' + JSON.stringify(probe))
        }
        if (probe.chip !== 'develop') {
          throw new Error(scenario.name + ': branch chip did not follow the checkout ' + JSON.stringify(probe))
        }
        if (probe.pickerOpen) throw new Error(scenario.name + ': branch picker stayed open after checkout')
        if (!probe.toast.includes('develop')) {
          throw new Error(scenario.name + ': checkout result was not reported ' + JSON.stringify(probe))
        }
      }
      if (scenario.name === 'neutral-light-branch-stable') {
        const probe = audit.branchStability
        if (!probe) throw new Error(scenario.name + ': branch stability probe missing')
        const frames = probe.samples || []
        if (frames.length !== 5) {
          throw new Error(scenario.name + ': expected 5 samples ' + JSON.stringify(frames))
        }
        const same = (left, right) =>
          Array.isArray(left) &&
          Array.isArray(right) &&
          left.length === right.length &&
          left.every((value, index) => Math.abs(value - right[index]) <= 0.5)
        const fail = (message) => {
          throw new Error(scenario.name + ': ' + message + ' ' + JSON.stringify(probe))
        }
        for (const frame of frames) {
          if (!same(frame.dialog, frames[0].dialog)) fail('dialog geometry jumped at ' + frame.tag)
          if (!same(frame.list, frames[0].list)) fail('branch list geometry jumped at ' + frame.tag)
          if (Math.abs(frame.rowWidth - frames[0].rowWidth) > 0.5) {
            fail('branch rows shifted horizontally at ' + frame.tag)
          }
        }
        const filtered = frames.find((frame) => frame.tag === 'filtered')
        const cleared = frames.find((frame) => frame.tag === 'cleared')
        const expanded = frames.find((frame) => frame.tag === 'expanded')
        if (!filtered || filtered.rows < 20 || filtered.scrollHeight <= filtered.clientHeight) {
          fail('filtered state did not overflow the list')
        }
        if (!cleared || cleared.scrollHeight > cleared.clientHeight) {
          fail('cleared state did not remove the scrollbar')
        }
        if (!expanded || expanded.rows <= frames[0].rows || expanded.scrollHeight <= expanded.clientHeight) {
          fail('expanded remote group did not overflow the list')
        }
        if (!probe.keyboard?.expectedSelected || probe.keyboard?.selected !== probe.keyboard.expectedSelected) {
          fail('ArrowDown did not move the selection to the scrolled remote row')
        }
        if (!probe.keyboard?.visibleTop || !probe.keyboard?.visibleBottom || !(probe.keyboard?.scrollTop > 0)) {
          fail('keyboard selection did not scroll the row into the list viewport')
        }
        if (probe.keyboard?.bodyScrollTop !== 0 || probe.keyboard?.pageScrollTop !== 0) {
          fail('keyboard selection scrolled an ancestor container')
        }
        if (frames.some((frame) => frame.bodyScrollTop !== 0 || frame.pageScrollTop !== 0)) {
          fail('filtering scrolled an ancestor container')
        }
      }
      if (scenario.name === 'neutral-light-history-full-width') {
        const probe = audit.historyProbe
        if (!probe) throw new Error(scenario.name + ': history probe missing')
        if (probe.tab !== '历史记录') {
          throw new Error(scenario.name + ': history tab did not open ' + JSON.stringify(probe))
        }
        if (probe.split || probe.detail || probe.placeholder) {
          throw new Error(scenario.name + ': history still reserves the detail column ' + JSON.stringify(probe))
        }
        if (!probe.main || !probe.content || probe.main[2] !== probe.content[2]) {
          throw new Error(scenario.name + ': history is not full width ' + JSON.stringify(probe))
        }
        if (!(probe.rows > 0)) throw new Error(scenario.name + ': history rows are missing ' + JSON.stringify(probe))
      }
      if (scenario.name === 'neutral-light-expanded-fold') {
        const view = audit.diffView || {}
        const fail = (message) => {
          throw new Error(scenario.name + ': ' + message + ' ' + JSON.stringify(view))
        }
        if (view.openFolds !== 1) fail('fold did not expand')
        if (!view.rows || view.rows < 20) fail('expanded rows are missing')
        if (!view.folds?.some((text) => text.includes('行未改动'))) fail('expanded bar lost its label')
      }
      if (scenario.name === 'neutral-light-resizable-split') {
        const view = audit.splitView || {}
        const probe = view.probe || {}
        const fail = (message) => {
          throw new Error(scenario.name + ': ' + message + ' ' + JSON.stringify(view))
        }
        if (!view.active || !view.handle) fail('split handle is missing')
        if (!probe.before || !probe.after) fail('drag probe did not run')
        if (probe.before < 360 || probe.before > 400) fail('default list width is not compact')
        if (Math.abs(probe.after - probe.before - 120) > 2) fail('drag did not change the list width')
        if (Math.abs(view.main - probe.after) > 1) fail('list width did not settle after the drag')
        if (!(view.detail > view.main)) fail('detail pane did not take the remaining width')
        if (probe.aria !== probe.after) fail('separator value does not match the rendered width')
      }
      if (audit.overflowX || audit.overflowY) {
        throw new Error(`${scenario.name}: overflow ${audit.overflowX}x${audit.overflowY}`)
      }
      if (audit.repoAvatar) {
        const collapsed = width <= 1280
        const { display, width: avatarWidth } = audit.repoAvatar
        if (!collapsed && display !== 'none') {
          throw new Error(`${scenario.name}: repo initials came back in the wide rail ` + JSON.stringify(audit.repoAvatar))
        }
        if (collapsed && (display === 'none' || avatarWidth !== 34)) {
          throw new Error(`${scenario.name}: collapsed rail lost its repo initials ` + JSON.stringify(audit.repoAvatar))
        }
      }
      if (audit.small.some((item) => parseFloat(item.size) > 0)) {
        throw new Error(`${scenario.name}: visible text below 10.5px`)
      }
      if (scenario.switchTo && (audit.mode !== scenario.switchTo.mode || audit.gpBg !== '#0d0d0d')) {
        throw new Error(scenario.name + ': live theme switch did not reach ' + scenario.switchTo.mode)
      }
      if (scenario.name === 'switch-repo-stable') {
        const samples = audit.switchSamples || []
        if (samples.length < 6) throw new Error(scenario.name + ': switch samples missing')
        const blank = samples.filter((sample) => sample.spinner || sample.children === 0 || (!sample.skeleton && !sample.main))
        if (blank.length) {
          throw new Error(scenario.name + ': right pane blanked on switch ' + JSON.stringify(blank))
        }
        const heights = [...new Set(samples.map((sample) => sample.height))]
        if (heights.length > 1) throw new Error(scenario.name + ': content height jumped ' + heights.join(','))
        const settled = samples.find((sample) => sample.label === 't130')
        if (!settled || !settled.main || settled.title !== 'model-platform-web') {
          throw new Error(scenario.name + ': switch never settled on the new repo ' + JSON.stringify(settled))
        }
      }
      if (scenario.name === 'startup-skeleton-shot') {
        const rails = await evaluate(send, "document.querySelectorAll('.gp-rail').length")
        const mains = await evaluate(send, "document.querySelectorAll('.gp-main').length")
        if (rails !== 1 || mains !== 1) {
          throw new Error(scenario.name + ': boot layout nested (rails=' + rails + ', mains=' + mains + ')')
        }
      }
      if (scenario.name === 'startup-first-paint') {
        const samples = audit.switchSamples || []
        if (samples.length < 12) throw new Error(scenario.name + ': startup samples missing')
        const welcome = samples.filter((sample) => sample.welcome)
        if (welcome.length) throw new Error(scenario.name + ': welcome screen flashed ' + JSON.stringify(welcome[0]))
        const missingRail = samples.filter((sample) => !sample.rail)
        if (missingRail.length) throw new Error(scenario.name + ': repo rail was late ' + JSON.stringify(missingRail[0]))
        const railWidths = [...new Set(samples.map((sample) => sample.railWidth))]
        if (railWidths.length > 1) throw new Error(scenario.name + ': rail width jumped ' + railWidths.join(','))
        const last = samples[samples.length - 1]
        if (!last.main) throw new Error(scenario.name + ': never settled on repo view')
      }
      if (scenario.name === 'switch-history-stable') {
        const samples = audit.switchSamples || []
        if (samples.length !== 4) throw new Error(scenario.name + ': history samples missing')
        const emptyFlash = samples.filter((sample) => sample.empty)
        if (emptyFlash.length) throw new Error(scenario.name + ': empty-history flash ' + JSON.stringify(emptyFlash))
        const settled = samples.find((sample) => sample.label === 't180')
        if (!settled || settled.rows === 0 || settled.title !== 'model-platform-web') {
          throw new Error(scenario.name + ': history never settled ' + JSON.stringify(settled))
        }
      }
      if (scenario.name === 'commit-switch-stable') {
        const sample = audit.switchSamples || {}
        const frames = sample.samples || []
        if (!sample.before || frames.length < 24 || !sample.after || !sample.cached) {
          throw new Error(scenario.name + ': commit switch samples missing')
        }
        for (const key of ['detail', 'filesHead', 'copy', 'hash']) {
          const values = [...new Set(frames.map((frame) => JSON.stringify(frame[key])))]
          if (values.length > 1) throw new Error(scenario.name + ': ' + key + ' jumped ' + values.join(' | '))
        }
        if (!frames.some((frame) => frame.loading)) {
          throw new Error(scenario.name + ': loading state was never painted')
        }
        if (frames.some((frame) => frame.loading && frame.rows !== 0)) {
          throw new Error(scenario.name + ': previous commit rows leaked into the loading frame')
        }
        if (frames.some((frame) => frame.loading && !frame.dots)) {
          throw new Error(scenario.name + ': loading frame has no progress indicator')
        }
        if (frames.some((frame) => frame.skeleton)) {
          throw new Error(scenario.name + ': old five-row skeleton is still mounted')
        }
        if (frames.some((frame) => frame.text)) {
          throw new Error(scenario.name + ': visible loading text is still rendered')
        }
        if (sample.after.loading || sample.after.skeleton || sample.after.rows !== 5) {
          throw new Error(scenario.name + ': commit files never settled ' + JSON.stringify(sample.after))
        }
        if (sample.cached.loading || sample.cached.skeleton || sample.cached.rows !== 5) {
          throw new Error(scenario.name + ': cached commit files did not paint instantly ' + JSON.stringify(sample.cached))
        }
      }
      if (scenario.name === 'switch-repo-back') {
        const samples = audit.switchSamples || []
        const back = samples.find((sample) => sample.label === 'back-sync')
        if (!back || !back.main || back.skeleton || back.title !== 'yebian') {
          throw new Error(scenario.name + ': cached repo did not paint instantly ' + JSON.stringify(back))
        }
      }
      if (scenario.name === 'operation-stability') {
        const frames = audit.switchSamples || []
        if (frames.length < 120) throw new Error(scenario.name + ': only ' + frames.length + ' frames sampled')
        const phases = ['switch-file', 'stage', 'unstage', 'stage-all', 'unstage-all', 'commit', 'history-list', 'history']
        const settled = new Map()
        for (const phase of phases) {
          const inPhase = frames.filter((frame) => frame.phase === phase)
          if (!inPhase.length) throw new Error(scenario.name + ': missing phase ' + phase)
          const started = inPhase[0].t
          const tail = inPhase.filter((frame) => frame.t >= started + 150)
          if (!tail.length) throw new Error(scenario.name + ': phase ' + phase + ' never settled')
          for (const key of ['content', 'main', 'detail', 'statusbar', 'tabs', 'badge']) {
            const values = [...new Set(tail.map((frame) => JSON.stringify(frame[key])))]
            if (values.length > 1) {
              throw new Error(scenario.name + ': ' + phase + ' ' + key + ' jumped ' + values.join(' | '))
            }
          }
          const expectedDetails = phase === 'history-list' ? 0 : 1
          if (tail.some((frame) => frame.detailCount !== expectedDetails)) {
            throw new Error(scenario.name + ': ' + phase + ' rendered ' + JSON.stringify(tail.find((frame) => frame.detailCount !== 1)))
          }
          if (phase === 'history-list') {
            const last = tail[tail.length - 1]
            if (!last.main || !last.content || last.main[2] !== last.content[2]) {
              throw new Error(scenario.name + ': history list is not full width ' + JSON.stringify(last))
            }
            if (last.empty || last.detail) {
              throw new Error(scenario.name + ': history list reserved a detail column ' + JSON.stringify(last))
            }
          }
          if (phase !== 'history') {
            for (const key of ['commit', 'statusItems']) {
              const values = [...new Set(tail.map((frame) => JSON.stringify(frame[key])))]
              if (values.length > 1) {
                throw new Error(scenario.name + ': ' + phase + ' ' + key + ' jumped ' + values.join(' | '))
              }
            }
          }
          if (tail.some((frame) => frame.skeleton)) {
            throw new Error(scenario.name + ': ' + phase + ' showed the old multi-row skeleton')
          }
          if (tail.some((frame) => frame.quiet)) {
            throw new Error(scenario.name + ': ' + phase + ' left a loading frame mounted')
          }
          settled.set(phase, tail[tail.length - 1])
        }
        const firstOpen = frames.filter((frame) => frame.phase === 'first-open')
        const diffFrame = firstOpen.find((frame) => frame.diff)
        if (!diffFrame) throw new Error(scenario.name + ': first open never loaded a diff')
        if (firstOpen.some((frame) => frame.skeleton)) {
          throw new Error(scenario.name + ': first open still rendered the old multi-row skeleton')
        }
        // The fixture answers in about 60ms; under the 250ms reveal delay the
        // quiet boot must never paint at all.
        if (firstOpen.some((frame) => frame.quiet)) {
          throw new Error(scenario.name + ': a sub-250ms load painted a loading frame')
        }
        for (const phase of ['switch-file', 'stage', 'unstage', 'stage-all', 'unstage-all', 'commit']) {
          const frame = settled.get(phase)
          const reference = settled.get('switch-file')
          for (const key of ['content', 'main', 'detail', 'statusbar', 'tabs', 'badge']) {
            if (JSON.stringify(frame[key]) !== JSON.stringify(reference[key])) {
              throw new Error(scenario.name + ': ' + phase + ' ' + key + ' differs from switch-file')
            }
          }
        }
        const committed = settled.get('commit')
        if (!committed.empty || committed.rows !== 0) {
          throw new Error(scenario.name + ': commit did not leave the steady empty detail ' + JSON.stringify(committed))
        }
        const history = settled.get('history')
        if (history.detailCount !== 1 || history.detail === null) {
          throw new Error(scenario.name + ': history lost the detail column ' + JSON.stringify(history))
        }
      }
      if (scenario.name === 'switch-repo-detail-stable') {
        const samples = audit.switchSamples || []
        if (samples.length < 20) throw new Error(scenario.name + ': switch samples missing')
        const reference = samples[0]
        for (const key of ['content', 'main', 'detail', 'commit', 'statusbar', 'tabs', 'badge', 'statusItems']) {
          const values = [...new Set(samples.map((sample) => JSON.stringify(sample[key])))]
          if (values.length > 1) throw new Error(scenario.name + ': ' + key + ' jumped ' + values.join(' | '))
        }
        const invalid = samples.find((sample) => sample.detailCount !== 1 || sample.skeleton || sample.empty)
        if (invalid) throw new Error(scenario.name + ': detail column flickered ' + JSON.stringify(invalid))
        if (samples.some((sample) => sample.spinner)) {
          throw new Error(scenario.name + ': repo switch painted a spinner over the old diff')
        }
        if (samples.some((sample) => sample.kicker.includes('正在切换'))) {
          throw new Error(scenario.name + ': repo switch replaced the detail kicker')
        }
        const headers = [...new Set(samples.map((sample) => sample.diffTitle + '|' + sample.diffPath + '|' + sample.kicker))]
        if (headers.length > 2) {
          throw new Error(scenario.name + ': detail header flashed through extra states ' + headers.join(' | '))
        }
        const settled = samples[samples.length - 1]
        if (settled.title !== 'model-platform-web') {
          throw new Error(scenario.name + ': switch never settled ' + JSON.stringify(settled))
        }
        if (JSON.stringify(reference.detail) !== JSON.stringify(settled.detail) || settled.empty) {
          throw new Error(scenario.name + ': reserved detail column was not preserved ' + JSON.stringify(settled))
        }
        if (!settled.diffTitle) {
          throw new Error(scenario.name + ': detail did not resolve to a file ' + JSON.stringify(settled))
        }
      }
      if (scenario.name === 'file-switch-stable') {
        const sample = audit.switchSamples || {}
        const frames = sample.samples || []
        if (frames.length < 20) throw new Error(scenario.name + ': frames missing')
        const reference = sample.before
        if (!reference || !reference.code || reference.empty) {
          throw new Error(scenario.name + ': file never opened ' + JSON.stringify(reference))
        }
        for (const key of ['content', 'main', 'detail', 'commit', 'statusbar']) {
          const values = [...new Set(frames.map((frame) => JSON.stringify(frame[key])))]
          if (values.length > 1) throw new Error(scenario.name + ': ' + key + ' jumped ' + values.join(' | '))
        }
        const invalid = frames.find((frame) => frame.detailCount !== 1 || frame.skeleton || frame.empty)
        if (invalid) throw new Error(scenario.name + ': right pane flickered ' + JSON.stringify(invalid))
        if (frames.some((frame) => frame.spinner)) {
          throw new Error(scenario.name + ': file switch painted a spinner over the old diff')
        }
        const headers = [...new Set(frames.map((frame) => frame.title + '|' + frame.diffPath + '|' + frame.kicker))]
        if (headers.length > 2) {
          throw new Error(scenario.name + ': detail header flashed through extra states ' + headers.join(' | '))
        }
        const during = frames.filter((frame) => frame.title === reference.title)
        if (!during.length) throw new Error(scenario.name + ': old diff was not held during load')
        if (!sample.after || sample.after.title === reference.title) {
          throw new Error(scenario.name + ': new diff never landed ' + JSON.stringify(sample.after))
        }
      }
      if (scenario.name === 'operation-race') {
        const sample = audit.switchSamples || {}
        if (sample.active !== sample.other || sample.diffTitle !== sample.other) {
          throw new Error(scenario.name + ': late status stole the selection ' + JSON.stringify(sample))
        }
        if (sample.detailCount !== 1 || sample.skeleton) {
          throw new Error(scenario.name + ': detail column flickered ' + JSON.stringify(sample))
        }
      }
      if (scenario.name === 'live-theme-switch' && audit.scrollThumb !== 'rgb(1 2 3 / 0.5)') {
        throw new Error(`${scenario.name}: host token bridge did not apply --scrollbar-thumb`)
      }
      console.log(scenario.name, JSON.stringify(audit))
    }
  } finally {
    client.socket.close()
    spawn('taskkill', ['/pid', String(browser.child.pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true,
    })
    vite.kill()
    await delay(800)
    try {
      fs.rmSync(browser.profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 })
    } catch {
      console.warn('left temporary browser profile at', browser.profile)
    }
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
