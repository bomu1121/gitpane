import { useEffect, useMemo, useRef, useState } from 'preact/hooks'

import { ChangesView, type SelectedFile } from './components/ChangesView'
import { CommitDetail } from './components/CommitDetail'
import { ContextMenu } from './components/ContextMenu'
import { DiffPane } from './components/DiffPane'
import { AddRepoDialog, ConfirmDialog, PullDialog, Toast } from './components/Dialogs'
import {
  ActionConfirmDialog,
  OutputDialog,
  PickerDialog,
  PromptDialog,
  type PickerItem,
} from './components/GitDialogs'
import { HistoryView } from './components/HistoryView'
import { Icon } from './components/Icons'
import { QuietLoad } from './lib/quiet-load'
import { RepoRail } from './components/RepoRail'
import { errorText, relativeTime } from './lib/format'
import { SCM_TITLE_MENU, type GitCommandId } from './lib/gitMenu'
import {
  branchLabel,
  gitActionFailure,
  gitActionSuccess,
  gitFailureText,
  gitSuccessText,
  operationLabel,
} from './lib/gitText'
import { onPaneActive, paneClient, rpc } from './lib/transport'
import type { ActionResult, CommitFile, FileChange, GitBranch, GitCommit, GitDiff, RepoStatus, RepoSummary } from './types'

const ACTIVE_KEY = 'gitpane.activeRepo'
const LIST_WIDTH_KEY = 'gitpane.listWidth'
const LIST_WIDTH_DEFAULT = 380
const LIST_WIDTH_MIN = 300
const LIST_WIDTH_MAX = 760
const DETAIL_WIDTH_MIN = 440
const SPLIT_QUERY = '(min-width: 1281px)'

type Tab = 'changes' | 'history'
type ToastState = { message: string; tone: 'ok' | 'error' | 'info' }
type PromptState = {
  title: string
  kicker?: string
  note?: string
  label: string
  placeholder?: string
  initial?: string
  confirmText?: string
  secondary?: {
    label: string
    placeholder?: string
    initial?: string
    browseLabel?: string
    browse?: () => Promise<string | null>
  }
  run: (value: string, second: string) => Promise<void> | void
}
type PickerState = {
  title: string
  kicker?: string
  note?: string
  items: PickerItem[]
  loading?: boolean
  emptyText?: string
  run: (value: string) => Promise<void> | void
}

function storedActive(): string {
  try {
    return localStorage.getItem(ACTIVE_KEY) || ''
  } catch {
    return ''
  }
}

function clampListWidth(width: number, available = Infinity): number {
  const ceiling = Number.isFinite(available)
    ? Math.min(LIST_WIDTH_MAX, Math.max(LIST_WIDTH_MIN, Math.floor(available - DETAIL_WIDTH_MIN)))
    : LIST_WIDTH_MAX
  return Math.round(Math.min(Math.max(width, LIST_WIDTH_MIN), ceiling))
}

function storedListWidth(): number {
  try {
    const value = Number(localStorage.getItem(LIST_WIDTH_KEY))
    return Number.isFinite(value) && value > 0 ? clampListWidth(value) : LIST_WIDTH_DEFAULT
  } catch {
    return LIST_WIDTH_DEFAULT
  }
}

