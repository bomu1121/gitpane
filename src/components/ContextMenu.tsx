import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'

import { Icon } from './Icons'
import type { GitCommandId, MenuNode } from '../lib/gitMenu'

const EDGE = 8
const OPEN_DELAY = 120
const CLOSE_DELAY = 220
const TYPEAHEAD_DELAY = 600

type Enabled = (id: GitCommandId) => boolean
type OpenSubmenu = { index: number; focus: boolean } | null

function isAction(node: MenuNode): node is Extract<MenuNode, { kind: 'action' }> {
  return node.kind === 'action'
}

function nextEnabled(items: MenuNode[], from: number, step: 1 | -1, enabled: Enabled): number {
  for (let stepIndex = 1; stepIndex <= items.length; stepIndex += 1) {
    const index = (from + step * stepIndex + items.length * 2) % items.length
    const node = items[index]
    if (!node || node.kind === 'separator') continue
    if (node.kind === 'action' && !enabled(node.id)) continue
    return index
  }
  return -1
}

function isTypeaheadKey(event: KeyboardEvent): boolean {
  return event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey
}

export function ContextMenu({
  items,
  anchor,
  enabled,
  onPick,
  onClose,
  ignoreRef,
}: {
  items: MenuNode[]
  anchor: { x: number; y: number }
  enabled: Enabled
  onPick: (id: GitCommandId) => void
  onClose: () => void
  ignoreRef?: { current: HTMLElement | null }
}) {
  const rootRef = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState(anchor)

  useLayoutEffect(() => {
    const element = rootRef.current
    if (!element) return
    const rect = element.getBoundingClientRect()
    setPosition({
      x: Math.max(EDGE, Math.min(anchor.x, window.innerWidth - rect.width - EDGE)),
      y: Math.max(EDGE, Math.min(anchor.y, window.innerHeight - rect.height - EDGE)),
    })
  }, [anchor])

  useEffect(() => {
    function onPointerDown(event: PointerEvent): void {
      if (ignoreRef?.current?.contains(event.target as Node)) return
      if (!rootRef.current?.contains(event.target as Node)) onClose()
    }
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      }
    }
    function onWindowBlur(): void {
      onClose()
    }
    function onWindowResize(): void {
      onClose()
    }
    function onWindowScroll(event: Event): void {
      if (!rootRef.current?.contains(event.target as Node)) onClose()
    }
    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('blur', onWindowBlur)
    window.addEventListener('resize', onWindowResize)
    window.addEventListener('scroll', onWindowScroll, true)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('blur', onWindowBlur)
      window.removeEventListener('resize', onWindowResize)
      window.removeEventListener('scroll', onWindowScroll, true)
    }
  }, [onClose, ignoreRef])

  return (
    <div
      ref={rootRef}
      class="gp-menu"
      role="menu"
      aria-label="Git 操作"
      style={{ left: `${position.x}px`, top: `${position.y}px` }}
    >
      <MenuList items={items} enabled={enabled} onPick={onPick} onClose={onClose} root />
    </div>
  )
}

