import type { GitDiff } from '../types'
import { highlight, type Token } from './highlight'

export type SideKind = 'ctx' | 'add' | 'del' | 'empty'

export interface DiffSide {
  no: number | null
  text: string
  kind: SideKind
  tokens: Token[]
}

export interface DiffRow {
  left: DiffSide
  right: DiffSide
}

export interface RowsBlock {
  kind: 'rows'
  rows: DiffRow[]
}

export interface FoldBlock {
  kind: 'fold'
  key: string
  count: number
  rows: DiffRow[]
}

export type DiffBlock = RowsBlock | FoldBlock

export interface DiffScope {
  icon: string
  label: string
}

export interface DiffView {
  blocks: DiffBlock[]
  scope: DiffScope | null
  lang: string
  full: boolean
}

interface PatchLine {
  kind: 'ctx' | 'add' | 'del'
  text: string
}

interface Hunk {
  oldStart: number
  newStart: number
  lines: PatchLine[]
}

const EXT_LANG: Record<string, string> = {
  vue: 'vue',
  svelte: 'vue',
  html: 'html',
  htm: 'html',
  xml: 'html',
  svg: 'html',
  css: 'css',
  scss: 'css',
  sass: 'css',
  less: 'css',
  js: 'js',
  mjs: 'js',
  cjs: 'js',
  jsx: 'js',
  ts: 'ts',
  tsx: 'ts',
  mts: 'ts',
  cts: 'ts',
  json: 'json',
  jsonc: 'json',
  md: 'md',
  markdown: 'md',
  mdx: 'md',
  rs: 'rust',
  py: 'python',
  rb: 'ruby',
  go: 'go',
  java: 'java',
  kt: 'kotlin',
  kts: 'kotlin',
  cs: 'csharp',
  sh: 'shell',
  bash: 'shell',
  zsh: 'shell',
  ps1: 'shell',
  yml: 'yaml',
  yaml: 'yaml',
  toml: 'toml',
  ini: 'toml',
  sql: 'text',
  txt: 'text',
}

export function detectLang(path: string): string {
  const clean = path.split('?')[0] || ''
  const name = clean.split('/').pop() || clean
  if (name.toLowerCase() === 'dockerfile') return 'shell'
  const dot = name.lastIndexOf('.')
  if (dot < 0) return 'text'
  return EXT_LANG[name.slice(dot + 1).toLowerCase()] || 'text'
}

export function splitLines(text: string): string[] {
  if (!text) return []
  const normalized = text.replace(/\r\n?/g, '\n')
  const lines = normalized.split('\n')
  if (lines.length && lines[lines.length - 1] === '') lines.pop()
  return lines
}

export function parseHunks(patch: string): Hunk[] {
  const hunks: Hunk[] = []
  let current: Hunk | null = null
  for (const raw of patch.split('\n')) {
    const header = raw.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/)
    if (header) {
      current = { oldStart: Number(header[1]) || 0, newStart: Number(header[2]) || 0, lines: [] }
      hunks.push(current)
      continue
    }
    if (!current) continue
    if (raw.startsWith('\\')) continue
    if (
      raw.startsWith('diff --git') ||
      raw.startsWith('index ') ||
      raw.startsWith('--- ') ||
      raw.startsWith('+++ ') ||
      raw.startsWith('new file') ||
      raw.startsWith('deleted file') ||
      raw.startsWith('old mode') ||
      raw.startsWith('new mode') ||
      raw.startsWith('similarity ') ||
      raw.startsWith('rename ') ||
      raw.startsWith('Binary files')
    ) {
      current = null
      continue
    }
    if (raw.startsWith('+')) current.lines.push({ kind: 'add', text: raw.slice(1) })
    else if (raw.startsWith('-')) current.lines.push({ kind: 'del', text: raw.slice(1) })
    else if (raw.startsWith(' ')) current.lines.push({ kind: 'ctx', text: raw.slice(1) })
    else if (raw === '') current.lines.push({ kind: 'ctx', text: '' })
  }
  return hunks
}

function ctxRow(oldNo: number | null, newNo: number | null, left: string, right: string): DiffRow {
  return {
    left: { no: oldNo, text: left, kind: 'ctx', tokens: [] },
    right: { no: newNo, text: right, kind: 'ctx', tokens: [] },
  }
}