export function App() {
  const [repos, setRepos] = useState<RepoSummary[]>([])
  const [activeId, setActiveId] = useState('')
  const [status, setStatus] = useState<RepoStatus | null>(null)
  const [commits, setCommits] = useState<GitCommit[]>([])
  const [tab, setTab] = useState<Tab>('changes')
  const [selectedFile, setSelectedFile] = useState<SelectedFile | null>(null)
  const [selectedCommit, setSelectedCommit] = useState<GitCommit | null>(null)
  const [diffScope, setDiffScope] = useState<'worktree' | 'commit'>('worktree')
  const [diff, setDiff] = useState<GitDiff | null>(null)
  const [diffLoading, setDiffLoading] = useState(false)
  const [diffError, setDiffError] = useState('')
  const [diffKicker, setDiffKicker] = useState('')
  const [busy, setBusy] = useState('')
  const [loadingRepos, setLoadingRepos] = useState(true)
  const [loadingStatus, setLoadingStatus] = useState(false)
  const [statusError, setStatusError] = useState('')
  const [loadingLog, setLoadingLog] = useState(false)
  const [toast, setToast] = useState<ToastState | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const [pullOpen, setPullOpen] = useState(false)
  const [pullMenuOpen, setPullMenuOpen] = useState(false)
  const [moreAnchor, setMoreAnchor] = useState<{ x: number; y: number } | null>(null)
  const [messages, setMessages] = useState<Record<string, string>>({})
  const [prompt, setPrompt] = useState<PromptState | null>(null)
  const [picker, setPicker] = useState<PickerState | null>(null)
  const [outputOpen, setOutputOpen] = useState(false)
  const [outputText, setOutputText] = useState('')
  const [confirmAction, setConfirmAction] = useState<{
    title: string
    note: string
    confirmText: string
    run: () => Promise<void>
  } | null>(null)
  const [branches, setBranches] = useState<GitBranch[]>([])
  const [branchesLoading, setBranchesLoading] = useState(false)
  const [confirmRepo, setConfirmRepo] = useState<RepoSummary | null>(null)
  const [lastRefresh, setLastRefresh] = useState(Date.now())
  const [clock, setClock] = useState(Date.now())
  const [active, setActive] = useState(true)
  const [listWidth, setListWidth] = useState(storedListWidth)
  const [resizingList, setResizingList] = useState(false)
  const [wideSplit, setWideSplit] = useState(() =>
    typeof window === 'undefined' ? true : window.matchMedia(SPLIT_QUERY).matches,
  )
  const diffSeq = useRef(0)
  const selectedFileRef = useRef<SelectedFile | null>(null)
  const activeIdRef = useRef('')
  const pendingRepoDetail = useRef(false)
  const preserveDetailEffect = useRef(false)
  const statusCache = useRef(new Map<string, RepoStatus>())
  const commitsCache = useRef(new Map<string, GitCommit[]>())
  const logLoaded = useRef(new Set<string>())
  const prefetching = useRef(false)
  const hiddenRef = useRef(false)
  const pullMenuRef = useRef<HTMLDivElement | null>(null)
  const moreButtonRef = useRef<HTMLButtonElement | null>(null)
  const contentRef = useRef<HTMLDivElement | null>(null)
  const appRef = useRef<HTMLDivElement | null>(null)
  const listDrag = useRef<{ startX: number; startWidth: number } | null>(null)
  const paintedOnce = useRef(false)
  const stableLayout = useRef({ width: 0, height: 0, main: 0, detail: 0 })
  const viewportFrozen = useRef(false)

  function snapshotStableLayout(): void {
    if (viewportFrozen.current) return
    const content = contentRef.current
    if (!content || window.innerWidth < 320 || window.innerHeight < 240) return
    const main = content.querySelector<HTMLElement>('.gp-content-main')?.getBoundingClientRect().width || 0
    const detail = content.querySelector<HTMLElement>('.gp-detail')?.getBoundingClientRect().width || 0
    stableLayout.current = { width: window.innerWidth, height: window.innerHeight, main, detail }
  }

  function freezeViewport(): void {
    const app = appRef.current
    const content = contentRef.current
    const stable = stableLayout.current
    if (!app || !content || !stable.width || !stable.main || !stable.detail) return
    viewportFrozen.current = true
    app.style.width = `${stable.width}px`
    app.style.height = `${stable.height}px`
    app.classList.add('is-viewport-frozen')
    content.style.setProperty('--gp-freeze-main', `${stable.main}px`)
    content.style.setProperty('--gp-freeze-detail', `${stable.detail}px`)
  }

  function releaseViewportFreeze(): void {
    if (!viewportFrozen.current) return
    viewportFrozen.current = false
    const app = appRef.current
    const content = contentRef.current
    if (app) {
      app.style.width = ''
      app.style.height = ''
      app.classList.remove('is-viewport-frozen')
    }
    if (content) {
      content.style.removeProperty('--gp-freeze-main')
      content.style.removeProperty('--gp-freeze-detail')
    }
  }

  const activeRepo = repos.find((repo) => repo.id === activeId) || null
  const upstream = status?.upstream || activeRepo?.upstream || ''
  const message = messages[activeId] || ''

  function updateMessage(value: string): void {
    const id = activeIdRef.current
    setMessages((current) => ({ ...current, [id]: value }))
  }

  useEffect(() => {
    activeIdRef.current = activeId
  }, [activeId])

  // Do not release the host skeleton on the plugin's own StartupSkeleton or
  // status placeholder. Wait until the first repo and its status have landed,
  // or until startup has settled on the empty state.
  useEffect(() => {
    if (paintedOnce.current || loadingRepos) return
    if (activeRepo && loadingStatus) return
    if (activeRepo && !status && !statusError) return
    paintedOnce.current = true
    requestAnimationFrame(() => {
      requestAnimationFrame(() => paneClient.markPainted())
    })
  }, [loadingRepos, loadingStatus, activeRepo, status, statusError])

  useEffect(() => {
    selectedFileRef.current = selectedFile
  }, [selectedFile])

  useEffect(() => {
    const query = window.matchMedia(SPLIT_QUERY)
    let timer = 0
    const apply = () => {
      // Windows minimize/restore animates the WebView through transient
      // viewport sizes (for example 1071px and then 35x14 before the real
      // 1607px frame). Letting those flip the split state makes the detail
      // pane grow and snap back on restore, so only commit a settled size.
      if (window.innerWidth < 320 || window.innerHeight < 240) return
      setWideSplit(query.matches)
    }
    const sync = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(apply, 200)
    }
    sync()
    query.addEventListener('change', sync)
    return () => {
      window.clearTimeout(timer)
      query.removeEventListener('change', sync)
    }
  }, [])

  // Windows restore animates through 1071px and even 35x14 before the real
  // viewport returns. Freeze the last settled layout for those frames so the
  // detail pane is clipped by the window instead of reflowing and snapping back.
  useEffect(() => {
    let settleTimer = 0
    let snapshotFrame = 0
    const scheduleSnapshot = (delay = 300) => {
      window.clearTimeout(settleTimer)
      settleTimer = window.setTimeout(() => {
        snapshotFrame = window.requestAnimationFrame(snapshotStableLayout)
      }, delay)
    }
    const onResize = () => {
      const width = window.innerWidth
      const height = window.innerHeight
      const stable = stableLayout.current
      const transient =
        Boolean(stable.width) &&
        (width < 320 || height < 240 || (stable.width >= 900 && width < stable.width * 0.8 && height <= stable.height + 1))
      if (transient) {
        if (!viewportFrozen.current) freezeViewport()
        window.clearTimeout(settleTimer)
        settleTimer = window.setTimeout(() => {
          if (window.innerWidth < stable.width * 0.95 || window.innerHeight < stable.height * 0.95) {
            releaseViewportFreeze()
            scheduleSnapshot()
          }
        }, 320)
        return
      }
      if (viewportFrozen.current) releaseViewportFreeze()
      scheduleSnapshot()
    }
    scheduleSnapshot(0)
    window.addEventListener('resize', onResize)
    return () => {
      window.clearTimeout(settleTimer)
      window.cancelAnimationFrame(snapshotFrame)
      window.removeEventListener('resize', onResize)
      releaseViewportFreeze()
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(LIST_WIDTH_KEY, String(listWidth))
      } catch {
        // The current session still keeps the chosen width without storage.
      }
    }, 120)
    return () => window.clearTimeout(timer)
  }, [listWidth])

  useEffect(() => {
    if (!wideSplit) return
    const node = contentRef.current
    if (!node) return
    const fit = () => {
      const available = node.getBoundingClientRect().width
      if (available > 0) setListWidth((current) => clampListWidth(current, available))
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(node)
    return () => observer.disconnect()
  }, [wideSplit, activeId])

  useEffect(() => {
    if (!resizingList) return
    document.body.classList.add('gp-resizing')
    return () => document.body.classList.remove('gp-resizing')
  }, [resizingList])

  useEffect(() => {
    if (!pullMenuOpen) return
    function onPointerDown(event: PointerEvent): void {
      if (pullMenuRef.current?.contains(event.target as Node)) return
      setPullMenuOpen(false)
    }
    window.addEventListener('pointerdown', onPointerDown, true)
    return () => window.removeEventListener('pointerdown', onPointerDown, true)
  }, [pullMenuOpen])

  function adoptRepo(id: string): void {
    setPullMenuOpen(false)
    activeIdRef.current = id
    setActiveId(id)
    setStatus(statusCache.current.get(id) ?? null)
    setCommits(commitsCache.current.get(id) ?? [])
  }

  function selectRepo(id: string): void {
    if (id === activeIdRef.current) return
    setPullMenuOpen(false)
    setMoreAnchor(null)
    diffSeq.current += 1
    setSelectedCommit(null)
    const keepDetail = Boolean(selectedFileRef.current)
    pendingRepoDetail.current = keepDetail
    preserveDetailEffect.current = keepDetail
    if (!keepDetail) {
      setSelectedFile(null)
      setDiff(null)
      setDiffError('')
      setDiffKicker('')
      setDiffLoading(false)
    }
    // With a diff already open, leave the entire detail pane untouched. Even
    // a kicker/spinner swap is a visible flicker while the next repo answers;
    // the old patch and its header stay until a new diff is ready to paint.
    adoptRepo(id)
    const warm = statusCache.current.get(id)
    if (warm) resolveDetailForRepo(warm)
  }

  function showToast(message: string, tone: 'ok' | 'error' | 'info' = 'info'): void {
    setToast({ message, tone })
  }

  function applyStatus(next: RepoStatus): void {
    statusCache.current.set(next.id, next)
    setRepos((current) => current.map((repo) => (repo.id === next.id ? { ...repo, ...next } : repo)))
    if (next.id === activeIdRef.current) {
      setStatus(next)
      setLastRefresh(Date.now())
    }
  }

  async function refreshRepos(): Promise<RepoSummary[]> {
    const list = await rpc<RepoSummary[]>('summary')
    setRepos(list)
    const current = activeIdRef.current
    const saved = storedActive()
    const nextId =
      current && list.some((repo) => repo.id === current)
        ? current
        : saved && list.some((repo) => repo.id === saved)
          ? saved
          : list[0]?.id || ''
    if (nextId !== current) adoptRepo(nextId)
    setLastRefresh(Date.now())
    return list
  }

  async function loadStatus(id = activeId): Promise<RepoStatus | null> {
    if (!id) return null
    setLoadingStatus(true)
    try {
      const next = await rpc<RepoStatus>('status', { id })
      setStatusError('')
      applyStatus(next)
      return next
    } catch (cause) {
      setStatusError(errorText(cause))
      showToast(errorText(cause), 'error')
      return null
    } finally {
      setLoadingStatus(false)
    }
  }

  async function loadLog(id = activeId): Promise<void> {
    if (!id) return
    setLoadingLog(true)
    try {
      const next = await rpc<GitCommit[]>('log', { id, limit: 160 })
      commitsCache.current.set(id, next)
      logLoaded.current.add(id)
      if (id === activeIdRef.current) setCommits(next)
    } catch (cause) {
      showToast(errorText(cause), 'error')
    } finally {
      setLoadingLog(false)
    }
  }

  // Switching repos should reuse a warm snapshot instead of rebuilding the
  // right pane. Load the other repos once, in the background, so the first
  // click on each rail row has no skeleton flash.
  async function prefetchOthers(list: RepoSummary[]): Promise<void> {
    if (prefetching.current) return
    prefetching.current = true
    try {
      for (const repo of list) {
        if (repo.error || repo.id === activeIdRef.current) continue
        if (statusCache.current.has(repo.id)) continue
        try {
          const next = await rpc<RepoStatus>('status', { id: repo.id })
          statusCache.current.set(next.id, next)
        } catch {
          // The repo reports its own error when it is selected.
        }
      }
    } finally {
      prefetching.current = false
    }
  }

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const list = await rpc<RepoSummary[]>('summary')
        if (cancelled) return
        setRepos(list)
        const saved = storedActive()
        setActiveId((current) => {
          if (current && list.some((repo) => repo.id === current)) return current
          if (saved && list.some((repo) => repo.id === saved)) return saved
          return list[0]?.id || ''
        })
        setLastRefresh(Date.now())
        if (list.length > 1) {
          window.setTimeout(() => void prefetchOthers(list), 500)
        }
      } catch (cause) {
        if (!cancelled) showToast(errorText(cause), 'error')
      } finally {
        if (!cancelled) setLoadingRepos(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    try {
      if (activeId) localStorage.setItem(ACTIVE_KEY, activeId)
    } catch {
      // The panel still works when local storage is unavailable.
    }
    if (preserveDetailEffect.current) {
      preserveDetailEffect.current = false
    } else {
      diffSeq.current += 1
      setSelectedFile(null)
      setSelectedCommit(null)
      setDiff(null)
      setDiffError('')
      setDiffKicker('')
      setDiffLoading(false)
    }
    setStatusError('')
    if (!activeId) {
      setStatus(null)
      setCommits([])
      return
    }
    // Keep the pane stable while git answers: reuse the last known snapshot for
    // this repo instead of blanking the whole surface to a spinner.
    setStatus((current) => (current && current.id === activeId ? current : (statusCache.current.get(activeId) ?? null)))
    setCommits(commitsCache.current.get(activeId) ?? [])
    let cancelled = false
    setLoadingStatus(true)
    ;(async () => {
      try {
        const next = await rpc<RepoStatus>('status', { id: activeId })
        statusCache.current.set(next.id, next)
        if (!cancelled) {
          setStatusError('')
          applyStatus(next)
          resolveDetailForRepo(next)
        }
      } catch (cause) {
        if (!cancelled) {
          setStatusError(errorText(cause))
          if (pendingRepoDetail.current) {
            pendingRepoDetail.current = false
            setDiffKicker('')
            closeFile()
          }
          showToast(errorText(cause), 'error')
        }
      } finally {
        if (!cancelled) setLoadingStatus(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [activeId])

  useEffect(() => {
    if (tab !== 'history' || !activeId) return
    let cancelled = false
    setLoadingLog(true)
    ;(async () => {
      try {
        const next = await rpc<GitCommit[]>('log', {
          id: activeId,
          limit: 160,
        })
        commitsCache.current.set(activeId, next)
        logLoaded.current.add(activeId)
        if (!cancelled) setCommits(next)
      } catch (cause) {
        if (!cancelled) showToast(errorText(cause), 'error')
      } finally {
        if (!cancelled) setLoadingLog(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [activeId, tab])

  useEffect(() => {
    if (!active) return
    const timer = window.setInterval(() => setClock(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [active])

  // The host keeps the iframe mounted while the user works elsewhere. Coming
  // back should reuse the last painted surface and refresh quietly in place,
  // never re-enter the startup skeleton.
  useEffect(() => {
    return onPaneActive((activeNow) => {
      if (!activeNow) {
        hiddenRef.current = true
        setActive(false)
        return
      }
      const returning = hiddenRef.current
      hiddenRef.current = false
      setActive(true)
      if (!returning) return
      setClock(Date.now())
      void (async () => {
        try {
          const list = await refreshRepos()
          const id = activeIdRef.current
          if (!id) return
          await loadStatus(id)
          if (tab === 'history') await loadLog(id)
          void prefetchOthers(list)
        } catch {
          // A manual refresh stays available in the title bar.
        }
      })()
    })
  }, [tab])

  useEffect(() => {
    function onKey(event: KeyboardEvent): void {
      if (event.key !== 'Escape') return
      if (pullOpen) {
        setPullOpen(false)
        event.stopPropagation()
      } else if (pullMenuOpen) {
        setPullMenuOpen(false)
        event.stopPropagation()
      } else if (addOpen) {
        setAddOpen(false)
        event.stopPropagation()
      } else if (confirmRepo) {
        setConfirmRepo(null)
        event.stopPropagation()
      } else if (selectedFile) {
        closeFile()
        event.stopPropagation()
      } else if (selectedCommit) {
        setSelectedCommit(null)
        event.stopPropagation()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pullOpen, pullMenuOpen, addOpen, confirmRepo, selectedFile, selectedCommit])

  const refreshAge = useMemo(() => relativeTime(Math.floor(lastRefresh / 1000)), [lastRefresh, clock])

  async function loadDiff(file: SelectedFile, keepContent = false, silent = false): Promise<void> {
    const seq = ++diffSeq.current
    const repoId = activeIdRef.current
    setDiffError('')
    if (!keepContent) setDiff(null)
    // A silent repo switch also cancels any spinner left by an in-flight file
    // diff; otherwise its stale `loading` flag would outlive the request.
    setDiffLoading(!silent)
    try {
      const next = await rpc<GitDiff>('diff', {
        id: repoId,
        path: file.path,
        staged: file.staged,
      })
      if (seq === diffSeq.current && repoId === activeIdRef.current) {
        setDiff(next)
        setDiffKicker('')
      }
    } catch (cause) {
      if (seq === diffSeq.current && repoId === activeIdRef.current) {
        setDiffError(errorText(cause))
        setDiffKicker('')
      }
    } finally {
      if (!silent && seq === diffSeq.current && repoId === activeIdRef.current) setDiffLoading(false)
    }
  }

  async function openFile(file: SelectedFile): Promise<void> {
    // Re-clicking the row that is already open must not throw the pane back to
    // a loading state; nothing changed, so there is nothing to fetch.
    // The status round trip is async. Resolve against the row that is selected
    // now, not the row that was selected when the operation started.
    const current = selectedFileRef.current
    if (current && current.path === file.path && current.staged === file.staged && diff && !diffError) return
    setSelectedCommit(null)
    setDiffScope('worktree')
    setSelectedFile(file)
    // Keep the previous patch on screen while the next one loads. The header
    // also stays on the previous file until the new diff lands, so a file
    // switch is one atomic swap instead of skeleton -> content.
    void loadDiff(file, Boolean(diff && !diffError))
  }

  function entryStaged(file: FileChange): boolean {
    return Boolean(file.index) && file.index !== '.' && file.index !== ' '
  }

  function entryWorking(file: FileChange): boolean {
    return file.untracked || (Boolean(file.worktree) && file.worktree !== '.' && file.worktree !== ' ')
  }

  function targetForFile(file: FileChange, current: SelectedFile | null): SelectedFile | null {
    const staged = entryStaged(file)
    const working = entryWorking(file)
    if (!staged && !working) return null
    if (current && current.staged && staged) return { path: file.path, staged: true }
    if (current && !current.staged && working) return { path: file.path, staged: false }
    if (staged) return { path: file.path, staged: true }
    return { path: file.path, staged: false }
  }

  function resolveDetailForRepo(next: RepoStatus | null): void {
    if (!pendingRepoDetail.current || !next || next.id !== activeIdRef.current) return
    pendingRepoDetail.current = false
    const current = selectedFileRef.current
    const same = current ? next.files.find((file) => file.path === current.path) : null
    const entry =
      same ||
      next.files.find((file) => entryStaged(file)) ||
      next.files.find((file) => entryWorking(file)) ||
      next.files[0]
    const target = entry ? targetForFile(entry, same ? current : null) : null
    if (!target) {
      setDiffKicker('')
      closeFile()
      return
    }
    setDiffScope('worktree')
    setSelectedFile(target)
    void loadDiff(target, true, true)
  }

  // Staging used to close the detail pane, which made the list jump from a
  // split layout back to full width. Resolve the file in the new status and
  // keep the same pane open on the matching side of the index instead.
  function syncOpenDiff(
    next: RepoStatus | null,
    paths: string[] | null,
    prefer: 'staged' | 'worktree',
  ): void {
    const current = selectedFileRef.current
    if (!current) return
    if (paths && !paths.includes(current.path)) return
    const entry = next?.files.find((file) => file.path === current.path)
    if (!entry) {
      closeFile()
      return
    }
    const staged = entryStaged(entry)
    const working = entryWorking(entry)
    const target: SelectedFile | null =
      prefer === 'staged'
        ? staged
          ? { path: current.path, staged: true }
          : working
            ? { path: current.path, staged: false }
            : null
        : working
          ? { path: current.path, staged: false }
          : staged
            ? { path: current.path, staged: true }
            : null
    if (!target) {
      closeFile()
      return
    }
    setDiffScope('worktree')
    setSelectedFile(target)
    void loadDiff(target, true)
  }

  async function openCommitFile(file: CommitFile): Promise<void> {
    if (!selectedCommit) return
    const commit = selectedCommit
    // A commit detail and a file diff must never be mounted side by side; two
    // 52% panes overflow the content row.
    setSelectedCommit(null)
    setDiffScope('commit')
    setSelectedFile({ path: file.path, staged: false })
    setDiffKicker('提交差异')
    setDiff(null)
    setDiffError('')
    setDiffLoading(true)
    const seq = ++diffSeq.current
    const repoId = activeId
    const hash = commit.hash
    try {
      const next = await rpc<GitDiff>('commitDiff', {
        id: repoId,
        hash,
        path: file.path,
      })
      if (seq === diffSeq.current && repoId === activeIdRef.current) setDiff(next)
    } catch (cause) {
      if (seq === diffSeq.current && repoId === activeIdRef.current) setDiffError(errorText(cause))
    } finally {
      if (seq === diffSeq.current && repoId === activeIdRef.current) setDiffLoading(false)
    }
  }

  function closeFile(): void {
    diffSeq.current += 1
    setDiffScope('worktree')
    setSelectedFile(null)
    setDiff(null)
    setDiffError('')
    setDiffKicker('')
    setDiffLoading(false)
  }

  async function stage(paths: string[]): Promise<void> {
    if (!activeId || !paths.length) return
    setBusy('stage')
    try {
      await rpc<null>('stage', { id: activeId, paths })
      const next = await loadStatus(activeId)
      syncOpenDiff(next, paths, 'staged')
    } catch (cause) {
      showToast(errorText(cause), 'error')
    } finally {
      setBusy('')
    }
  }

  async function unstage(paths: string[]): Promise<void> {
    if (!activeId || !paths.length) return
    setBusy('unstage')
    try {
      await rpc<null>('unstage', { id: activeId, paths })
      const next = await loadStatus(activeId)
      syncOpenDiff(next, paths, 'worktree')
    } catch (cause) {
      showToast(errorText(cause), 'error')
    } finally {
      setBusy('')
    }
  }

  async function stageAll(): Promise<void> {
    if (!activeId) return
    setBusy('stageAll')
    try {
      await rpc<null>('stageAll', { id: activeId })
      const next = await loadStatus(activeId)
      syncOpenDiff(next, null, 'staged')
    } catch (cause) {
      showToast(errorText(cause), 'error')
    } finally {
      setBusy('')
    }
  }

  async function unstageAll(): Promise<void> {
    if (!activeId) return
    setBusy('unstageAll')
    try {
      await rpc<null>('unstageAll', { id: activeId })
      const next = await loadStatus(activeId)
      syncOpenDiff(next, null, 'worktree')
    } catch (cause) {
      showToast(errorText(cause), 'error')
    } finally {
      setBusy('')
    }
  }

  async function commit(
    text: string,
    flags: { all?: boolean; amend?: boolean; signoff?: boolean } = {},
  ): Promise<boolean> {
    if (!activeId) return false
    setBusy('commit')
    try {
      const result = await rpc<ActionResult>('commit', {
        id: activeId,
        message: text,
        ...flags,
      })
      if (!result.ok) throw new Error(gitFailureText('提交', result.output, '提交失败'))
      showToast(gitSuccessText('commit', result.output, '已提交'), 'ok')
      updateMessage('')
      const next = await loadStatus(activeId)
      syncOpenDiff(next, null, 'worktree')
      if (tab === 'history') await loadLog(activeId)
      return true
    } catch (cause) {
      showToast(errorText(cause), 'error')
      return false
    } finally {
      setBusy('')
    }
  }

  async function fetchRepo(options: { prune?: boolean; all?: boolean } = {}): Promise<void> {
    if (!activeId) return
    setBusy('fetch')
    try {
      const result = await rpc<ActionResult>('fetch', { id: activeId, ...options })
      if (!result.ok) throw new Error(gitFailureText('获取', result.output, '获取失败'))
      showToast(
        gitSuccessText(
          'fetch',
          result.output,
          options.all ? '已从所有远端获取更新' : '已获取远端更新',
          { all: options.all },
        ),
        'ok',
      )
      await loadStatus(activeId)
    } catch (cause) {
      showToast(errorText(cause), 'error')
    } finally {
      setBusy('')
    }
  }

  async function openPullDialog(): Promise<void> {
    if (!activeId) return
    setPullMenuOpen(false)
    setPullOpen(true)
    setBranches([])
    setBranchesLoading(true)
    try {
      const list = await rpc<GitBranch[]>('branches', { id: activeId })
      setBranches(list)
    } catch (cause) {
      showToast(errorText(cause), 'error')
    } finally {
      setBranchesLoading(false)
    }
  }

  async function refreshAfterPull(id: string): Promise<void> {
    await Promise.all([refreshRepos(), loadStatus(id)])
    if (tab === 'history' && activeIdRef.current === id) await loadLog(id)
  }

  async function pullCurrent(rebase = false): Promise<void> {
    if (!activeId || busy) return
    const id = activeId
    setBusy('pull')
    try {
      const result = await rpc<ActionResult>('pull', { id, rebase })
      if (!result.ok) throw new Error(gitFailureText('拉取', result.output, '拉取失败'))
      showToast(
        gitSuccessText('pull', result.output, rebase ? '已变基拉取更新' : '已拉取更新'),
        'ok',
      )
      await refreshAfterPull(id)
    } catch (cause) {
      showToast(errorText(cause), 'error')
      await loadStatus(id)
    } finally {
      setBusy('')
    }
  }

  async function pullFrom(remote: string, branch: string): Promise<void> {
    if (!activeId) return
    const id = activeId
    setBusy('pull')
    try {
      const result = await rpc<ActionResult>('pull', {
        id,
        remote,
        branch,
      })
      if (!result.ok) throw new Error(gitFailureText('拉取', result.output, '拉取失败'))
      setPullOpen(false)
      showToast(
        gitSuccessText('pullFrom', result.output, `已从 ${remote}/${branch} 合并到当前分支`),
        'ok',
      )
      await refreshAfterPull(id)
    } catch (cause) {
      showToast(errorText(cause), 'error')
      await loadStatus(id)
    } finally {
      setBusy('')
    }
  }

  async function addRepo(path: string): Promise<boolean> {
    if (!path) return false
    setBusy('add')
    try {
      const added = await rpc<RepoSummary>('addRepo', { path })
      await refreshRepos()
      adoptRepo(added.id)
      setAddOpen(false)
      showToast(`已添加 ${added.name}`, 'ok')
      return true
    } catch (cause) {
      showToast(errorText(cause), 'error')
      return false
    } finally {
      setBusy('')
    }
  }

  async function pickRepo(): Promise<string | null> {
    try {
      return await rpc<string | null>('pickRepoFolder')
    } catch (cause) {
      showToast(errorText(cause), 'error')
      return null
    }
  }

  async function removeRepo(): Promise<void> {
    if (!confirmRepo) return
    setBusy('remove')
    try {
      await rpc<boolean>('removeRepo', { id: confirmRepo.id })
      const removed = confirmRepo
      setConfirmRepo(null)
      const list = await refreshRepos()
      if (removed.id === activeId) {
        setStatus(null)
        adoptRepo(list[0]?.id || '')
      }
      showToast(`已从列表移除 ${removed.name}`, 'ok')
    } catch (cause) {
      showToast(errorText(cause), 'error')
    } finally {
      setBusy('')
    }
  }

  async function refreshAll(): Promise<void> {
    if (busy === 'refresh') return
    setBusy('refresh')
    try {
      await refreshRepos()
      if (activeId) {
        await loadStatus(activeId)
        if (tab === 'history') await loadLog(activeId)
      }
    } catch (cause) {
      showToast(errorText(cause), 'error')
    } finally {
      setBusy('')
    }
  }

  async function refreshAfterAction(id: string): Promise<void> {
    await Promise.all([refreshRepos(), loadStatus(id)])
    if (tab === 'history' && activeIdRef.current === id) await loadLog(id)
  }

  async function refreshOutput(): Promise<void> {
    try {
      setOutputText(await rpc<string>('gitOutput'))
    } catch (cause) {
      showToast(errorText(cause), 'error')
    }
  }

  async function runAction(
    op: string,
    params: Record<string, unknown> = {},
  ): Promise<ActionResult | null> {
    const id = activeIdRef.current
    if (!id) return null
    setBusy('action')
    try {
      const result = await rpc<ActionResult>('gitAction', { id, op, ...params })
      if (!result.ok) throw new Error(gitActionFailure(op, result.output, params))
      showToast(gitActionSuccess(op, result.output, params), 'ok')
      await refreshAfterAction(id)
      return result
    } catch (cause) {
      showToast(errorText(cause), 'error')
      if (activeIdRef.current === id) await loadStatus(id)
      return null
    } finally {
      setBusy('')
    }
  }

  async function branchList(): Promise<GitBranch[]> {
    const id = activeIdRef.current
    if (!id) return []
    const list = await rpc<GitBranch[]>('branches', { id })
    setBranches(list)
    return list
  }

  function branchItems(list: GitBranch[], remoteOnly = false): PickerItem[] {
    return list
      .filter((branch) => !branch.name.endsWith('/HEAD'))
      .filter((branch) => (remoteOnly ? branch.kind === 'remote' : true))
      .map((branch) => ({
        value: branch.name,
        label: branch.name,
        detail: branch.kind === 'remote' ? '远程' : branch.current ? '当前' : '本地',
      }))
  }

  // `git checkout <short-name>` is the host's own checkout contract: the Rust
  // service only runs `checkout` with the ref we pass, and validates it with
  // `required_ref`. For a remote branch we therefore pass its short name so
  // git can create the usual local tracking branch; we never invent a
  // `checkout -b`/`--track` command in the plugin.
  function checkoutTarget(branch: GitBranch): string {
    return branch.kind === 'remote' && branch.remote && branch.name.startsWith(`${branch.remote}/`)
      ? branch.name.slice(branch.remote.length + 1)
      : branch.name
  }

  function checkoutItems(list: GitBranch[]): PickerItem[] {
    return list
      .filter((branch) => !branch.name.endsWith('/HEAD') && !branch.full.endsWith('/HEAD'))
      // Local branches win over their remote twin. The host already sorts
      // local first, but the dedupe below must not depend on that ordering.
      .slice()
      .sort((left, right) => Number(left.kind === 'remote') - Number(right.kind === 'remote'))
      .map((branch) => ({
        value: checkoutTarget(branch),
        label: branch.name,
        detail: branch.current ? '当前' : undefined,
        group: branch.kind === 'remote' ? `远程 · ${branch.remote || 'origin'}` : '本地',
        groupCollapsed: branch.kind === 'remote',
      }))
      .filter((item, index, all) => all.findIndex((other) => other.value === item.value) === index)
  }

  function openBranchSwitcher(title = '切换分支'): void {
    if (!activeRepo || busy) return
    pick(
      { title, kicker: '源码管理', note: '选择要签出的分支。远程分支会按 git 默认规则在本地建立同名分支。', emptyText: '没有分支' },
      async () => checkoutItems(await branchList()),
      switchBranch,
    )
  }

  async function switchBranch(target: string): Promise<void> {
    const id = activeIdRef.current
    if (!id || busy) return
    const current = status?.branch || activeRepo?.branch || ''
    if (target === current && !status?.detached) return
    setBusy('checkout')
    try {
      const result = await rpc<ActionResult>('gitAction', { id, op: 'checkout', name: target })
      if (!result.ok) throw new Error(gitActionFailure('checkout', result.output, { name: target }))
      showToast(gitActionSuccess('checkout', result.output, { name: target }), 'ok')
      // Re-read the same snapshots the host exposes after a checkout. Keeping
      // the previous patch on screen until the new diff arrives avoids the
      // blank/spinner frame this pane is built to avoid.
      const [next] = await Promise.all([loadStatus(id), refreshRepos(), branchList()])
      if (activeIdRef.current !== id) return
      setSelectedCommit(null)
      syncOpenDiff(next, null, 'worktree')
      if (tab === 'history') await loadLog(id)
    } catch (cause) {
      showToast(errorText(cause), 'error')
      if (activeIdRef.current === id) await loadStatus(id)
    } finally {
      setBusy('')
    }
  }

  async function remoteItems(): Promise<PickerItem[]> {
    const list = await branchList()
    const names = Array.from(
      new Set(list.filter((branch) => branch.kind === 'remote' && branch.remote).map((branch) => branch.remote)),
    )
    return names.map((name) => ({ value: name, label: name, detail: '远程' }))
  }

  async function listAction(op: string): Promise<string[]> {
    const id = activeIdRef.current
    if (!id) return []
    const result = await rpc<ActionResult>('gitAction', { id, op })
    if (!result.ok) return []
    return result.output
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
  }

  async function stashItems(): Promise<PickerItem[]> {
    const lines = await listAction('stashList')
    return lines.map((line, index) => ({
      value: String(index),
      label: `stash@{${index}}`,
      detail: line.replace(/^stash@\{\d+\}:\s*/, ''),
    }))
  }

  async function tagItems(): Promise<PickerItem[]> {
    const lines = await listAction('tagList')
    return lines.map((line) => ({ value: line, label: line }))
  }

  async function worktreeItems(): Promise<PickerItem[]> {
    const lines = await listAction('worktreeList')
    const items: PickerItem[] = []
    let current = ''
    let branch = ''
    const flush = (): void => {
      if (!current) return
      items.push({ value: current, label: current, detail: branch || '工作树' })
      current = ''
      branch = ''
    }
    for (const line of lines) {
      if (line.startsWith('worktree ')) {
        flush()
        current = line.slice('worktree '.length)
      } else if (line.startsWith('branch ')) {
        branch = line.slice('branch '.length).replace('refs/heads/', '')
      }
    }
    flush()
    return items.filter((item) => item.value.toLowerCase() !== (activeRepo?.path || '').toLowerCase())
  }

  function pick(
    state: Omit<PickerState, 'items' | 'loading' | 'run'>,
    load: () => Promise<PickerItem[]>,
    run: (value: string) => Promise<void> | void,
  ): void {
    setPicker({ ...state, items: [], loading: true, run })
    void (async () => {
      try {
        const items = await load()
        setPicker({ ...state, items, loading: false, run })
      } catch (cause) {
        setPicker(null)
        showToast(errorText(cause), 'error')
      }
    })()
  }

  async function commitCommand(all: boolean | 'auto', amend = false, signoff = false): Promise<void> {
    const stagedCount = status?.staged ?? 0
    const useAll = all === 'auto' ? stagedCount === 0 : all
    const text = message.trim()
    if (!text) {
      setPrompt({
        title: '提交',
        kicker: '源码管理',
        label: '提交信息',
        initial: message,
        confirmText: '提交',
        run: async (value) => {
          setPrompt(null)
          updateMessage(value)
          await commit(value, { all: useAll, amend, signoff })
        },
      })
      return
    }
    await commit(text, { all: useAll, amend, signoff })
  }

  function canRun(command: GitCommandId): boolean {
    if (!activeRepo || busy) return false
    const dirty = changedCount > 0
    const stagedCount = status?.staged ?? 0
    const detached = Boolean(status?.detached) || !(status?.branch || activeRepo.branch)
    switch (command) {
      case 'git.pull':
      case 'git.pullRebase':
      case 'git.sync':
      case 'git.syncRebase':
        return !detached && Boolean(upstream)
      case 'git.push':
      case 'git.pushForce':
      case 'git.pushTo':
      case 'git.pushToForce':
      case 'git.publish':
        return !detached
      case 'git.commitStaged':
      case 'git.commitStagedAmend':
      case 'git.commitStagedSigned':
        return stagedCount > 0
      case 'git.commitAll':
      case 'git.commitAllAmend':
      case 'git.commitAllSigned':
        return dirty
      case 'git.undoCommit':
        return commits.length > 0
      case 'git.rebaseAbort':
        return /rebase/i.test(status?.operation || '')
      case 'git.stageAll':
      case 'git.cleanAll':
        return dirty
      case 'git.unstageAll':
        return stagedCount > 0
      case 'git.stash':
      case 'git.stashIncludeUntracked':
      case 'git.stashStaged':
        return dirty
      case 'git.renameBranch':
        return !detached
      case 'git.openWorktreeInNewWindow':
        return false
      default:
        return true
    }
  }

  function runCommand(command: GitCommandId): void {
    setMoreAnchor(null)
    void dispatch(command)
  }

  async function dispatch(command: GitCommandId): Promise<void> {
    if (!activeRepo) return
    switch (command) {
      case 'git.pull':
        await pullCurrent(false)
        return
      case 'git.pullRebase':
        await pullCurrent(true)
        return
      case 'git.pullFrom':
        await openPullDialog()
        return
      case 'git.fetch':
        await fetchRepo()
        return
      case 'git.fetchPrune':
        await fetchRepo({ prune: true })
        return
      case 'git.fetchAll':
        await fetchRepo({ all: true })
        return
      case 'git.push':
        await runAction('push')
        return
      case 'git.pushForce':
        await runAction('push', { force: true })
        return
      case 'git.pushTo':
      case 'git.pushToForce':
        pick(
          { title: '推送到', kicker: '源码管理', note: '把当前分支推送到选中的远端分支。' },
          async () => branchItems(await branchList(), true),
          async (value) => {
            const list = await branchList()
            const target = list.find((branch) => branch.kind === 'remote' && branch.name === value)
            const remote = target?.remote || value.split('/')[0] || ''
            const branch = target?.name.slice(remote.length + 1) || value
            await runAction('push', {
              remote,
              name: branch,
              force: command === 'git.pushToForce',
            })
          },
        )
        return
      case 'git.sync':
        await runAction('sync')
        return
      case 'git.syncRebase':
        await runAction('sync', { rebase: true })
        return
      case 'git.stageAll':
        await stageAll()
        return
      case 'git.unstageAll':
        await unstageAll()
        return
      case 'git.cleanAll':
        setConfirmAction({
          title: '放弃所有更改？',
          note: '会执行 git reset --hard 和 git clean -fd，未提交的修改与未跟踪文件都会被删除，且无法撤销。',
          confirmText: '放弃所有更改',
          run: async () => {
            setConfirmAction(null)
            await runAction('discardAll')
          },
        })
        return
      case 'git.commit':
      case 'git.commitStaged':
      case 'git.commitAll':
      case 'git.commitAmend':
      case 'git.commitStagedAmend':
      case 'git.commitAllAmend':
      case 'git.commitSigned':
      case 'git.commitStagedSigned':
      case 'git.commitAllSigned': {
        const auto = command === 'git.commit' || command === 'git.commitAmend' || command === 'git.commitSigned'
        const all = command.endsWith('All') || command.endsWith('AllAmend') || command.endsWith('AllSigned')
        await commitCommand(all ? true : auto ? 'auto' : false, command.includes('Amend'), command.includes('Signed'))
        return
      }
      case 'git.undoCommit':
        setConfirmAction({
          title: '撤消上次提交？',
          note: '会执行 git reset --soft HEAD~1，提交会从历史中移除，改动仍保留在暂存区。',
          confirmText: '撤消提交',
          run: async () => {
            setConfirmAction(null)
            await runAction('undoCommit')
          },
        })
        return
      case 'git.rebaseAbort':
        await runAction('rebaseAbort')
        return
      case 'git.checkout':
        openBranchSwitcher('签出到')
        return
      case 'git.merge':
        pick(
          { title: '合并', kicker: '源码管理', note: '把选中的分支合并到当前分支。' },
          async () => branchItems(await branchList()),
          async (value) => {
            await runAction('merge', { name: value })
          },
        )
        return
      case 'git.rebase':
        pick(
          { title: '变基分支', kicker: '源码管理', note: '把当前分支变基到选中的分支。' },
          async () => branchItems(await branchList()),
          async (value) => {
            await runAction('rebase', { name: value })
          },
        )
        return
      case 'git.branch':
        setPrompt({
          title: '创建分支',
        kicker: '源码管理',
          label: '分支名',
          placeholder: 'feature/name',
          confirmText: '创建',
          run: async (value) => {
            setPrompt(null)
            await runAction('branchCreate', { name: value })
          },
        })
        return
      case 'git.branchFrom':
        setPrompt({
          title: '从现有来源创建新的分支',
        kicker: '源码管理',
          label: '新分支名',
          placeholder: 'feature/name',
          confirmText: '创建',
          secondary: { label: '起始引用', placeholder: 'main 或提交哈希' },
          run: async (value, start) => {
            setPrompt(null)
            await runAction('branchCreate', { name: value, target: start })
          },
        })
        return
      case 'git.renameBranch':
        setPrompt({
          title: '重命名分支',
        kicker: '源码管理',
          label: '新名称',
          initial: status?.branch || activeRepo.branch,
          confirmText: '重命名',
          run: async (value) => {
            setPrompt(null)
            await runAction('branchRename', { name: status?.branch || activeRepo.branch, target: value })
          },
        })
        return
      case 'git.deleteBranch':
        pick(
          { title: '删除分支', kicker: '源码管理', note: '只会删除本地分支。' },
          async () =>
            branchItems(await branchList()).filter((item) => item.detail !== '当前' && item.detail !== '远程'),
          async (value) => {
            await runAction('branchDelete', { name: value })
          },
        )
        return
      case 'git.deleteRemoteBranch':
        pick(
          { title: '删除远程分支', kicker: '源码管理', note: '会删除远端上的分支，无法从本机撤销。' },
          async () => branchItems(await branchList(), true),
          async (value) => {
            await runAction('branchDeleteRemote', { name: value })
          },
        )
        return
      case 'git.publish':
        pick(
          { title: '发布分支', kicker: '源码管理', note: '把当前分支推送到远端并设置上游。' },
          async () => remoteItems(),
          async (value) => {
            await runAction('publish', { name: status?.branch || activeRepo.branch, remote: value })
          },
        )
        return
      case 'git.addRemote':
        setPrompt({
          title: '添加远程存储库',
          kicker: '源码管理',
          label: '名称',
          placeholder: 'origin',
          confirmText: '添加',
          secondary: { label: '远端地址', placeholder: 'https://example.com/repo.git' },
          run: async (name, url) => {
            setPrompt(null)
            await runAction('remoteAdd', { name, target: url })
          },
        })
        return
      case 'git.removeRemote':
        pick(
          { title: '删除远程存储库', kicker: '源码管理', note: '只删除本仓库的远端配置。' },
          async () => remoteItems(),
          async (value) => {
            await runAction('remoteRemove', { name: value })
          },
        )
        return
      case 'git.stash':
        await runAction('stashPush')
        return
      case 'git.stashIncludeUntracked':
        await runAction('stashPush', { includeUntracked: true })
        return
      case 'git.stashStaged':
        await runAction('stashPush', { staged: true })
        return
      case 'git.stashApplyLatest':
        await runAction('stashApply', { index: 0 })
        return
      case 'git.stashApply':
        pick({ title: '应用储藏', kicker: '源码管理' }, async () => stashItems(), async (value) => {
          await runAction('stashApply', { index: Number(value) })
        })
        return
      case 'git.stashPopLatest':
        await runAction('stashPop', { index: 0 })
        return
      case 'git.stashPop':
        pick({ title: '弹出储藏', kicker: '源码管理' }, async () => stashItems(), async (value) => {
          await runAction('stashPop', { index: Number(value) })
        })
        return
      case 'git.stashDrop':
        pick({ title: '删除储藏', kicker: '源码管理' }, async () => stashItems(), async (value) => {
          await runAction('stashDrop', { index: Number(value) })
        })
        return
      case 'git.stashDropAll':
        setConfirmAction({
          title: '删除所有储藏？',
          note: '会执行 git stash clear，所有储藏条目都会消失，且无法恢复。',
          confirmText: '全部删除',
          run: async () => {
            setConfirmAction(null)
            await runAction('stashDropAll')
          },
        })
        return
      case 'git.stashView':
        pick({ title: '查看储藏条目', kicker: '源码管理' }, async () => stashItems(), async (value) => {
          const result = await runAction('stashShow', { index: Number(value) })
          if (result) {
            setOutputText(result.output)
            setOutputOpen(true)
          }
        })
        return
      case 'git.createTag':
        setPrompt({
          title: '创建标记',
          kicker: '源码管理',
          label: '标记名',
          placeholder: 'v1.0.0',
          confirmText: '创建',
          secondary: { label: '说明（可选）', placeholder: '发布说明' },
          run: async (name, note) => {
            setPrompt(null)
            await runAction('tagCreate', { name, message: note })
          },
        })
        return
      case 'git.deleteTag':
        pick({ title: '删除标签', kicker: '源码管理' }, async () => tagItems(), async (value) => {
          await runAction('tagDelete', { name: value })
        })
        return
      case 'git.deleteRemoteTag':
        pick(
          { title: '删除远程标记', kicker: '源码管理', note: '会删除远端上的标记。' },
          async () => tagItems(),
          async (value) => {
            await runAction('tagDeleteRemote', { name: value })
          },
        )
        return
      case 'git.pushTags':
        await runAction('tagPush')
        return
      case 'git.openWorktree':
        pick(
          { title: '打开工作树', kicker: '源码管理', note: '把工作树添加到左侧仓库列表。', emptyText: '没有其他工作树' },
          async () => worktreeItems(),
          async (value) => {
            await addRepo(value)
          },
        )
        return
      case 'git.createWorktree':
        setPrompt({
          title: '创建工作树',
          kicker: '源码管理',
          label: '工作树路径',
          confirmText: '创建',
          secondary: { label: '分支或提交', placeholder: 'feature/name', browseLabel: '选择文件夹', browse: pickRepo },
          run: async (path, ref) => {
            setPrompt(null)
            await runAction('worktreeCreate', { name: path, target: ref })
          },
        })
        return
      case 'git.deleteWorktree':
        pick(
          { title: '删除工作树', kicker: '源码管理', note: '会删除磁盘上的工作树目录。' },
          async () => worktreeItems(),
          async (value) => {
            await runAction('worktreeDelete', { name: value })
          },
        )
        return
      case 'git.clone':
        setPrompt({
          title: '克隆存储库',
          kicker: 'Git 操作',
          label: '仓库地址',
          placeholder: 'https://example.com/repo.git',
          confirmText: '克隆',
          secondary: {
            label: '本地目录',
            placeholder: 'D:\\Develop\\repo',
            browseLabel: '选择文件夹',
            browse: pickRepo,
          },
          run: async (url, path) => {
            if (!path) return
            setPrompt(null)
            setBusy('clone')
            try {
              const result = await rpc<ActionResult>('gitAction', { op: 'clone', name: url, target: path })
              if (!result.ok) throw new Error(gitFailureText('克隆', result.output, '克隆失败'))
              showToast(gitSuccessText('clone', result.output, `已克隆到 ${path}`), 'ok')
              const list = await refreshRepos()
              const added = list.find((repo) => repo.path.toLowerCase() === path.toLowerCase())
              if (added) adoptRepo(added.id)
            } catch (cause) {
              showToast(errorText(cause), 'error')
            } finally {
              setBusy('')
            }
          },
        })
        return
      case 'git.showOutput':
        setOutputOpen(true)
        try {
          setOutputText(await rpc<string>('gitOutput'))
        } catch (cause) {
          showToast(errorText(cause), 'error')
        }
        return
      default:
        return
    }
  }

  function beginListResize(event: PointerEvent): void {
    if (event.button !== 0) return
    const node = event.currentTarget as HTMLElement
    listDrag.current = { startX: event.clientX, startWidth: listWidth }
    setResizingList(true)
    try {
      node.setPointerCapture(event.pointerId)
    } catch {
      // Synthetic probes and some embedded engines do not expose a capture id.
    }
    event.preventDefault()
  }

  function moveListResize(event: PointerEvent): void {
    const drag = listDrag.current
    if (!drag) return
    const available = contentRef.current?.getBoundingClientRect().width || Infinity
    setListWidth(clampListWidth(drag.startWidth + event.clientX - drag.startX, available))
  }

  function finishListResize(event: PointerEvent): void {
    if (!listDrag.current) return
    listDrag.current = null
    setResizingList(false)
    const node = event.currentTarget as HTMLElement
    try {
      if (node.hasPointerCapture(event.pointerId)) node.releasePointerCapture(event.pointerId)
    } catch {
      // The pointer may already have been released by the host.
    }
  }

  function adjustListWidth(delta: number): void {
    const available = contentRef.current?.getBoundingClientRect().width || Infinity
    setListWidth((current) => clampListWidth(current + delta, available))
  }

  function resetListWidth(): void {
    const available = contentRef.current?.getBoundingClientRect().width || Infinity
    setListWidth(clampListWidth(LIST_WIDTH_DEFAULT, available))
  }

  function resizeListWithKeyboard(event: KeyboardEvent): void {
    const step = event.shiftKey ? 48 : 16
    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      adjustListWidth(-step)
    } else if (event.key === 'ArrowRight') {
      event.preventDefault()
      adjustListWidth(step)
    } else if (event.key === 'Home') {
      event.preventDefault()
      resetListWidth()
    } else if (event.key === 'End') {
      event.preventDefault()
      const available = contentRef.current?.getBoundingClientRect().width || Infinity
      setListWidth(clampListWidth(LIST_WIDTH_MAX, available))
    }
  }

  const changedCount = status?.changed ?? activeRepo?.changed ?? 0
  const ahead = status?.ahead ?? activeRepo?.ahead ?? 0
  const behind = status?.behind ?? activeRepo?.behind ?? 0
  // The detail column belongs to the tab that can actually use it. On the
  // changes tab it is reserved from the first paint so rows never snap from
  // full width to a split; history stays a full-width ledger until a commit
  // is opened.
  const showWorktreeDiff = tab === 'changes' && Boolean(selectedFile) && diffScope === 'worktree'
  const showCommitDetail = tab === 'history' && Boolean(selectedCommit) && !selectedFile
  const showCommitDiff = tab === 'history' && Boolean(selectedFile) && diffScope === 'commit'
  const showPlaceholder = tab === 'changes' && !selectedFile
  const splitActive = wideSplit && (showWorktreeDiff || showCommitDetail || showCommitDiff || showPlaceholder)

  useEffect(() => {
    const timer = window.setTimeout(snapshotStableLayout, 320)
    return () => window.clearTimeout(timer)
  }, [splitActive, listWidth, tab, activeId])
  const splitStyle = `--gp-list-width: ${listWidth}px`

  return (
    <div class="gp-app" ref={appRef}>
      <header class="gp-titlebar">
        <div class="gp-brand">
          <span class="gp-brand-mark">
            <Icon name="git" size={15} />
          </span>
          <span class="gp-brand-name">GitPane</span>
        </div>
        <div class="gp-title-context">
          {activeRepo ? (
            <>
              <span class="gp-title-repo">{activeRepo.name}</span>
              <span class="gp-title-sep">/</span>
              <span class="gp-title-branch">
                <Icon name="branch" size={11} /> {branchLabel(status?.branch || activeRepo.branch || '')}
              </span>
            </>
          ) : (
            <span>多仓库 Git 工作台</span>
          )}
        </div>
        <div class="gp-title-actions">
          <button
            ref={moreButtonRef}
            type="button"
            class="gp-icon-button"
            title="添加仓库"
            aria-label="添加仓库"
            onClick={() => setAddOpen(true)}
          >
            <Icon name="plus" size={14} />
          </button>
          <button
            type="button"
            class="gp-icon-button"
            title="刷新"
            aria-label="刷新"
            disabled={busy === 'refresh'}
            onClick={() => void refreshAll()}
          >
            <Icon name="refresh" size={14} class={busy === 'refresh' ? 'gp-spin' : ''} />
          </button>
          <button
            type="button"
            class="gp-icon-button"
            title="更多 Git 操作"
            aria-label="更多 Git 操作"
            aria-haspopup="menu"
            aria-expanded={Boolean(moreAnchor)}
            onClick={(event) => {
              const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
              setMoreAnchor((current) =>
                current ? null : { x: Math.round(rect.right - 232), y: Math.round(rect.bottom + 6) },
              )
            }}
          >
            <Icon name="more" size={15} />
          </button>
        </div>
      </header>

      <div class="gp-body">
        {!activeRepo && loadingRepos ? (
          <StartupSkeleton />
        ) : (
          <>
            <RepoRail
              repos={repos}
              activeId={activeId}
              onSelect={selectRepo}
              onAdd={() => setAddOpen(true)}
              onRemove={setConfirmRepo}
            />

            <main class="gp-main">
              {activeRepo ? (
                <>
                  <div class="gp-repo-head">
                    <div class="gp-repo-heading">
                      <div class="gp-repo-title-line">
                        <h1>{activeRepo.name}</h1>
                        <button
                          type="button"
                          class="gp-branch-chip"
                          title={upstream ? `${upstream} · 点击切换分支` : '点击切换分支'}
                          aria-haspopup="listbox"
                          disabled={Boolean(busy)}
                          onClick={() => openBranchSwitcher()}
                        >
                          <Icon name="branch" size={12} />
                          <span class="gp-branch-label">{branchLabel(status?.branch || activeRepo.branch || '')}</span>
                          {ahead > 0 && <em>↑{ahead}</em>}
                          {behind > 0 && <em>↓{behind}</em>}
                          <Icon name="chevron" size={10} class="gp-branch-caret" />
                        </button>
                      </div>
                      <div class="gp-repo-path" title={activeRepo.path}>
                        {activeRepo.path}
                      </div>
                    </div>
                    <div class="gp-head-actions">
                      <button
                        type="button"
                        class="gp-button is-secondary"
                        disabled={Boolean(busy)}
                        onClick={() => void fetchRepo()}
                        title="获取远端更新并清理失效分支"
                      >
                        {busy === 'fetch' ? (
                          <Icon name="spinner" size={13} class="gp-spin" />
                        ) : (
                          <Icon name="refresh" size={13} />
                        )}
                        获取
                      </button>
                      <div class="gp-pull-split" ref={pullMenuRef}>
                        <button
                          type="button"
                          class="gp-button is-primary gp-pull-main"
                          disabled={Boolean(busy) || !(status?.branch || activeRepo.branch) || Boolean(status?.detached) || !upstream}
                          onClick={() => void pullCurrent()}
                          title={upstream ? `从 ${upstream} 拉取更新到当前分支` : '当前分支没有设置上游，请用“拉取自…”选择分支'}
                        >
                          {busy === 'pull' ? (
                            <Icon name="spinner" size={13} class="gp-spin" />
                          ) : (
                            <Icon name="download" size={13} />
                          )}
                          拉取
                        </button>
                        <button
                          type="button"
                          class="gp-button is-primary gp-pull-toggle"
                          aria-label="更多拉取选项"
                          aria-haspopup="menu"
                          aria-expanded={pullMenuOpen}
                          title="更多拉取选项"
                          onClick={() => setPullMenuOpen((open) => !open)}
                        >
                          <Icon name="chevron" size={12} />
                        </button>
                        {pullMenuOpen ? (
                          <div class="gp-pull-menu" role="menu" aria-label="拉取选项">
                            <button
                              type="button"
                              role="menuitem"
                              disabled={Boolean(busy) || !upstream || Boolean(status?.detached)}
                              onClick={() => {
                                setPullMenuOpen(false)
                                void pullCurrent()
                              }}
                            >
                              <Icon name="download" size={13} />
                              <span class="gp-pull-menu-label">拉取</span>
                              <span class="gp-pull-menu-hint">{upstream || '未设置上游'}</span>
                            </button>
                            <div class="gp-pull-menu-sep" />
                            <button
                              type="button"
                              role="menuitem"
                              disabled={Boolean(busy) || !(status?.branch || activeRepo.branch) || Boolean(status?.detached)}
                              onClick={() => void openPullDialog()}
                            >
                              <Icon name="branch" size={13} />
                              <span class="gp-pull-menu-label">拉取自…</span>
                              <span class="gp-pull-menu-hint">远端分支</span>
                            </button>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  {activeRepo.error ? (
                    <div class="gp-repo-error">
                      <Icon name="alert" size={16} />
                      <div>
                        <b>无法读取这个仓库</b>
                        <span>{errorText(activeRepo.error)}</span>
                      </div>
                      <button type="button" class="gp-button is-secondary" onClick={() => void loadStatus(activeId)}>
                        重试
                      </button>
                    </div>
                  ) : (
                    <>
                      <nav class="gp-tabs" role="tablist">
                        <button
                          type="button"
                          role="tab"
                          aria-selected={tab === 'changes'}
                          class={tab === 'changes' ? 'is-active' : ''}
                          onClick={() => setTab('changes')}
                        >
                          <Icon name="changes" size={13} />
                          更改
                          <span
                            class={`gp-tab-count${changedCount ? '' : ' is-zero'}`}
                            aria-hidden={changedCount ? undefined : 'true'}
                          >
                            {changedCount || ''}
                          </span>
                        </button>
                        <button
                          type="button"
                          role="tab"
                          aria-selected={tab === 'history'}
                          class={tab === 'history' ? 'is-active' : ''}
                          onClick={() => setTab('history')}
                        >
                          <Icon name="history" size={13} />
                          历史记录
                        </button>
                        <span class="gp-tab-spacer" />
                        <span class="gp-tab-meta">
                          {status?.operation
                            ? `正在${operationLabel(status.operation)}`
                            : status?.detached
                              ? '游离 HEAD'
                              : '按需读取'}
                        </span>
                      </nav>

                      <div
                        ref={contentRef}
                        class={`gp-content${splitActive ? ' is-split' : ''}${resizingList ? ' is-resizing' : ''}`}
                        style={splitStyle}
                      >
                        <div class="gp-content-main">
                          {!status && !statusError ? (
                            <RepoStatusSkeleton mode={tab} />
                          ) : !status ? (
                            <div class="gp-status-failed">
                              <Icon name="alert" size={20} />
                              <b>暂时读不到仓库状态</b>
                              <span>{statusError || '可以稍后重试，或换一个仓库。'}</span>
                              <button
                                type="button"
                                class="gp-button is-secondary"
                                onClick={() => void loadStatus(activeId)}
                              >
                                重试
                              </button>
                            </div>
                          ) : tab === 'changes' ? (
                              <ChangesView
                                key={activeId}
                                status={status}
                                busy={busy}
                                selected={selectedFile}
                                message={message}
                                onMessage={updateMessage}
                                onSelectFile={(file) => void openFile(file)}
                                onStage={(paths) => void stage(paths)}
                                onUnstage={(paths) => void unstage(paths)}
                                onStageAll={() => void stageAll()}
                                onUnstageAll={() => void unstageAll()}
                                onCommit={commit}
                              />
                          ) : (
                            <HistoryView
                              key={activeId}
                              commits={commits}
                              loading={
                                loadingLog ||
                                (tab === 'history' && !commits.length && !logLoaded.current.has(activeId))
                              }
                              selectedHash={selectedCommit?.hash || ''}
                              compact={splitActive}
                              onSelect={(commitValue) => {
                                closeFile()
                                setSelectedCommit(commitValue)
                              }}
                              onRefresh={() => void loadLog(activeId)}
                            />
                          )}
                        </div>
                        {splitActive && (
                          <div
                            class="gp-split-handle"
                            role="separator"
                            aria-label="调整改动列表宽度"
                            aria-orientation="vertical"
                            aria-valuemin={LIST_WIDTH_MIN}
                            aria-valuemax={LIST_WIDTH_MAX}
                            aria-valuenow={listWidth}
                            tabIndex={0}
                            title="拖动调整改动列表宽度；双击恢复默认"
                            onPointerDown={beginListResize}
                            onPointerMove={moveListResize}
                            onPointerUp={finishListResize}
                            onPointerCancel={finishListResize}
                            onDblClick={resetListWidth}
                            onKeyDown={resizeListWithKeyboard}
                          />
                        )}
                        {showWorktreeDiff || showCommitDiff ? (
                          <DiffPane
                            diff={diff}
                            loading={diffLoading}
                            error={diffError}
                            path={selectedFile?.path || ''}
                            staged={selectedFile?.staged || false}
                            kicker={diffKicker || undefined}
                            onClose={closeFile}
                          />
                        ) : showCommitDetail ? (
                          <CommitDetail
                            commit={selectedCommit!}
                            repoId={activeId}
                            repoName={status?.name || ''}
                            selectedPath=""
                            onOpenFile={(file) => void openCommitFile(file)}
                            onClose={() => {
                              closeFile()
                              setSelectedCommit(null)
                            }}
                          />
                        ) : showPlaceholder ? (
                          <DetailPlaceholder />
                        ) : null}
                      </div>
                    </>
                  )}
                </>
              ) : (
                <div class="gp-welcome">
                  <span class="gp-welcome-mark">
                    <Icon name="git" size={30} />
                  </span>
                  <h1>把常用仓库放进同一个窗口</h1>
                  <p>同时查看多个项目的改动、提交历史与分支图，执行获取、拉取与提交。</p>
                  <button type="button" class="gp-button is-primary" onClick={() => setAddOpen(true)}>
                    <Icon name="plus" size={14} /> 添加仓库
                  </button>
                  <span class="gp-welcome-note">只在你打开面板时执行 git；关闭后不留后台进程，也不监听工作区。</span>
                </div>
              )}
            </main>
          </>
        )}
      </div>

      <footer class="gp-statusbar">
        {!activeRepo && loadingRepos ? (
          <>
            <span class="gp-status-item">
              <Icon name="branch" size={11} />
              正在读取仓库…
            </span>
            <span class="gp-status-spacer" />
            <span class="gp-status-live">
              <span class="gp-live-dot" /> 无后台监听
            </span>
          </>
        ) : (
          <>
            <span class="gp-status-item">
              <Icon name="branch" size={11} />
              {activeRepo ? branchLabel(status?.branch || activeRepo.branch || '') : '没有仓库'}
            </span>
            {ahead > 0 && <span class="gp-status-ahead">↑{ahead}</span>}
            {behind > 0 && <span class="gp-status-behind">↓{behind}</span>}
            {status?.operation && <span class="gp-status-warn">正在{operationLabel(status.operation)}</span>}
            <span class="gp-status-spacer" />
            <span class="gp-status-count">
              {changedCount ? `${changedCount} 项未提交` : '工作区干净'}
            </span>
            <span class="gp-status-age">刷新于 {refreshAge}</span>
            <span class="gp-status-live">
              <span class="gp-live-dot" /> 无后台监听
            </span>
          </>
        )}
      </footer>

      <PullDialog
        open={pullOpen}
        currentBranch={status?.branch || ''}
        upstream={upstream}
        branches={branches}
        loading={branchesLoading}
        busy={busy === 'pull'}
        onClose={() => setPullOpen(false)}
        onConfirm={(remote, branch) => void pullFrom(remote, branch)}
      />
      <PromptDialog
        open={Boolean(prompt)}
        kicker={prompt?.kicker}
        title={prompt?.title || ''}
        note={prompt?.note}
        label={prompt?.label || ''}
        placeholder={prompt?.placeholder}
        initial={prompt?.initial}
        confirmText={prompt?.confirmText}
        secondary={prompt?.secondary}
        busy={Boolean(busy)}
        onClose={() => setPrompt(null)}
        onConfirm={(value, second) => void prompt?.run(value, second)}
      />
      <PickerDialog
        open={Boolean(picker)}
        kicker={picker?.kicker}
        title={picker?.title || ''}
        note={picker?.note}
        items={picker?.items || []}
        loading={picker?.loading}
        busy={Boolean(busy)}
        emptyText={picker?.emptyText}
        onClose={() => setPicker(null)}
        onConfirm={(value) => {
          const action = picker?.run
          setPicker(null)
          void action?.(value)
        }}
      />
      <ActionConfirmDialog
        open={Boolean(confirmAction)}
        title={confirmAction?.title || ''}
        note={confirmAction?.note}
        confirmText={confirmAction?.confirmText || '确定'}
        busy={Boolean(busy)}
        onClose={() => setConfirmAction(null)}
        onConfirm={() => void confirmAction?.run()}
      />
      <OutputDialog
        open={outputOpen}
        text={outputText}
        busy={busy === 'action'}
        onClose={() => setOutputOpen(false)}
        onRefresh={() => void refreshOutput()}
      />
      {moreAnchor ? (
        <ContextMenu
          items={SCM_TITLE_MENU}
          anchor={moreAnchor}
          enabled={canRun}
          onPick={runCommand}
          onClose={() => setMoreAnchor(null)}
          ignoreRef={moreButtonRef}
        />
      ) : null}
      <AddRepoDialog
        open={addOpen}
        busy={busy === 'add'}
        onClose={() => setAddOpen(false)}
        onPick={pickRepo}
        onAdd={addRepo}
      />
      <ConfirmDialog
        repo={confirmRepo}
        busy={busy === 'remove'}
        onClose={() => setConfirmRepo(null)}
        onConfirm={() => void removeRepo()}
      />
      {toast && <Toast message={toast.message} tone={toast.tone} onClose={() => setToast(null)} />}
    </div>
  )
}

function DetailPlaceholder() {
  return (
    <aside class="gp-detail gp-detail-empty" aria-label="差异面板">
      <div class="gp-detail-head">
        <div>
          <span class="gp-detail-kicker">差异预览</span>
          <h3>未选择文件</h3>
        </div>
      </div>
      <div class="gp-detail-body">
        <span class="gp-detail-empty-mark">
          <Icon name="file" size={26} />
        </span>
        <b>选择一个文件查看差异</b>
        <span>暂存、提交或切换仓库后，这块区域保持原位。</span>
      </div>
    </aside>
  )
}

function StartupSkeleton() {
  return (
    <>
      <aside class="gp-rail" aria-hidden="true">
        <div class="gp-rail-head">
          <span>仓库</span>
          <span class="gp-rail-count">0</span>
          <span class="gp-icon-button">
            <Icon name="plus" size={14} />
          </span>
        </div>
      </aside>
      <main class="gp-main">
        <QuietLoad label="正在读取仓库…" />
      </main>
    </>
  )
}

function RepoStatusSkeleton({ mode }: { mode: Tab }) {
  return <QuietLoad label={mode === 'history' ? '正在读取提交历史…' : '正在读取仓库状态…'} compact />
}
