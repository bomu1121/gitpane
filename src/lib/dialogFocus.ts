import { useEffect, useRef } from 'preact/hooks'

interface DialogFocusOptions {
  open: boolean
  onClose: () => void
  canClose?: boolean
  initialFocus?: () => HTMLElement | null
}

function focusables(root: HTMLElement): HTMLElement[] {
  return [
    ...root.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ),
  ].filter((element) => element.getClientRects().length > 0)
}

export function useDialogFocus({ open, onClose, canClose = true, initialFocus }: DialogFocusOptions) {
  const dialogRef = useRef<HTMLElement | null>(null)
  const closeRef = useRef(onClose)
  const canCloseRef = useRef(canClose)
  closeRef.current = onClose
  canCloseRef.current = canClose

  useEffect(() => {
    if (!open) return
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const timer = window.setTimeout(() => {
      const root = dialogRef.current
      const target = initialFocus?.() ?? (root ? focusables(root)[0] : null) ?? root
      target?.focus({ preventScroll: true })
    }, 0)

    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        if (!canCloseRef.current) return
        event.preventDefault()
        event.stopPropagation()
        closeRef.current()
        return
      }
      if (event.key !== 'Tab' || !dialogRef.current) return
      const root = dialogRef.current
      if (!root.contains(document.activeElement)) return
      const items = focusables(root)
      const first = items[0]
      const last = items[items.length - 1]
      if (!first || !last) {
        event.preventDefault()
        root.focus()
        return
      }
      if (event.shiftKey && (document.activeElement === first || document.activeElement === root)) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && (document.activeElement === last || document.activeElement === root)) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', onKeyDown)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('keydown', onKeyDown)
      if (previous?.isConnected) previous.focus({ preventScroll: true })
    }
  }, [open])

  return dialogRef
}