function MenuList({
  items,
  enabled,
  onPick,
  onClose,
  onBack,
  root = false,
  focusOnMount = root,
}: {
  items: MenuNode[]
  enabled: Enabled
  onPick: (id: GitCommandId) => void
  onClose: () => void
  onBack?: () => void
  root?: boolean
  focusOnMount?: boolean
}) {
  const listRef = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState(-1)
  const [openSubmenu, setOpenSubmenu] = useState<OpenSubmenu>(null)
  const typeahead = useRef({ text: '', timer: 0 })

  useEffect(() => {
    if (focusOnMount) listRef.current?.focus()
  }, [focusOnMount])

  useEffect(() => () => window.clearTimeout(typeahead.current.timer), [])

  function focusItem(index: number): void {
    setActive(index)
    setOpenSubmenu(null)
  }

  function runTypeahead(event: KeyboardEvent): void {
    const nextText = typeahead.current.text + event.key.toLowerCase()
    typeahead.current.text = nextText
    window.clearTimeout(typeahead.current.timer)
    typeahead.current.timer = window.setTimeout(() => {
      typeahead.current.text = ''
    }, TYPEAHEAD_DELAY)

    const start = active >= 0 ? active + 1 : 0
    for (let offset = 0; offset < items.length; offset += 1) {
      const index = (start + offset) % items.length
      const node = items[index]
      if (!node || node.kind === 'separator') continue
      if (node.kind === 'action' && !enabled(node.id)) continue
      if (node.label.toLowerCase().startsWith(nextText)) {
        setActive(index)
        setOpenSubmenu(null)
        break
      }
    }
    event.preventDefault()
  }

  function onKeyDown(event: KeyboardEvent): void {
    event.stopPropagation()
    if (event.key === 'Escape') {
      event.preventDefault()
      if (openSubmenu) {
        setOpenSubmenu(null)
        return
      }
      if (onBack) {
        onBack()
        return
      }
      onClose()
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      const next = nextEnabled(items, active < 0 ? (step === 1 ? -1 : 0) : active, step, enabled)
      if (next >= 0) focusItem(next)
      return
    }
    if (event.key === 'Home' || event.key === 'PageUp') {
      event.preventDefault()
      const next = nextEnabled(items, -1, 1, enabled)
      if (next >= 0) focusItem(next)
      return
    }
    if (event.key === 'End' || event.key === 'PageDown') {
      event.preventDefault()
      const next = nextEnabled(items, 0, -1, enabled)
      if (next >= 0) focusItem(next)
      return
    }
    if (event.key === 'ArrowRight') {
      const node = items[active]
      if (node?.kind === 'submenu') {
        event.preventDefault()
        setOpenSubmenu({ index: active, focus: true })
      }
      return
    }
    if (event.key === 'ArrowLeft') {
      if (openSubmenu) {
        event.preventDefault()
        setOpenSubmenu(null)
      } else if (onBack) {
        event.preventDefault()
        onBack()
      }
      return
    }
    if (event.key === 'Enter' || event.key === ' ') {
      const node = items[active]
      if (node && node.kind === 'action' && enabled(node.id)) {
        event.preventDefault()
        onPick(node.id)
      } else if (node?.kind === 'submenu') {
        event.preventDefault()
        setOpenSubmenu((current) => (current?.index === active ? null : { index: active, focus: true }))
      }
      return
    }
    if (isTypeaheadKey(event)) {
      runTypeahead(event)
    }
  }

  return (
    <div ref={listRef} class="gp-menu-list" role="none" tabIndex={-1} onKeyDown={onKeyDown}>
      {items.map((node, index) => {
        if (node.kind === 'separator') {
          return <div key={node.id} class="gp-menu-sep" role="separator" />
        }
        if (node.kind === 'submenu') {
          return (
            <SubMenu
              key={node.id}
              label={node.label}
              items={node.items}
              active={active === index}
              open={openSubmenu?.index === index}
              autoFocus={openSubmenu?.index === index && openSubmenu.focus}
              enabled={enabled}
              onHover={() => {
                setActive(index)
                setOpenSubmenu((current) => (current && current.index !== index ? null : current))
              }}
              onOpen={() => setOpenSubmenu({ index, focus: false })}
              onClose={() => setOpenSubmenu((current) => (current?.index === index ? null : current))}
              onFocusParent={() => listRef.current?.focus()}
              onPick={onPick}
              onCloseMenu={onClose}
            />
          )
        }
        const available = enabled(node.id)
        return (
          <button
            key={`${node.id}-${node.label}`}
            type="button"
            role="menuitem"
            class={`gp-menu-item ${active === index ? 'is-active' : ''}`}
            disabled={!available}
            onMouseEnter={() => {
              setActive(index)
              setOpenSubmenu(null)
            }}
            onClick={() => available && onPick(node.id)}
          >
            <span>{node.label}</span>
          </button>
        )
      })}
    </div>
  )
}

function SubMenu({
  label,
  items,
  active,
  open,
  autoFocus,
  enabled,
  onHover,
  onOpen,
  onClose,
  onFocusParent,
  onPick,
  onCloseMenu,
}: {
  label: string
  items: MenuNode[]
  active: boolean
  open: boolean
  autoFocus: boolean
  enabled: Enabled
  onHover: () => void
  onOpen: () => void
  onClose: () => void
  onFocusParent: () => void
  onPick: (id: GitCommandId) => void
  onCloseMenu: () => void
}) {
  const rowRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const timer = useRef(0)
  const [side, setSide] = useState<'right' | 'left'>('right')
  const [offsetY, setOffsetY] = useState(0)

  useEffect(() => () => window.clearTimeout(timer.current), [])

  function show(): void {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(onOpen, OPEN_DELAY)
  }

  function hide(): void {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(onClose, CLOSE_DELAY)
  }

  useLayoutEffect(() => {
    if (!open) return
    const row = rowRef.current?.getBoundingClientRect()
    const panel = panelRef.current?.getBoundingClientRect()
    if (!row || !panel) return
    setSide(row.right + panel.width > window.innerWidth - EDGE ? 'left' : 'right')
    const top = Math.max(EDGE, Math.min(row.top, window.innerHeight - panel.height - EDGE))
    setOffsetY(top - row.top)
  }, [open])

  return (
    <div
      ref={rowRef}
      class="gp-menu-subrow"
      onMouseEnter={() => {
        onHover()
        show()
      }}
      onMouseLeave={hide}
    >
      <button
        type="button"
        role="menuitem"
        aria-haspopup="menu"
        aria-expanded={open}
        class={`gp-menu-item ${active ? 'is-active' : ''}`}
        onClick={() => (open ? onClose() : onOpen())}
      >
        <span>{label}</span>
        <Icon name="chevron" size={12} class="gp-menu-arrow" />
      </button>
      {open ? (
        <div
          ref={panelRef}
          class="gp-menu is-sub"
          role="menu"
          aria-label={label}
          style={{
            [side === 'right' ? 'left' : 'right']: '100%',
            top: `${offsetY}px`,
          }}
        >
          <MenuList
            items={items}
            enabled={enabled}
            onPick={onPick}
            onClose={onCloseMenu}
            onBack={() => {
              onClose()
              onFocusParent()
            }}
            focusOnMount={autoFocus}
          />
        </div>
      ) : null}
    </div>
  )
}
