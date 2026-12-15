import { useEffect, useMemo, useState } from 'preact/hooks'

import { Icon } from './Icons'
import { useDialogFocus } from '../lib/dialogFocus'
import { branchLabel, isDetachedBranch } from '../lib/gitText'
import type { GitBranch, RepoSummary } from '../types'

function branchShort(branch: GitBranch): string {
  if (branch.kind === 'local') return branch.name
  return branch.remote && branch.name.startsWith(`${branch.remote}/`)
    ? branch.name.slice(branch.remote.length + 1)
    : branch.name
}

export function PullDialog({
  open,
  currentBranch,
  upstream,
  branches,
  loading,
  busy,
  onClose,
  onConfirm,
}: {
  open: boolean
  currentBranch: string
  upstream: string
  branches: GitBranch[]
  loading: boolean
  busy: boolean
  onClose: () => void
  onConfirm: (remote: string, branch: string) => void
}) {
  const remotes = useMemo(
    () => branches.filter((branch) => branch.kind === 'remote' && !branch.name.endsWith('/HEAD')),
    [branches],
  )
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState('')

  useEffect(() => {
    if (!open) return
    setQuery('')
    setSelected(remotes.some((branch) => branch.name === upstream) ? upstream : '')
  }, [open, remotes, upstream])

  const dialogRef = useDialogFocus({
    open,
    onClose,
    canClose: !busy,
    initialFocus: () => dialogRef.current?.querySelector<HTMLInputElement>('.gp-search input') ?? null,
  })

  if (!open) return null
  const filtered = remotes.filter((branch) => branch.name.toLowerCase().includes(query.trim().toLowerCase()))
  const target = remotes.find((branch) => branch.name === selected)

  return (
    <div class="gp-dialog-overlay" onPointerDown={(event) => event.target === event.currentTarget && onClose()}>
      <section ref={dialogRef} class="gp-dialog" role="dialog" aria-modal="true" aria-label="拉取自" tabIndex={-1}>
        <header class="gp-dialog-head">
          <div>
            <span class="gp-dialog-kicker">Git</span>
            <h2>拉取自</h2>
          </div>
          <button type="button" class="gp-icon-button" aria-label="关闭" onClick={onClose}>
            <Icon name="close" size={14} />
          </button>
        </header>
        <div class="gp-dialog-body">
          <p class="gp-dialog-note">
            把选中的远端分支合并到当前分支 <b>{branchLabel(currentBranch || '')}</b>。会先获取远端更新。
          </p>
          <label class="gp-search is-dialog">
            <Icon name="search" size={13} />
            <input
              value={query}
              placeholder="筛选远端分支"
              spellcheck={false}
              onInput={(event) => setQuery((event.currentTarget as HTMLInputElement).value)}
            />
          </label>
          <div class="gp-branch-list">
            {loading && <div class="gp-dialog-loading">正在读取分支…</div>}
            {!loading && !filtered.length && <div class="gp-dialog-loading">没有可用的远端分支</div>}
            {filtered.map((branch) => (
              <button
                type="button"
                key={branch.name}
                class={`gp-branch-option ${selected === branch.name ? 'is-selected' : ''}`}
                onClick={() => setSelected(branch.name)}
              >
                <Icon name="branch" size={13} />
                <span class="gp-branch-remote">{branch.remote}</span>
                <span class="gp-branch-name">{branchShort(branch)}</span>
                {branch.name === upstream ? (
                  <span class="gp-branch-tag">上游</span>
                ) : null}
              </button>
            ))}
          </div>
        </div>
        <footer class="gp-dialog-foot">
          <span class="gp-dialog-hint">
            {target ? `${target.remote}/${branchShort(target)} → ${currentBranch}` : '选择一个远端分支'}
          </span>
          <button type="button" class="gp-button is-secondary" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            class="gp-button is-primary"
            disabled={!target || busy || isDetachedBranch(currentBranch)}
            onClick={() => target && onConfirm(target.remote, branchShort(target))}
          >
            {busy ? <Icon name="spinner" size={13} class="gp-spin" /> : <Icon name="download" size={13} />}
            拉取
          </button>
        </footer>
      </section>
    </div>
  )
}

