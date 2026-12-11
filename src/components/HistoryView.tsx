import { useMemo, useState } from 'preact/hooks'

import { Graph } from './Graph'
import { Icon } from './Icons'
import { QuietLoad } from '../lib/quiet-load'
import { buildGraph, commitRefLabel } from '../lib/graph'
import { relativeTime } from '../lib/format'
import type { GitCommit } from '../types'

interface Props {
  commits: GitCommit[]
  loading: boolean
  selectedHash: string
  compact?: boolean
  onSelect: (commit: GitCommit) => void
  onRefresh: () => void
}

export function HistoryView({ commits, loading, selectedHash, compact = false, onSelect, onRefresh }: Props) {
  const [query, setQuery] = useState('')
  const model = useMemo(() => buildGraph(commits), [commits])
  const filtered = useMemo(() => {
    const text = query.trim().toLowerCase()
    if (!text) return commits
    return commits.filter(
      (commit) =>
        commit.subject.toLowerCase().includes(text) ||
        commit.author.toLowerCase().includes(text) ||
        commit.shortHash.toLowerCase().includes(text) ||
        commit.refs.some((ref) => ref.toLowerCase().includes(text)),
    )
  }, [commits, query])
  const filteredGraph = useMemo(() => (query.trim() ? buildGraph(filtered) : model), [filtered, model, query])

  return (
    <div class={`gp-history${compact ? ' is-compact' : ''}`}>
      <div class="gp-history-tools">
        <label class="gp-search">
          <Icon name="search" size={13} />
          <input
            value={query}
            placeholder="筛选提交、作者或哈希"
            spellcheck={false}
            onInput={(event) => setQuery((event.currentTarget as HTMLInputElement).value)}
          />
        </label>
        <span class="gp-history-count">{filtered.length} 条</span>
        <button type="button" class="gp-icon-button" title="刷新历史" aria-label="刷新历史" onClick={onRefresh}>
          <Icon name="refresh" size={13} class={loading ? 'gp-spin' : ''} />
        </button>
      </div>
      <div class="gp-history-head">
        <span class="gp-history-graph-head">提交图</span>
        <span>提交</span>
        <span>作者</span>
        <span>时间</span>
      </div>
      <div class="gp-history-scroll">
        {filtered.length > 0 ? (
          <div class="gp-history-grid">
            <Graph model={filteredGraph} height={24} />
            <div class="gp-commit-list">
              {filteredGraph.rows.map((row) => {
                const commit = row.commit
                const active = commit.hash === selectedHash
                return (
                  <div
                    key={commit.hash}
                    class={`gp-commit-row ${active ? 'is-active' : ''}`}
                    role="button"
                    tabIndex={0}
                    onClick={() => onSelect(commit)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        onSelect(commit)
                      }
                    }}
                    title={`${commit.shortHash} · ${commit.subject}`}
                  >
                    <div class="gp-commit-main">
                      <span class="gp-commit-subject">{commit.subject || '（无提交信息）'}</span>
                      {commit.refs.map((ref) => {
                        const meta = commitRefLabel(ref)
                        return (
                          <span class={`gp-ref is-${meta.kind}`} key={ref}>
                            {meta.kind === 'tag' ? '◇' : meta.kind === 'remote' ? '⌁' : '⎇'} {meta.label}
                          </span>
                        )
                      })}
                    </div>
                    <span class="gp-commit-author">{commit.author}</span>
                    <span class="gp-commit-time" title={new Date(commit.time * 1000).toLocaleString('zh-CN')}>
                      {relativeTime(commit.time)}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
        ) : loading ? (
          <QuietLoad label="正在读取提交历史…" compact />
        ) : (
          <div class="gp-empty-state">
            <Icon name="history" size={26} />
            <b>{query ? '没有匹配的提交' : '还没有提交记录'}</b>
            <span>{query ? '换一个关键词试试。' : '这个仓库还没有任何历史。'}</span>
          </div>
        )}
      </div>
    </div>
  )
}