function buildRows(hunks: Hunk[], oldLines: string[], newLines: string[], full: boolean): DiffRow[] {
  const rows: DiffRow[] = []
  let oldNo = 1
  let newNo = 1

  for (const hunk of hunks) {
    if (full) {
      while (oldNo < hunk.oldStart && oldNo <= oldLines.length) {
        rows.push(ctxRow(oldNo, newNo, oldLines[oldNo - 1] || '', newLines[newNo - 1] || ''))
        oldNo += 1
        newNo += 1
      }
    }
    if (hunk.oldStart > 0) oldNo = hunk.oldStart
    if (hunk.newStart > 0) newNo = hunk.newStart

    let deleted: Array<{ text: string; no: number }> = []
    let added: Array<{ text: string; no: number }> = []
    const flush = () => {
      const count = Math.max(deleted.length, added.length)
      for (let index = 0; index < count; index += 1) {
        const del = deleted[index]
        const add = added[index]
        rows.push({
          left: del
            ? { no: del.no, text: del.text, kind: 'del', tokens: [] }
            : { no: null, text: '', kind: 'empty', tokens: [] },
          right: add
            ? { no: add.no, text: add.text, kind: 'add', tokens: [] }
            : { no: null, text: '', kind: 'empty', tokens: [] },
        })
      }
      deleted = []
      added = []
    }

    for (const line of hunk.lines) {
      if (line.kind === 'del') {
        deleted.push({ text: full ? oldLines[oldNo - 1] || line.text : line.text, no: oldNo })
        oldNo += 1
      } else if (line.kind === 'add') {
        added.push({ text: full ? newLines[newNo - 1] || line.text : line.text, no: newNo })
        newNo += 1
      } else {
        flush()
        rows.push(
          ctxRow(
            oldNo,
            newNo,
            full ? oldLines[oldNo - 1] || line.text : line.text,
            full ? newLines[newNo - 1] || line.text : line.text,
          ),
        )
        oldNo += 1
        newNo += 1
      }
    }
    flush()
  }

  if (full) {
    while (oldNo <= oldLines.length) {
      rows.push(ctxRow(oldNo, newNo, oldLines[oldNo - 1] || '', newLines[newNo - 1] || ''))
      oldNo += 1
      newNo += 1
    }
  }
  return rows
}

export function buildBlocks(rows: DiffRow[]): DiffBlock[] {
  const blocks: DiffBlock[] = []
  const isContext = (row: DiffRow) => row.left.kind === 'ctx' && row.right.kind === 'ctx'
  let index = 0

  while (index < rows.length) {
    const current = rows[index]
    if (!current) break
    if (!isContext(current)) {
      let end = index
      while (end < rows.length) {
        const next = rows[end]
        if (!next || isContext(next)) break
        end += 1
      }
      blocks.push({ kind: 'rows', rows: rows.slice(index, end) })
      index = end
      continue
    }

    let end = index
    while (end < rows.length) {
      const next = rows[end]
      if (!next || !isContext(next)) break
      end += 1
    }
    const run = rows.slice(index, end)
    const atStart = index === 0
    const atEnd = end === rows.length
    let head = 0
    let tail = 0
    if (!atStart || !atEnd) {
      if (atStart) {
        tail = Math.min(2, run.length)
      } else if (atEnd) {
        head = Math.min(2, run.length)
      } else {
        head = Math.min(2, Math.floor(run.length / 2))
        tail = Math.min(2, run.length - head)
      }
    }
    const hidden = run.length - head - tail
    if (hidden >= 3) {
      if (head) blocks.push({ kind: 'rows', rows: run.slice(0, head) })
      blocks.push({
        kind: 'fold',
        key: `${run[0]?.left.no ?? 0}:${run[0]?.right.no ?? 0}:${run.length}`,
        count: hidden,
        rows: run.slice(head, run.length - tail),
      })
      if (tail) blocks.push({ kind: 'rows', rows: run.slice(run.length - tail) })
    } else {
      blocks.push({ kind: 'rows', rows: run })
    }
    index = end
  }
  return blocks
}

type Section = 'markup' | 'css' | 'js'

function sectionMap(lines: string[], lang: string): Section[] | null {
  if (lang !== 'vue' && lang !== 'html') return null
  let section: Section = 'markup'
  return lines.map((line) => {
    const lower = line.toLowerCase()
    if (section === 'markup' && /<style\b/.test(lower)) {
      if (!/<\/style>/.test(lower)) section = 'css'
      return 'markup'
    }
    if (section === 'markup' && /<script\b/.test(lower)) {
      if (!/<\/script>/.test(lower)) section = 'js'
      return 'markup'
    }
    if (section === 'css' && /<\/style>/.test(lower)) {
      section = 'markup'
      return 'css'
    }
    if (section === 'js' && /<\/script>/.test(lower)) {
      section = 'markup'
      return 'js'
    }
    return section
  })
}

function sectionLang(base: string, sections: Section[] | null, lineNo: number | null): string {
  if (!sections || !lineNo || lineNo < 1 || lineNo > sections.length) return base
  const section = sections[lineNo - 1]
  if (section === 'css') return 'css'
  if (section === 'js') return 'ts'
  return base
}

function decorate(rows: DiffRow[], lang: string, oldSections: Section[] | null, newSections: Section[] | null): void {
  for (const row of rows) {
    if (row.left.kind !== 'empty') {
      row.left.tokens = highlight(row.left.text, sectionLang(lang, oldSections, row.left.no))
    }
    if (row.right.kind !== 'empty') {
      row.right.tokens = highlight(row.right.text, sectionLang(lang, newSections, row.right.no))
    }
  }
}

