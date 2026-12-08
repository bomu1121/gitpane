import type { JSX } from 'preact'

export type IconName =
  | 'git'
  | 'branch'
  | 'refresh'
  | 'plus'
  | 'minus'
  | 'chevron'
  | 'chevrons'
  | 'more'
  | 'close'
  | 'check'
  | 'upload'
  | 'download'
  | 'history'
  | 'changes'
  | 'folder'
  | 'file'
  | 'search'
  | 'trash'
  | 'alert'
  | 'arrow-left'
  | 'spinner'
  | 'copy'

interface Props extends JSX.SVGAttributes<SVGSVGElement> {
  name: IconName
  size?: number
}

const PATHS: Record<IconName, JSX.Element> = {
  git: (
    <>
      <circle cx="6" cy="4" r="1.6" />
      <circle cx="6" cy="12" r="1.6" />
      <circle cx="11.2" cy="7.6" r="1.6" />
      <path d="M6 5.6v4.8M7.4 7.6h2.2M6 10.4c0 1 .8 1.6 2 1.6h1.4" />
    </>
  ),
  branch: (
    <>
      <circle cx="5" cy="3.6" r="1.7" />
      <circle cx="5" cy="12.4" r="1.7" />
      <circle cx="11" cy="6.2" r="1.7" />
      <path d="M5 5.3v5.4M6.7 6.2h1.8c1.3 0 2.5 1.1 2.5 2.5v2.1" />
    </>
  ),
  refresh: (
    <>
      <path d="M13 7a5 5 0 1 1-1.5-3.5" />
      <path d="M13 2.8V7H8.8" />
    </>
  ),
  plus: <path d="M8 3v10M3 8h10" />,
  minus: <path d="M3 8h10" />,
  chevron: <path d="m5 6 3 3 3-3" />,
  chevrons: (
    <>
      <path d="m5 2.8 3 3 3-3" />
      <path d="m5 13.2 3-3 3 3" />
    </>
  ),
  more: (
    <>
      <circle cx="3.5" cy="8" r="1" fill="currentColor" stroke="none" />
      <circle cx="8" cy="8" r="1" fill="currentColor" stroke="none" />
      <circle cx="12.5" cy="8" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  close: <path d="m4 4 8 8M12 4l-8 8" />,
  check: <path d="m3.2 8.3 3.1 3.1 6.7-7" />,
  upload: (
    <>
      <path d="M8 10.5V2.8M5 5.7 8 2.8l3 2.9" />
      <path d="M3 10.8v1.7c0 .6.5 1 1 1h8c.5 0 1-.4 1-1v-1.7" />
    </>
  ),
  download: (
    <>
      <path d="M8 2.8v7.7M5 7.6l3 2.9 3-2.9" />
      <path d="M3 10.8v1.7c0 .6.5 1 1 1h8c.5 0 1-.4 1-1v-1.7" />
    </>
  ),
  history: (
    <>
      <path d="M2.8 8a5.2 5.2 0 1 0 1.5-3.7" />
      <path d="M2.8 3.2v3h3M8 5v3.2l2.2 1.3" />
    </>
  ),
  changes: (
    <>
      <path d="M5.2 3.2h7.2M3.6 8h8.8M5.2 12.8h7.2" />
      <circle cx="4" cy="3.2" r=".7" fill="currentColor" stroke="none" />
      <circle cx="2.8" cy="8" r=".7" fill="currentColor" stroke="none" />
      <circle cx="4" cy="12.8" r=".7" fill="currentColor" stroke="none" />
    </>
  ),
  folder: <path d="M2.4 4.1h4l1 1.2h6.2v7.2c0 .7-.6 1.2-1.2 1.2H3.6c-.7 0-1.2-.5-1.2-1.2V4.1Z" />,
  file: (
    <>
      <path d="M4 2.4h5l3 3v8.2H4z" />
      <path d="M9 2.6v3h3" />
    </>
  ),
  search: (
    <>
      <circle cx="7" cy="7" r="4" />
      <path d="m10 10 3.2 3.2" />
    </>
  ),
  trash: (
    <>
      <path d="M3.5 4.5h9M6 4.5V3h4v1.5M4.6 4.5l.6 8h5.6l.6-8" />
      <path d="M6.8 7v3M9.2 7v3" />
    </>
  ),
  alert: (
    <>
      <path d="M8 2.5 14 13H2z" />
      <path d="M8 6v3.2M8 11.3v.2" />
    </>
  ),
  'arrow-left': <path d="M13 8H3.5M7 4.5 3.5 8 7 11.5" />,
  spinner: <path d="M8 2.5a5.5 5.5 0 1 0 5.5 5.5" />,
  copy: (
    <>
      <rect x="5.2" y="5.2" width="7.3" height="7.3" rx="1" />
      <path d="M10.6 5.2V3.6c0-.6-.5-1-1-1H3.6c-.6 0-1 .4-1 1v6c0 .6.4 1 1 1h1.6" />
    </>
  ),
}

export function Icon({ name, size = 14, class: className, ...rest }: Props) {
  const classes = ['gp-icon', className].filter(Boolean).join(' ')
  return (
    <svg
      viewBox="0 0 16 16"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      stroke-width="1.25"
      stroke-linecap="round"
      stroke-linejoin="round"
      class={classes}
      aria-hidden="true"
      {...rest}
    >
      {PATHS[name]}
    </svg>
  )
}
