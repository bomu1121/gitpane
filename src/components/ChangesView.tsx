import { useState } from 'preact/hooks'

import { FileTypeIcon } from './FileTypeIcon'
import { Icon } from './Icons'
import { pluralChanges, splitPath, stagedKind, statusLabel, statusLetter, worktreeKind } from '../lib/format'
import { branchLabel, operationLabel } from '../lib/gitText'
import type { FileChange, RepoStatus } from '../types'

export interface SelectedFile {
  path: string
  staged: boolean
}

interface Props {
  status: RepoStatus
  busy: string
  selected: SelectedFile | null
  message: string
  onMessage: (value: string) => void
  onSelectFile: (file: SelectedFile) => void
  onStage: (paths: string[]) => void
  onUnstage: (paths: string[]) => void
  onStageAll: () => void
  onUnstageAll: () => void
  onCommit: (message: string) => Promise<boolean>
}

function FileRow({
  file,
  repoName,
  staged,
  active,
  busy,
  onSelect,
  onStage,
  onUnstage,
}: {
  file: FileChange
  repoName: string
  staged: boolean
  active: boolean
  busy: boolean
  onSelect: () => void
  onStage: () => void
  onUnstage: () => void
}) {
  const kind = staged ? stagedKind(file) : worktreeKind(file)
  const parts = splitPath(file.path)
  return (
    <div
      class={`gp-file-row ${active ? 'is-active' : ''}`}
      role="button"
      tabIndex={0}
      title={file.origPath ? `${file.origPath} → ${file.path}` : file.path}
      onClick={onSelect}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onSelect()
        }
      }}
      data-kind={kind}
    >
      <FileTypeIcon path={file.path} size={16} class="gp-file-icon" />
      <span class="gp-file-path">
        <span class="gp-file-name">{parts.name}</span>
        <span class="gp-file-meta">
          {repoName ? <span class="gp-file-repo">{repoName}</span> : null}
          {repoName && parts.folder ? <span class="gp-file-dot" aria-hidden="true">•</span> : null}
          {parts.folder ? <span class="gp-file-folder">{parts.folder}</span> : null}
        </span>
      </span>
      <span class="gp-file-actions">
        {staged ? (
          <button
            type="button"
            class="gp-row-action"
            title="取消暂存"
            aria-label="取消暂存"
            disabled={busy}
            onClick={(event) => {
              event.stopPropagation()
              onUnstage()
            }}
          >
            <Icon name="minus" size={12} />
          </button>
        ) : (
          <button
            type="button"
            class="gp-row-action"
            title="暂存更改"
            aria-label="暂存更改"
            disabled={busy}
            onClick={(event) => {
              event.stopPropagation()
              onStage()
            }}
          >
            <Icon name="plus" size={12} />
          </button>
        )}
      </span>
      <span class={`gp-file-status is-${kind}`} title={statusLabel(kind)}>
        {statusLetter(kind)}
      </span>
    </div>
  )
}

function Group({
  title,
  files,
  repoName,
  staged,
  actionLabel,
  actionIcon,
  busy,
  selected,
  onAction,
  onSelectFile,
  onStage,
  onUnstage,
}: {
  title: string
  files: FileChange[]
  repoName: string
  staged: boolean
  actionLabel: string
  actionIcon: 'plus' | 'minus'
  busy: boolean
  selected: SelectedFile | null
  onAction: () => void
  onSelectFile: (file: SelectedFile) => void
  onStage: (paths: string[]) => void
  onUnstage: (paths: string[]) => void
}) {
  const [open, setOpen] = useState(true)
  if (!files.length) return null
  return (
    <section class="gp-change-group">
      <div class="gp-group-head">
        <button type="button" class="gp-group-toggle" onClick={() => setOpen((value) => !value)}>
          <Icon name="chevron" size={11} class={open ? '' : 'is-closed'} />
          <span>{title}</span>
          <span class="gp-group-count">{files.length}</span>
        </button>
        <button
          type="button"
          class="gp-row-action is-group"
          title={actionLabel}
          aria-label={actionLabel}
          disabled={busy}
          onClick={onAction}
        >
          <Icon name={actionIcon} size={12} />
        </button>
      </div>
      {open && (
        <div class="gp-group-files">
          {files.map((file) => {
            const active = selected?.path === file.path && selected.staged === staged
            return (
              <FileRow
                key={`${staged ? 's' : 'w'}-${file.path}`}
                file={file}
                repoName={repoName}
                staged={staged}
                active={active}
                busy={busy}
                onSelect={() => onSelectFile({ path: file.path, staged })}
                onStage={() => onStage([file.path])}
                onUnstage={() => onUnstage([file.path])}
              />
            )
          })}
        </div>
      )}
    </section>
  )
}