function lastSelector(lines: string[], from: number, floor: number): string {
  for (let index = from; index >= floor; index -= 1) {
    const text = (lines[index] || '').trim()
    if (!text || text.startsWith('//') || text.startsWith('/*') || text.startsWith('*') || text.startsWith('@')) continue
    if (/\{\s*$/.test(text)) {
      return text.replace(/\s*\{\s*$/, '').slice(-64)
    }
  }
  return ''
}

function lastSymbol(lines: string[], from: number, floor: number): string {
  const patterns = [
    /^\s*(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/,
    /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/,
    /^\s*(?:export\s+)?class\s+([A-Za-z_$][\w$]*)/,
    /^\s*(?:export\s+)?interface\s+([A-Za-z_$][\w$]*)/,
    /^\s*(?:export\s+)?type\s+([A-Za-z_$][\w$]*)\s*=/,
    /^\s*(?:pub\s+)?(?:async\s+)?fn\s+([A-Za-z_]\w*)/,
    /^\s*def\s+([A-Za-z_]\w*)/,
    /^\s*func\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)/,
  ]
  for (let index = from; index >= floor; index -= 1) {
    const text = lines[index] || ''
    for (const pattern of patterns) {
      const match = text.match(pattern)
      const name = match?.[1]
      if (name) return name
    }
  }
  return ''
}

function lastTag(lines: string[], from: number, floor: number): string {
  for (let index = from; index >= floor; index -= 1) {
    const match = (lines[index] || '').match(/<([A-Za-z][\w-]*)/)
    const tag = match?.[1]
    if (tag) return tag
  }
  return ''
}

export function detectScope(lines: string[], lineNo: number, lang: string): DiffScope | null {
  if (!lines.length || lineNo < 1) return null
  const index = Math.min(lines.length - 1, lineNo - 1)

  if (lang === 'vue' || lang === 'html') {
    let styleStart = -1
    let styleAttrs = ''
    let scriptStart = -1
    for (let cursor = index; cursor >= 0; cursor -= 1) {
      const text = lines[cursor] || ''
      const style = text.match(/<style\b([^>]*)>/i)
      if (style && styleStart < 0) {
        const closed = lines.slice(cursor + 1, index + 1).some((line) => /<\/style>/i.test(line))
        if (!closed) {
          styleStart = cursor
          styleAttrs = (style[1] || '').trim().replace(/\s+/g, ' ')
        }
      }
      const script = text.match(/<script\b([^>]*)>/i)
      if (script && scriptStart < 0) {
        const closed = lines.slice(cursor + 1, index + 1).some((line) => /<\/script>/i.test(line))
        if (!closed) scriptStart = cursor
      }
      if (styleStart >= 0 || scriptStart >= 0) break
    }
    if (styleStart >= 0) {
      const selector = lastSelector(lines, index, styleStart + 1)
      const block = styleAttrs ? `style ${styleAttrs}` : 'style'
      return { icon: '{}', label: selector ? `${block} › ${selector}` : block }
    }
    if (scriptStart >= 0) {
      const symbol = lastSymbol(lines, index, scriptStart + 1)
      return symbol ? { icon: 'ƒ', label: symbol } : { icon: 'ƒ', label: 'script' }
    }
    const tag = lastTag(lines, index, 0)
    return tag ? { icon: '<>', label: tag } : null
  }

  if (lang === 'css') {
    const selector = lastSelector(lines, index, 0)
    return selector ? { icon: '{}', label: selector } : null
  }

  if (lang === 'json') {
    for (let cursor = index; cursor >= 0; cursor -= 1) {
      const match = (lines[cursor] || '').match(/^\s*"([^"]+)"\s*:/)
      const key = match?.[1]
      if (key) return { icon: '{}', label: key }
    }
    return null
  }

  const symbol = lastSymbol(lines, index, 0)
  return symbol ? { icon: 'ƒ', label: symbol } : null
}

export function buildDiffView(diff: GitDiff): DiffView {
  const lang = detectLang(diff.path)
  const hunks = parseHunks(diff.patch)
  const full =
    Boolean(diff.fullText) &&
    typeof diff.oldText === 'string' &&
    typeof diff.newText === 'string' &&
    !diff.truncated &&
    !diff.binary
  const oldLines = full ? splitLines(diff.oldText || '') : []
  const newLines = full ? splitLines(diff.newText || '') : []
  const rows = buildRows(hunks, oldLines, newLines, full)
  const oldSections = full ? sectionMap(oldLines, lang) : null
  const newSections = full ? sectionMap(newLines, lang) : null
  decorate(rows, lang, oldSections, newSections)
  const changed = rows.find((row) => row.left.kind === 'del' || row.right.kind === 'add')
  const lineNo = changed ? changed.right.no || changed.left.no || 0 : 0
  const scope = full && newLines.length ? detectScope(newLines, lineNo, lang) : null
  return { blocks: buildBlocks(rows), scope, lang, full }
}
