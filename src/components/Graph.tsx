import type { JSX } from 'preact'

import type { GraphModel, GraphRow } from '../lib/graph'

function xFor(index: number): number {
  return 8 + index * 12
}

function curve(from: number, to: number, y1: number, y2: number): string {
  if (from === to) return `M ${from} ${y1} L ${to} ${y2}`
  const middle = y2 - 7
  return `M ${from} ${y1} L ${from} ${middle} C ${from} ${middle + 4}, ${to} ${middle + 3}, ${to} ${y2}`
}

function Row({ row, height, colors }: { row: GraphRow; height: number; colors: Map<string, string> }) {
  const commitX = xFor(row.lane)
  const pieces: JSX.Element[] = []

  for (let index = 0; index < row.before.length; index += 1) {
    const hash = row.before[index]
    if (!hash || hash === row.commit.hash) continue
    const next = row.after.indexOf(hash)
    if (next < 0) continue
    const x1 = xFor(index)
    const x2 = xFor(next)
    pieces.push(
      <path
        key={`pass-${index}-${hash}`}
        d={curve(x1, x2, 0, height)}
        style={{ stroke: colors.get(hash) || row.color }}
        stroke-width="1.35"
        fill="none"
        opacity=".86"
      />,
    )
  }

  pieces.push(
    <path d={`M ${commitX} 0 L ${commitX} ${height / 2}`} style={{ stroke: row.color }} stroke-width="1.5" fill="none" />,
  )

  row.parentLanes.forEach((parentLane, index) => {
    const x2 = xFor(parentLane)
    pieces.push(
      <path
        key={`parent-${index}`}
        d={curve(commitX, x2, height / 2, height)}
        style={{ stroke: row.color }}
        stroke-width="1.5"
        fill="none"
      />,
    )
  })

  pieces.push(
    <circle
      cx={commitX}
      cy={height / 2}
      r={row.parentLanes.length > 1 ? 3.4 : 3}
      style={{ fill: row.color, stroke: 'var(--gp-bg)' }}
      stroke-width="1.4"
    />,
  )

  return <>{pieces}</>
}

export function Graph({ model, height = 28 }: { model: GraphModel; height?: number }) {
  const width = Math.max(20, model.maxLanes * 12 + 6)
  return (
    <div class="gp-graph" style={{ width: `${width}px`, minWidth: `${width}px` }}>
      {model.rows.map((row) => (
        <div class="gp-graph-row" key={row.commit.hash} style={{ height: `${height}px` }}>
          <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
            <Row row={row} height={height} colors={model.colors} />
          </svg>
        </div>
      ))}
    </div>
  )
}
