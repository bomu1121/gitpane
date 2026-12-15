import { useEffect, useMemo, useRef, useState } from 'preact/hooks'

import { Icon } from './Icons'
import { useDialogFocus } from '../lib/dialogFocus'

export function PromptDialog({
  open,
  kicker,
  title,
  note,
  label,
  placeholder,
  initial,
  confirmText,
  busy,
  secondary,
  onClose,
  onConfirm,
}: {
  open: boolean
  kicker?: string
  title: string
  note?: string
  label: string
  placeholder?: string
  initial?: string
  confirmText?: string
  busy?: boolean
  secondary?: {
    label: string
    placeholder?: string
    initial?: string
    browseLabel?: string
    browse?: () => Promise<string | null>
  }
  onClose: () => void
  onConfirm: (value: string, second: string) => void
}) {
  const [value, setValue] = useState(initial || '')
  const [second, setSecond] = useState(secondary?.initial || '')
  const [picking, setPicking] = useState(false)

  useEffect(() => {
    if (!open) return
    setValue(initial || '')
    setSecond(secondary?.initial || '')
  }, [open, initial, secondary?.initial])

  const dialogRef = useDialogFocus({
    open,
    onClose,
    canClose: !busy,
    initialFocus: () => dialogRef.current?.querySelector<HTMLInputElement>('#gp-prompt-value') ?? null,
  })

  if (!open) return null
  const ready = Boolean(value.trim()) && (!secondary || Boolean(second.trim()))

  return (
    <div class="gp-dialog-overlay" onPointerDown={(event) => event.target === event.currentTarget && onClose()}>
      <section ref={dialogRef} class="gp-dialog is-prompt" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <header class="gp-dialog-head">
          <div>
            <span class="gp-dialog-kicker">{kicker || '源码管理'}</span>
            <h2>{title}</h2>
          </div>
          <button type="button" class="gp-icon-button" aria-label="关闭" onClick={onClose}>
            <Icon name="close" size={14} />
          </button>
        </header>
        <div class="gp-dialog-body">
          {note ? <p class="gp-dialog-note">{note}</p> : null}
          <label class="gp-field-label" for="gp-prompt-value">
            {label}
          </label>
          <input
            id="gp-prompt-value"
            class="gp-text-input"
            value={value}
            placeholder={placeholder}
            spellcheck={false}
            autofocus
            onInput={(event) => setValue((event.currentTarget as HTMLInputElement).value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && ready && !busy) onConfirm(value.trim(), second.trim())
            }}
          />
          {secondary ? (
            <>
              <label class="gp-field-label" for="gp-prompt-second">
                {secondary.label}
              </label>
              <div class="gp-path-input">
                <input
                  id="gp-prompt-second"
                  value={second}
                  placeholder={secondary.placeholder}
                  spellcheck={false}
                  onInput={(event) => setSecond((event.currentTarget as HTMLInputElement).value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && ready && !busy) onConfirm(value.trim(), second.trim())
                  }}
                />
                {secondary.browse ? (
                  <button
                    type="button"
                    class="gp-button is-secondary"
                    disabled={picking}
                    onClick={async () => {
                      setPicking(true)
                      const picked = await secondary.browse?.()
                      if (picked) setSecond(picked)
                      setPicking(false)
                    }}
                  >
                    {picking ? (
                      <Icon name="spinner" size={13} class="gp-spin" />
                    ) : (
                      <Icon name="folder" size={13} />
                    )}
                    {secondary.browseLabel || '选择文件夹'}
                  </button>
                ) : null}
              </div>
            </>
          ) : null}
        </div>
        <footer class="gp-dialog-foot">
          <span />
          <button type="button" class="gp-button is-secondary" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            class="gp-button is-primary"
            disabled={!ready || busy}
            onClick={() => onConfirm(value.trim(), second.trim())}
          >
            {busy ? <Icon name="spinner" size={13} class="gp-spin" /> : <Icon name="check" size={13} />}
            {confirmText || '确定'}
          </button>
        </footer>
      </section>
    </div>
  )
}

export interface PickerItem {
  value: string
  label: string
  detail?: string
  group?: string
  groupCollapsed?: boolean
}