export function ChangesView({
  status,
  busy,
  selected,
  message,
  onMessage,
  onSelectFile,
  onStage,
  onUnstage,
  onStageAll,
  onUnstageAll,
  onCommit,
}: Props) {
  const [submitting, setSubmitting] = useState(false)
  const staged = status.files.filter((file) => Boolean(file.index) && file.index !== '.' && file.index !== ' ')
  const working = status.files.filter((file) => file.worktree !== '.' && file.worktree !== ' ' && !file.untracked)
  const untracked = status.files.filter((file) => file.untracked)
  const canCommit = staged.length > 0 && message.trim().length > 0 && !submitting && !busy

  async function submit(): Promise<void> {
    if (!canCommit) return
    setSubmitting(true)
    const ok = await onCommit(message.trim())
    if (ok) onMessage('')
    setSubmitting(false)
  }

  return (
    <div class="gp-changes">
      <div class="gp-changes-scroll">
        {status.operation && (
          <div class="gp-operation">
            <Icon name="alert" size={13} />
            <span>仓库正在进行{operationLabel(status.operation)}，请先在终端完成或中止。</span>
          </div>
        )}
        <Group
          title="已暂存"
          files={staged}
          repoName={status.name}
          staged
          actionLabel="取消全部暂存"
          actionIcon="minus"
          busy={Boolean(busy)}
          selected={selected}
          onAction={onUnstageAll}
          onSelectFile={onSelectFile}
          onStage={onStage}
          onUnstage={onUnstage}
        />
        <Group
          title="更改"
          files={working}
          repoName={status.name}
          staged={false}
          actionLabel="暂存全部更改"
          actionIcon="plus"
          busy={Boolean(busy)}
          selected={selected}
          onAction={onStageAll}
          onSelectFile={onSelectFile}
          onStage={onStage}
          onUnstage={onUnstage}
        />
        <Group
          title="未跟踪"
          files={untracked}
          repoName={status.name}
          staged={false}
          actionLabel="暂存全部未跟踪"
          actionIcon="plus"
          busy={Boolean(busy)}
          selected={selected}
          onAction={onStageAll}
          onSelectFile={onSelectFile}
          onStage={onStage}
          onUnstage={onUnstage}
        />
        {!status.files.length && (
          <div class="gp-empty-state gp-changes-empty">
            <Icon name="check" size={26} />
            <b>工作区干净</b>
            <span>没有待提交的改动。</span>
          </div>
        )}
      </div>
      <div class="gp-commit-box">
        <textarea
          value={message}
          rows={3}
          spellcheck={false}
          placeholder={`消息（Ctrl+Enter 在“${branchLabel(status.branch || '')}”提交）`}
          onInput={(event) => onMessage((event.currentTarget as HTMLTextAreaElement).value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
              event.preventDefault()
              void submit()
            }
          }}
        />
        <div class="gp-commit-foot">
          <span class="gp-commit-hint">{pluralChanges(staged.length)}已暂存</span>
          <button
            type="button"
            class="gp-button is-primary gp-commit-button"
            disabled={!canCommit}
            onClick={() => void submit()}
          >
            {submitting || busy === 'commit' ? (
              <Icon name="spinner" size={13} class="gp-spin" />
            ) : (
              <Icon name="check" size={13} />
            )}
            提交
          </button>
        </div>
      </div>
    </div>
  )
}