export function AddRepoDialog({
  open,
  busy,
  onClose,
  onPick,
  onAdd,
}: {
  open: boolean
  busy: boolean
  onClose: () => void
  onPick: () => Promise<string | null>
  onAdd: (path: string) => Promise<boolean>
}) {
  const [path, setPath] = useState('')
  const [picking, setPicking] = useState(false)

  useEffect(() => {
    if (!open) setPath('')
  }, [open])

  const dialogRef = useDialogFocus({
    open,
    onClose,
    canClose: !busy,
    initialFocus: () => dialogRef.current?.querySelector<HTMLInputElement>('#gp-repo-path') ?? null,
  })

  if (!open) return null
  return (
    <div class="gp-dialog-overlay" onPointerDown={(event) => event.target === event.currentTarget && onClose()}>
      <section ref={dialogRef} class="gp-dialog is-small" role="dialog" aria-modal="true" aria-label="添加仓库" tabIndex={-1}>
        <header class="gp-dialog-head">
          <div>
            <span class="gp-dialog-kicker">仓库列表</span>
            <h2>添加 Git 仓库</h2>
          </div>
          <button type="button" class="gp-icon-button" aria-label="关闭" onClick={onClose}>
            <Icon name="close" size={14} />
          </button>
        </header>
        <div class="gp-dialog-body">
          <p class="gp-dialog-note">只添加本地目录引用，不会复制或修改仓库里的文件。</p>
          <label class="gp-field-label" for="gp-repo-path">仓库目录</label>
          <div class="gp-path-input">
            <input
              id="gp-repo-path"
              value={path}
              placeholder="D:\\Develop\\project"
              spellcheck={false}
              onInput={(event) => setPath((event.currentTarget as HTMLInputElement).value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && path.trim()) void onAdd(path.trim())
              }}
            />
            <button
              type="button"
              class="gp-button is-secondary"
              disabled={picking}
              onClick={async () => {
                setPicking(true)
                const picked = await onPick()
                if (picked) setPath(picked)
                setPicking(false)
              }}
            >
              {picking ? <Icon name="spinner" size={13} class="gp-spin" /> : <Icon name="folder" size={13} />}
              选择文件夹
            </button>
          </div>
          <p class="gp-dialog-hint">如果没有立即生效，请确认它是 Git 工作区，且 git 已加入 PATH。</p>
        </div>
        <footer class="gp-dialog-foot">
          <span />
          <button type="button" class="gp-button is-secondary" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            class="gp-button is-primary"
            disabled={!path.trim() || busy}
            onClick={() => void onAdd(path.trim())}
          >
            {busy ? <Icon name="spinner" size={13} class="gp-spin" /> : <Icon name="plus" size={13} />}
            添加
          </button>
        </footer>
      </section>
    </div>
  )
}

export function ConfirmDialog({
  repo,
  busy,
  onClose,
  onConfirm,
}: {
  repo: RepoSummary | null
  busy: boolean
  onClose: () => void
  onConfirm: () => void
}) {
  const dialogRef = useDialogFocus({
    open: Boolean(repo),
    onClose,
    canClose: !busy,
    initialFocus: () => dialogRef.current?.querySelector<HTMLElement>('.gp-dialog-foot .gp-button') ?? null,
  })

  if (!repo) return null
  return (
    <div class="gp-dialog-overlay" onPointerDown={(event) => event.target === event.currentTarget && onClose()}>
      <section ref={dialogRef} class="gp-dialog is-confirm" role="dialog" aria-modal="true" aria-label="移除仓库" tabIndex={-1}>
        <header class="gp-dialog-head">
          <div>
            <span class="gp-dialog-kicker">仓库列表</span>
            <h2>移除 {repo.name}？</h2>
          </div>
          <button type="button" class="gp-icon-button" aria-label="关闭" onClick={onClose}>
            <Icon name="close" size={14} />
          </button>
        </header>
        <div class="gp-dialog-body">
          <p class="gp-dialog-note">只会从 GitPane 的仓库列表移除，不会删除本地文件，也不会改动 Git 配置。</p>
          <code class="gp-confirm-path">{repo.path}</code>
        </div>
        <footer class="gp-dialog-foot">
          <span />
          <button type="button" class="gp-button is-secondary" onClick={onClose}>
            取消
          </button>
          <button type="button" class="gp-button is-danger" disabled={busy} onClick={onConfirm}>
            {busy ? <Icon name="spinner" size={13} class="gp-spin" /> : <Icon name="trash" size={13} />}
            移除
          </button>
        </footer>
      </section>
    </div>
  )
}

export function Toast({ message, tone, onClose }: { message: string; tone: 'ok' | 'error' | 'info'; onClose: () => void }) {
  useEffect(() => {
    const timer = window.setTimeout(onClose, tone === 'error' ? 9000 : 4200)
    return () => window.clearTimeout(timer)
  }, [message, tone, onClose])

  return (
    <div class={`gp-toast is-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      <Icon name={tone === 'error' ? 'alert' : tone === 'ok' ? 'check' : 'git'} size={14} />
      <span>{message}</span>
      <button type="button" aria-label="关闭提示" onClick={onClose}>
        <Icon name="close" size={12} />
      </button>
    </div>
  )
}