export function PickerDialog({
  open,
  kicker,
  title,
  note,
  items,
  loading,
  busy,
  emptyText,
  onClose,
  onConfirm,
}: {
  open: boolean
  kicker?: string
  title: string
  note?: string
  items: PickerItem[]
  loading?: boolean
  busy?: boolean
  emptyText?: string
  onClose: () => void
  onConfirm: (value: string) => void
}) {
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState('')
  const [collapsed, setCollapsed] = useState<string[]>([])
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    setQuery('')
    setSelected('')
  }, [open])

  useEffect(() => {
    if (!open) return
    const names: string[] = []
    for (const item of items) {
      if (item.group && item.groupCollapsed && !names.includes(item.group)) names.push(item.group)
    }
    setCollapsed(names)
  }, [open, items])

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return items
    return items.filter((item) => `${item.label} ${item.detail || ''}`.toLowerCase().includes(needle))
  }, [items, query])

  const searching = query.trim().length > 0
  const visible = useMemo(
    () => (searching ? filtered : filtered.filter((item) => !item.group || !collapsed.includes(item.group))),
    [collapsed, filtered, searching],
  )

  const sections = useMemo(() => {
    const groups: { name: string; items: PickerItem[] }[] = []
    for (const item of filtered) {
      const name = item.group || ''
      let bucket = groups.find((group) => group.name === name)
      if (!bucket) {
        bucket = { name, items: [] }
        groups.push(bucket)
      }
      bucket.items.push(item)
    }
    return groups
  }, [filtered])

  useEffect(() => {
    if (!open || loading) return
    if (!visible.length) {
      if (selected) setSelected('')
      return
    }
    const first = visible[0]
    if (first && !visible.some((item) => item.value === selected)) setSelected(first.value)
  }, [visible, loading, open, selected])

  useEffect(() => {
    if (!open || !selected) return
    const list = listRef.current
    if (!list) return
    const row = [...list.querySelectorAll<HTMLElement>('.gp-branch-row')].find(
      (node) => node.dataset.value === selected,
    )
    if (!row) return
    const rowRect = row.getBoundingClientRect()
    const listRect = list.getBoundingClientRect()
    const section = row.closest('.gp-branch-section')
    const header = section?.querySelector<HTMLElement>('.gp-branch-group')
    const top = listRect.top + (header?.offsetHeight ?? 0)
    if (rowRect.top < top) list.scrollTop -= top - rowRect.top
    else if (rowRect.bottom > listRect.bottom) list.scrollTop += rowRect.bottom - listRect.bottom
  }, [open, selected])

  const dialogRef = useDialogFocus({
    open,
    onClose,
    canClose: !busy,
    initialFocus: () => dialogRef.current?.querySelector<HTMLInputElement>('.gp-search input') ?? null,
  })

  if (!open) return null

  return (
    <div class="gp-dialog-overlay" onPointerDown={(event) => event.target === event.currentTarget && onClose()}>
      <section ref={dialogRef} class="gp-dialog" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <header class="gp-dialog-head">
          <div>
            <span class="gp-dialog-kicker">{kicker || '源码管理'}</span>
            <h2>{title}</h2>
          </div>
          <button type="button" class="gp-icon-button" aria-label="关闭" onClick={onClose}>
            <Icon name="close" size={14} />
          </button>
        </header>
        <div class="gp-dialog-body">
          {note ? <p class="gp-dialog-note">{note}</p> : null}
          <label class="gp-search is-dialog">
            <Icon name="search" size={13} />
            <input
              value={query}
              placeholder="筛选"
              spellcheck={false}
              onInput={(event) => setQuery((event.currentTarget as HTMLInputElement).value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.preventDefault()
                  onClose()
                  return
                }
                if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && visible.length) {
                  event.preventDefault()
                  const current = visible.findIndex((item) => item.value === selected)
                  const delta = event.key === 'ArrowDown' ? 1 : -1
                  const next =
                    current < 0
                      ? delta === 1
                        ? 0
                        : visible.length - 1
                      : (current + delta + visible.length) % visible.length
                  const nextItem = visible[next]
                  if (nextItem) setSelected(nextItem.value)
                  return
                }
                if (event.key === 'Enter' && selected && !busy) {
                  event.preventDefault()
                  onConfirm(selected)
                }
              }}
            />
          </label>
          <div ref={listRef} class="gp-branch-list" role="listbox" aria-label={title}>
            {loading && <div class="gp-dialog-loading">正在读取…</div>}
            {!loading && !filtered.length && (
              <div class="gp-dialog-loading">{emptyText || '没有可选项'}</div>
            )}
            {sections.map((section) => {
              const folded = !searching && collapsed.includes(section.name)
              return (
                <div class="gp-branch-section" key={section.name || '_'}>
                  {section.name ? (
                    <button
                      type="button"
                      class={`gp-branch-group ${folded ? 'is-collapsed' : ''}`}
                      aria-expanded={!folded}
                      disabled={searching}
                      onClick={() =>
                        setCollapsed((current) =>
                          current.includes(section.name)
                            ? current.filter((name) => name !== section.name)
                            : [...current, section.name],
                        )
                      }
                    >
                      <Icon name="chevron" size={10} class="gp-branch-caret" />
                      <span class="gp-branch-group-label">{section.name}</span>
                      <span class="gp-branch-group-count">{section.items.length}</span>
                    </button>
                  ) : null}
                  {folded
                    ? null
                    : section.items.map((item) => (
                        <button
                          type="button"
                          key={item.value}
                          class={`gp-branch-row ${selected === item.value ? 'is-selected' : ''}`}
                          role="option"
                          aria-selected={selected === item.value}
                          data-value={item.value}
                          onClick={() => setSelected(item.value)}
                          onDblClick={() => !busy && onConfirm(item.value)}
                        >
                          <span class="gp-branch-name">{item.label}</span>
                          {item.detail ? <span class="gp-branch-detail">{item.detail}</span> : null}
                        </button>
                      ))}
                </div>
              )
            })}
          </div>
        </div>
        <footer class="gp-dialog-foot">
          <span />
          <button type="button" class="gp-button is-secondary" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            class="gp-button is-primary"
            disabled={!selected || busy}
            onClick={() => onConfirm(selected)}
          >
            {busy ? <Icon name="spinner" size={13} class="gp-spin" /> : <Icon name="check" size={13} />}
            确定
          </button>
        </footer>
      </section>
    </div>
  )
}

