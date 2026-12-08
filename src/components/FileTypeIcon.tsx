import type { JSX } from 'preact'

import { resolveSetiIcon } from '../lib/setiIcons'

export function FileTypeIcon({
  path,
  size = 16,
  class: className,
}: {
  path: string
  size?: number
  class?: string
}) {
  const icon = resolveSetiIcon(path)
  const style = {
    '--seti-color': icon.color,
    '--seti-color-light': icon.light,
    width: `${size}px`,
    height: `${size}px`,
    fontSize: `${size}px`,
  } as unknown as JSX.CSSProperties
  return (
    <span
      class={['gp-seti', className].filter(Boolean).join(' ')}
      style={style}
      data-char={icon.char}
      aria-hidden="true"
    />
  )
}
