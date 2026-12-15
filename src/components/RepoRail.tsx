import { Icon } from './Icons'
import { errorText } from '../lib/format'
import { branchLabel } from '../lib/gitText'
import type { RepoSummary } from '../types'

interface Props {
  repos: RepoSummary[]
  activeId: string
  onSelect: (id: string) => void
  onAdd: () => void
  onRemove: (repo: RepoSummary) => void
}

function initials(name: string): string {
  const clean = name.trim()
  if (!clean) return 'G'
  const ascii = clean.replace(/[^A-Za-z0-9]/g, '')
  if (ascii.length >= 2) return ascii.slice(0, 2).toUpperCase()
  return clean.slice(0, 2)
}

export function RepoRail({ repos, activeId, onSelect, onAdd, onRemove }: Props) {
  return (
    <aside class="gp-rail" aria-label="仓库列表">
      <div class="gp-rail-head">
        <span>仓库</span>
        <span class="gp-rail-count">{repos.length}</span>
        <button class="gp-icon-button" type="button" title="添加仓库" aria-label="添加仓库" onClick={onAdd}>
          <Icon name="plus" size={14} />
        </button>
      </div>
      <div class="gp-rail-list">
        {repos.map((repo) => {
          const active = repo.id === activeId
          return (
            <div
              key={repo.id}
              class={`gp-repo ${active ? 'is-active' : ''} ${repo.error ? 'is-broken' : ''}`}
              role="button"
              tabIndex={0}
              onClick={() => onSelect(repo.id)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') onSelect(repo.id)
              }}
              title={
                repo.error
                  ? errorText(repo.error)
                  : `${repo.name} · ${repo.branch ? branchLabel(repo.branch) : '未初始化'}\n${repo.path}`
              }
            >
              <div class="gp-repo-avatar">{initials(repo.name)}</div>
              <div class="gp-repo-body">
                <div class="gp-repo-title">
                  <span class="gp-repo-name">{repo.name}</span>
                  {repo.error ? (
                    <Icon name="alert" size={12} class="gp-warn" />
                  ) : repo.changed > 0 ? (
                    <span class="gp-repo-badge">{repo.changed}</span>
                  ) : null}
                </div>
                <div class="gp-repo-meta">
                  <Icon name="branch" size={11} />
                  <span class="gp-repo-branch">{repo.branch ? branchLabel(repo.branch) : '未初始化'}</span>
                  {repo.ahead > 0 && <span class="gp-ahead">↑{repo.ahead}</span>}
                  {repo.behind > 0 && <span class="gp-behind">↓{repo.behind}</span>}
                </div>
              </div>
              <button
                type="button"
                class="gp-repo-remove"
                title="从列表移除"
                aria-label={`从列表移除 ${repo.name}`}
                onClick={(event) => {
                  event.stopPropagation()
                  onRemove(repo)
                }}
              >
                <Icon name="close" size={12} />
              </button>
            </div>
          )
        })}
        {!repos.length && (
          <div class="gp-rail-empty">
            <Icon name="git" size={22} />
            <b>还没有仓库</b>
            <span>添加一个本地 Git 仓库开始。</span>
            <button type="button" class="gp-button is-secondary" onClick={onAdd}>
              <Icon name="plus" size={13} /> 添加仓库
            </button>
          </div>
        )}
      </div>
      <div class="gp-rail-foot">
        <span class="gp-live-dot" />
        按需读取
        <span>不常驻监听</span>
      </div>
    </aside>
  )
}
