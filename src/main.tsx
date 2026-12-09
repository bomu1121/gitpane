import { render } from 'preact'

import { App } from './App'
import { paneClient } from './lib/transport'
import './styles.css'

const THEMES = ['neutral', 'warm', 'graphite', 'noblue']
const params = new URLSearchParams(window.location.search)

function colorValue(value: unknown): string {
  if (typeof value !== 'string') return ''
  const text = value.trim()
  if (text.length > 120) return ''
  return /^(#[0-9a-f]{3,8}|rgba?\(|hsla?\(|oklch\(|oklab\(|lab\(|lch\(|color\()/i.test(text)
    ? text
    : ''
}

function initialMode(): 'light' | 'dark' {
  const mode = params.get('mode')
  if (mode === 'light' || mode === 'dark') return mode
  if (embedded) return 'light'
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function initialTheme(): string {
  const theme = params.get('theme')
  return typeof theme === 'string' && THEMES.includes(theme) ? theme : 'neutral'
}

function applyTheme(theme: unknown, mode: unknown, background?: unknown): void {
  if (typeof theme !== 'string' || !THEMES.includes(theme)) return
  if (mode !== 'light' && mode !== 'dark') return
  const root = document.documentElement
  root.dataset.theme = theme
  root.dataset.mode = mode
  root.style.colorScheme = mode
  root.style.background =
    colorValue(background) ||
    colorValue(params.get('bg')) ||
    (mode === 'dark' ? '#151514' : '#f7f7f5')
  try {
    localStorage.setItem('wensu.pane.theme', theme)
    localStorage.setItem('wensu.pane.mode', mode)
    localStorage.setItem('gitpane.theme', theme)
    localStorage.setItem('gitpane.mode', mode)
  } catch {
    // The active theme still applies when storage is unavailable.
  }
}

const TOKEN_NAME = /^--[a-z0-9-]+$/

function applyTokens(tokens: unknown): void {
  if (!tokens || typeof tokens !== 'object' || Array.isArray(tokens)) return
  const root = document.documentElement
  let applied = 0
  for (const [name, value] of Object.entries(tokens as Record<string, unknown>)) {
    if (applied >= 80) break
    if (!TOKEN_NAME.test(name) || typeof value !== 'string' || !value) continue
    if (value.length > 240) continue
    root.style.setProperty(name, value)
    applied += 1
  }
}

// A first render before the stylesheet lands paints unstyled text (the
// visually-hidden "正在读取…" labels become a line of plain text). Wait for
// every linked stylesheet, then render, then tell the host it can drop its
// skeleton.
function stylesReady(): Promise<void> {
  const links = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'))
  return Promise.all(
    links.map(
      (link) =>
        new Promise<void>((resolve) => {
          if (link.sheet) {
            resolve()
            return
          }
          link.addEventListener('load', () => resolve(), { once: true })
          link.addEventListener('error', () => resolve(), { once: true })
        }),
    ),
  ).then(() => undefined)
}

// File icons use a bundled font. Give it a short, bounded head start so the
// first frame after the host skeleton already shows glyphs instead of a row of
// empty 16px boxes. Never let a slow font block the panel indefinitely.
async function iconFontReady(): Promise<void> {
  try {
    await Promise.race([
      document.fonts.load('16px seti'),
      new Promise<void>((resolve) => window.setTimeout(resolve, 400)),
    ])
  } catch {
    // A fallback font is still better than holding the panel back.
  }
}

const root = document.getElementById('app')
if (!root) throw new Error('GitPane root element is missing')

const embedded = window.parent !== window
let booted = false
let booting = false

async function boot(): Promise<void> {
  if (booted || booting) return
  booting = true
  await stylesReady()
  await iconFontReady()
  booted = true
  render(<App />, root as HTMLElement)
}

applyTheme(initialTheme(), initialMode())

paneClient.onTheme((theme) => {
  applyTheme(theme.theme, theme.mode, theme.tokens['--shell-surface'])
  applyTokens(theme.tokens)
  void boot()
})

if (embedded) {
  // The SDK falls back after a short timeout if the host does not answer.
  // Boot is also triggered by onTheme, so the usual path paints immediately.
  void paneClient.ready().then(() => boot())
}

if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('fixture')) {
  try {
    localStorage.removeItem('gitpane.activeRepo')
    localStorage.removeItem('gitpane.detailReserved')
  } catch {
    // The fixture still loads without storage.
  }
  const { installFixture } = await import('./lib/mock')
  installFixture()
  void boot()
}

if (!embedded) void boot()
