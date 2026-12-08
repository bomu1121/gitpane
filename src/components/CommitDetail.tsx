import { useEffect, useState } from 'preact/hooks'

import { FileTypeIcon } from './FileTypeIcon'
import { Icon } from './Icons'
import { commitRefLabel } from '../lib/graph'
import { errorText, fullTime, splitPath } from '../lib/format'
import { rpc } from '../lib/transport'
import type { CommitFile, GitCommit } from '../types'

const commitFilesCache = new Map<string, CommitFile[]>()
const COMMIT_FILES_CACHE_LIMIT = 80

function commitFilesKey(repoId: string, hash: string): string {
  return repoId + '\u0000' + hash
}

function readCommitFiles(key: string): CommitFile[] | null {
  const hit = commitFilesCache.get(key)
  if (!hit) return null
  // Refresh insertion order so the least recently used commit is evicted.
  commitFilesCache.delete(key)
  commitFilesCache.set(key, hit)
  return hit
}

function writeCommitFiles(key: string, files: CommitFile[]): void {
  commitFilesCache.delete(key)
  commitFilesCache.set(key, files)
  if (commitFilesCache.size <= COMMIT_FILES_CACHE_LIMIT) return
  const oldest = commitFilesCache.keys().next().value
  if (oldest) commitFilesCache.delete(oldest)
}

export function CommitDetail({
  commit,
  repoId,
  repoName,
  selectedPath,
  onClose,
  onOpenFile,
}: {
  commit: GitCommit
  repoId: string
  repoName: string
  selectedPath: string
  onClose: () => void
  onOpenFile: (file: CommitFile) => void
}) {
  const currentKey = commitFilesKey(repoId, commit.hash)
  const [files, setFiles] = useState<CommitFile[]>(() => readCommitFiles(currentKey) ?? [])
  const [loading, setLoading] = useState(
    () => !commitFilesCache.has(currentKey),
  )
  const [error, setError] = useState('')
  const [filesKey, setFilesKey] = useState(currentKey)

  useEffect(() => {
    let live = true
    const key = commitFilesKey(repoId, commit.hash)
    const cached = readCommitFiles(key)
    setFilesKey(key)
    setError('')
    if (cached) {
      setFiles(cached)
      setLoading(false)
      return () => {
        live = false
      }
    }
    setFiles([])
    setLoading(true)
    rpc<CommitFile[]>('commitFiles', { id: repoId, hash: commit.hash })
      .then((list) => {
        writeCommitFiles(key, list)
        if (live) {
          setFiles(list)
        }
      })
      .catch((cause) => {
        if (live) setError(errorText(cause))
      })
      .finally(() => {
        if (live) setLoading(false)
      })
    return () => {
      live = false
    }
  }, [commit.hash, repoId])

  async function copyHash(): Promise<void> {
    try {
      await navigator.clipboard.writeText(commit.hash)
    } catch {
      // Clipboard can be unavailable in a sandboxed frame; the hash is still selectable.
    }
  }

  // Props change before effects run. Derive from the cache for the new key so
  // the previous commit's file rows never sit under the new commit header for
  // a frame.
  const switched = filesKey !== currentKey
  const switchedCache = switched ? commitFilesCache.get(currentKey) : null
  const shownFiles = switched ? (switchedCache ?? []) : files
  const shownLoading = switched ? !switchedCache : loading
  const shownError = switched ? '' : error
  return (
    <aside class="gp-detail gp-commit-detail" aria-label="提交详情">
      <div class="gp-detail-head">
        <div>
          <span class="gp-detail-kicker">提交详情</span>
          <h3>{commit.shortHash}</h3>
        </div>
        <button type="button" class="gp-icon-button" title="关闭" aria-label="关闭" onClick={onClose}>
          <Icon name="close" size={14} />
        </button>
      </div>
      <div class="gp-detail-body" key={commit.hash}>
        <p class="gp-detail-subject">{commit.subject}</p>
        <div class="gp-ref-line">
          {commit.refs.map((ref) => {
            const meta = commitRefLabel(ref)
            return (
              <span class={`gp-ref is-${meta.kind}`} key={ref}>
                {meta.label}
              </span>
            )
          })}
        </div>
        <dl class="gp-meta-list">
          <dt>作者</dt>
          <dd>{commit.author} &lt;{commit.email}&gt;</dd>
          <dt>时间</dt>
          <dd>{fullTime(commit.time)}</dd>
          <dt>父提交</dt>
          <dd class="gp-parents">{commit.parents.length ? commit.parents.map((hash) => hash.slice(0, 7)).join(' · ') : '无（根提交）'}</dd>
        </dl>
        <button type="button" class="gp-button is-secondary gp-copy-hash" onClick={() => void copyHash()}>
          <Icon name="copy" size={13} /> 复制完整哈希
        </button>
        <code class="gp-full-hash">{commit.hash}</code>
        <div class="gp-commit-files-head">
          <span>更改的文件</span>
          <span class="gp-commit-files-count">{shownLoading ? '' : shownFiles.length}</span>
        </div>
        {shownLoading ? (
          <div class="gp-commit-files is-loading" role="status" aria-label="正在读取提交文件">
            <span class="gp-commit-loading-dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          </div>
        ) : shownError ? (
          <p class="gp-inline-error">{shownError}</p>
        ) : shownFiles.length === 0 ? (
          <p class="gp-commit-empty">这次提交没有文件改动。</p>
        ) : (
          <div class="gp-commit-files">
            {shownFiles.map((file) => {
              const parts = splitPath(file.path)
              return (
                <button
                  type="button"
                  class={`gp-file-row gp-commit-file ${selectedPath === file.path ? 'is-active' : ''}`}
                  data-kind={file.kind}
                  key={`${file.origPath}:${file.path}`}
                  title={file.origPath ? `${file.origPath} → ${file.path}` : file.path}
                  onClick={() => onOpenFile(file)}
                >
                  <FileTypeIcon path={file.path} size={15} class="gp-file-icon" />
                  <span class="gp-file-path">
                    <span class="gp-file-name">{parts.name}</span>
                    <span class="gp-file-meta">
                      {repoName ? <span class="gp-file-repo">{repoName}</span> : null}
                      {repoName && parts.folder ? <span class="gp-file-dot" aria-hidden="true">•</span> : null}
                      {parts.folder ? <span class="gp-file-folder">{parts.folder}</span> : null}
                    </span>
                  </span>
                  <span class={`gp-file-status is-${file.kind}`}>{file.status}</span>
                </button>
              )
            })}
          </div>
        )}
      </div>
    </aside>
  )
}
