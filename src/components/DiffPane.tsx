import { Fragment } from 'preact'
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'

import { FileTypeIcon } from './FileTypeIcon'
import { Icon } from './Icons'
import { buildDiffView, type DiffBlock, type DiffRow, type DiffSide } from '../lib/diffView'
import type { GitDiff } from '../types'

const SKELETON_WIDTHS = Array.from({ length: 34 }, (_, index) => 22 + ((index * 19) % 52))
const EMPTY_FOLDS: Record<string, boolean> = {}

function sideView(side: DiffSide, position: 'left' | 'right', key: string) {
  return (
    <div class={`gp-diff-cell is-${position} is-${side.kind}`} key={key}>
      <span class="gp-diff-no">{side.no ?? ''}</span>
      <span class="gp-diff-text">
        {side.kind === 'empty'
          ? ' '
          : side.tokens.map((token, index) => (
              <span class={`tk-${token.cls}`} key={index}>
                {token.text}
              </span>
            ))}
      </span>
    </div>
  )
}

function rowView(row: DiffRow, key: string) {
  const changed = row.left.kind === 'del' || row.right.kind === 'add'
  return (
    <div class={`gp-diff-row${changed ? ' is-change' : ''}`} key={key}>
      {sideView(row.left, 'left', 'left')}
      {sideView(row.right, 'right', 'right')}
    </div>
  )
}

export function DiffPane({
  diff,
  loading,
  error,
  path,
  staged,
  kicker,
  onClose,
}: {
  diff: GitDiff | null
  loading: boolean
  error: string
  path: string
  staged: boolean
  kicker?: string
  onClose: () => void
}) {
  const view = useMemo(() => (diff ? buildDiffView(diff) : null), [diff])
  const identity = diff
    ? `${diff.path}:${diff.staged}:${diff.patch.length}:${diff.oldText?.length ?? 0}:${diff.newText?.length ?? 0}`
    : ''
  const [foldState, setFoldState] = useState<{ id: string; keys: Record<string, boolean> }>({
    id: '',
    keys: {},
  })
  const openFolds = foldState.id === identity ? foldState.keys : EMPTY_FOLDS
  const codeRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const node = codeRef.current
    if (!node) return
    const target = node.querySelector<HTMLElement>('.gp-diff-row.is-change .gp-diff-cell')
    if (!target) {
      node.scrollTop = 0
      return
    }
    const nodeRect = node.getBoundingClientRect()
    const targetRect = target.getBoundingClientRect()
    const offset = node.scrollTop + targetRect.top - nodeRect.top - Math.round(node.clientHeight * 0.32)
    node.scrollTop = Math.max(0, offset)
  }, [view])

  function toggleFold(key: string): void {
    setFoldState((current) => {
      const keys = current.id === identity ? { ...current.keys } : {}
      keys[key] = !keys[key]
      return { id: identity, keys }
    })
  }

  function blockView(block: DiffBlock, blockIndex: number) {
    if (block.kind === 'rows') {
      return block.rows.map((row, index) => rowView(row, `${blockIndex}-${index}`))
    }
    const open = Boolean(openFolds[block.key])
    if (!open) {
      return (
        <button
          type="button"
          class="gp-diff-fold"
          key={block.key}
          title={`展开 ${block.count} 行未改动`}
          onClick={() => toggleFold(block.key)}
        >
          <span class="gp-diff-fold-half">
            <Icon name="chevrons" size={12} />
            {block.count} 个隐藏的行
          </span>
          <span class="gp-diff-fold-half">
            <Icon name="chevrons" size={12} />
            {block.count} 个隐藏的行
          </span>
        </button>
      )
    }
    return (
      <Fragment key={block.key}>
        <button type="button" class="gp-diff-fold is-open" title="收起未改动区域" onClick={() => toggleFold(block.key)}>
          <span class="gp-diff-fold-half">
            <Icon name="chevron" size={12} />
            {block.count} 行未改动
          </span>
          <span class="gp-diff-fold-half">
            <Icon name="chevron" size={12} />
            {block.count} 行未改动
          </span>
        </button>
        {block.rows.map((row, index) => rowView(row, `${block.key}-${index}`))}
      </Fragment>
    )
  }

  // Keep the visible header bound to the visible patch. A click updates the
  // requested path first, but the old rows are still on screen; deriving the
  // header from the selected path here would pair a new title with stale rows.
  const stale = Boolean(diff && !error && (diff.path !== path || diff.staged !== staged))
  const shownPath = stale && diff ? diff.path : path
  const shownStaged = stale && diff ? diff.staged : staged
  const shownKicker = kicker || (shownStaged ? '已暂存差异' : '工作区差异')
  const name = shownPath.split('/').pop() || shownPath

  return (
    <aside class="gp-detail gp-diff" aria-label="文件差异" aria-busy={loading}>
      <div class="gp-detail-head">
        <div class="gp-diff-title">
          <span class="gp-detail-kicker">{shownKicker}</span>
          <h3 title={shownPath}>
            <FileTypeIcon path={shownPath} size={15} />
            <span>{name}</span>
          </h3>
          <div class="gp-diff-crumb">
            <span class="gp-diff-path">{shownPath}</span>
            {view?.scope && (
              <span class="gp-diff-scope" title={`${view.scope.icon} ${view.scope.label}`}>
                <b>{view.scope.icon}</b>
                <span>{view.scope.label}</span>
              </span>
            )}
          </div>
        </div>
        <button type="button" class="gp-icon-button" title="关闭" aria-label="关闭" onClick={onClose}>
          <Icon name="close" size={14} />
        </button>
      </div>
      <div class="gp-detail-body is-diff-body">
        {!diff && loading && (
          <div class="gp-diff-skeleton" role="status" aria-label="正在读取差异">
            {SKELETON_WIDTHS.map((width, index) => (
              <div class="gp-diff-skeleton-row" key={index} aria-hidden="true">
                <div class="gp-diff-skeleton-cell">
                  <span class="gp-diff-skeleton-no" />
                  <span class="gp-diff-skeleton-line" style={{ width: `${width}%` }} />
                </div>
                <div class="gp-diff-skeleton-cell">
                  <span class="gp-diff-skeleton-no" />
                  <span class="gp-diff-skeleton-line" style={{ width: `${100 - width / 2}%` }} />
                </div>
              </div>
            ))}
          </div>
        )}
        {!loading && error && (
          <div class="gp-detail-error">
            <Icon name="alert" size={15} />
            <span>{error}</span>
          </div>
        )}
        {diff && !error && (
          <>
            {(diff.binary || diff.truncated) && (
              <div class="gp-diff-notice">
                {diff.binary ? '二进制文件没有文本差异。' : '差异较大，已截断显示。'}
              </div>
            )}
            {view && view.blocks.length > 0 ? (
              <div class="gp-diff-code" key={`${diff.path}:${diff.staged}`} ref={codeRef}>
                <div class="gp-diff-editor">{view.blocks.map((block, index) => blockView(block, index))}</div>
              </div>
            ) : (
              <div class="gp-empty-state gp-diff-empty">
                <Icon name="file" size={24} />
                <b>没有文本差异</b>
                <span>可能是模式变更、空白设置差异或二进制文件。</span>
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  )
}