export function OutputDialog({
  open,
  text,
  busy,
  onRefresh,
  onClose,
}: {
  open: boolean
  text: string
  busy: boolean
  onRefresh: () => void
  onClose: () => void
}) {
  const dialogRef = useDialogFocus({
    open,
    onClose,
    canClose: !busy,
    initialFocus: () => dialogRef.current?.querySelector<HTMLElement>('.gp-dialog-head .gp-icon-button') ?? null,
  })

  if (!open) return null
  return (
    <div class="gp-dialog-overlay" onPointerDown={(event) => event.target === event.currentTarget && onClose()}>
      <section ref={dialogRef} class="gp-dialog is-output" role="dialog" aria-modal="true" aria-label="Git 输出" tabIndex={-1}>
        <header class="gp-dialog-head">
          <div>
            <span class="gp-dialog-kicker">Git</span>
            <h2>Git 输出</h2>
          </div>
          <button type="button" class="gp-icon-button" aria-label="关闭" onClick={onClose}>
            <Icon name="close" size={14} />
          </button>
        </header>
        <div class="gp-dialog-body">
          <pre class="gp-output">{text || '还没有执行过 Git 命令。'}</pre>
        </div>
        <footer class="gp-dialog-foot">
          <span />
          <button type="button" class="gp-button is-secondary" onClick={onClose}>
            关闭
          </button>
          <button type="button" class="gp-button is-primary" disabled={busy} onClick={onRefresh}>
            {busy ? <Icon name="spinner" size={13} class="gp-spin" /> : <Icon name="refresh" size={13} />}
            刷新
          </button>
        </footer>
      </section>
    </div>
  )
}

export function ActionConfirmDialog({
  open,
  kicker,
  title,
  note,
  confirmText,
  busy,
  onClose,
  onConfirm,
}: {
  open: boolean
  kicker?: string
  title: string
  note?: string
  confirmText: string
  busy?: boolean
  onClose: () => void
  onConfirm: () => void
}) {
  const dialogRef = useDialogFocus({
    open,
    onClose,
    canClose: !busy,
    initialFocus: () => dialogRef.current?.querySelector<HTMLElement>('.gp-dialog-foot .gp-button') ?? null,
  })

  if (!open) return null
  return (
    <div class="gp-dialog-overlay" onPointerDown={(event) => event.target === event.currentTarget && onClose()}>
      <section ref={dialogRef} class="gp-dialog is-confirm" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <header class="gp-dialog-head">
          <div>
            <span class="gp-dialog-kicker">{kicker || '源码管理'}</span>
            <h2>{title}</h2>
          </div>
          <button type="button" class="gp-icon-button" aria-label="关闭" onClick={onClose}>
            <Icon name="close" size={14} />
          </button>
        </header>
        <div class="gp-dialog-body">
          <p class="gp-dialog-note">{note}</p>
        </div>
        <footer class="gp-dialog-foot">
          <span />
          <button type="button" class="gp-button is-secondary" onClick={onClose}>
            取消
          </button>
          <button type="button" class="gp-button is-danger" disabled={busy} onClick={onConfirm}>
            {busy ? <Icon name="spinner" size={13} class="gp-spin" /> : <Icon name="alert" size={13} />}
            {confirmText}
          </button>
        </footer>
      </section>
    </div>
  )
}
