import type { ChangeKind, FileChange } from '../types'
import { localizeGitText } from './gitText'

const STATUS_LABELS: Record<ChangeKind, string> = {
  modified: '已修改',
  added: '新增',
  deleted: '已删除',
  renamed: '已重命名',
  copied: '已复制',
  typechange: '类型变更',
  untracked: '未跟踪',
  conflicted: '冲突',
  unknown: '变更',
}

const STATUS_LETTERS: Record<ChangeKind, string> = {
  modified: 'M',
  added: 'A',
  deleted: 'D',
  renamed: 'R',
  copied: 'C',
  typechange: 'T',
  untracked: 'U',
  conflicted: '!',
  unknown: '·',
}

export function statusLabel(kind: ChangeKind): string {
  return STATUS_LABELS[kind] || STATUS_LABELS.unknown
}

export function statusLetter(kind: ChangeKind): string {
  return STATUS_LETTERS[kind] || STATUS_LETTERS.unknown
}

export function kindFromCode(code: string): ChangeKind {
  switch (code) {
    case 'M':
      return 'modified'
    case 'A':
      return 'added'
    case 'D':
      return 'deleted'
    case 'R':
      return 'renamed'
    case 'C':
      return 'copied'
    case 'T':
      return 'typechange'
    case 'U':
      return 'conflicted'
    default:
      return 'unknown'
  }
}

export function stagedKind(file: FileChange): ChangeKind {
  if (file.conflicted) return 'conflicted'
  return kindFromCode(file.index)
}

export function worktreeKind(file: FileChange): ChangeKind {
  if (file.untracked) return 'untracked'
  if (file.conflicted) return 'conflicted'
  return kindFromCode(file.worktree)
}

export function splitPath(path: string): { folder: string; name: string } {
  const normalized = path.replace(/\\/g, '/')
  const at = normalized.lastIndexOf('/')
  if (at < 0) return { folder: '', name: normalized }
  return { folder: normalized.slice(0, at + 1), name: normalized.slice(at + 1) }
}

export function shortPath(path: string, limit = 66): string {
  if (path.length <= limit) return path
  return `…${path.slice(path.length - limit + 1)}`
}

export function relativeTime(seconds: number): string {
  if (!seconds) return ''
  const delta = Math.max(0, Math.floor(Date.now() / 1000) - seconds)
  if (delta < 45) return '刚刚'
  if (delta < 3600) return `${Math.max(1, Math.floor(delta / 60))} 分钟前`
  if (delta < 86400) return `${Math.floor(delta / 3600)} 小时前`
  if (delta < 86400 * 30) return `${Math.floor(delta / 86400)} 天前`
  if (delta < 86400 * 365) return `${Math.floor(delta / (86400 * 30))} 个月前`
  return `${Math.floor(delta / (86400 * 365))} 年前`
}

export function fullTime(seconds: number): string {
  if (!seconds) return ''
  return new Date(seconds * 1000).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function pluralChanges(count: number): string {
  return count ? `${count} 项更改` : '无更改'
}

export function errorText(cause: unknown): string {
  const raw =
    cause instanceof Error
      ? cause.message
      : typeof cause === 'string'
        ? cause
        : String(cause ?? '未知错误')
  return localizeGitText(raw)
}
