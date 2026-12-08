import type { GitCommit } from '../types'

export const GRAPH_COLORS = [
  'var(--gp-graph-1)',
  'var(--gp-graph-2)',
  'var(--gp-graph-3)',
  'var(--gp-graph-4)',
  'var(--gp-graph-5)',
  'var(--gp-graph-6)',
  'var(--gp-graph-7)',
  'var(--gp-graph-8)',
]

export interface GraphRow {
  commit: GitCommit
  lane: number
  before: string[]
  after: string[]
  parentLanes: number[]
  color: string
}

export interface GraphModel {
  rows: GraphRow[]
  maxLanes: number
  colors: Map<string, string>
}

export function buildGraph(commits: GitCommit[]): GraphModel {
  const lanes: Array<string | null> = []
  const colors = new Map<string, string>()
  let maxLanes = 1

  function colorFor(hash: string): string {
    let color = colors.get(hash)
    if (!color) {
      color = GRAPH_COLORS[colors.size % GRAPH_COLORS.length] || GRAPH_COLORS[0] || 'var(--gp-blue)'
      colors.set(hash, color)
    }
    return color
  }

  const rows: GraphRow[] = []
  for (const commit of commits) {
    let lane = lanes.indexOf(commit.hash)
    if (lane < 0) {
      lane = lanes.findIndex((value) => value === null)
      if (lane < 0) {
        lane = lanes.length
        lanes.push(commit.hash)
      } else {
        lanes[lane] = commit.hash
      }
    }

    const before = lanes.map((value) => value ?? '')
    maxLanes = Math.max(maxLanes, before.length)
    const parentLanes: number[] = []

    for (let index = 0; index < commit.parents.length; index += 1) {
      const parent = commit.parents[index]
      if (!parent) continue
      if (index === 0) {
        lanes[lane] = parent
        parentLanes.push(lane)
        continue
      }
      let parentLane = lanes.indexOf(parent)
      if (parentLane < 0) {
        parentLane = lanes.findIndex((value, slot) => slot !== lane && value === null)
        if (parentLane < 0) {
          parentLane = lanes.length
          lanes.push(parent)
        } else {
          lanes[parentLane] = parent
        }
      }
      parentLanes.push(parentLane)
    }

    if (commit.parents.length === 0) lanes[lane] = null
    while (lanes.length && lanes[lanes.length - 1] === null) lanes.pop()
    const after = lanes.map((value) => value ?? '')
    maxLanes = Math.max(maxLanes, after.length)

    rows.push({
      commit,
      lane,
      before,
      after,
      parentLanes,
      color: colorFor(commit.hash),
    })
  }

  return { rows, maxLanes: Math.max(1, maxLanes), colors }
}

export function commitRefLabel(ref: string): { label: string; kind: 'head' | 'branch' | 'tag' | 'remote' } {
  const clean = ref.trim()
  if (clean === 'HEAD' || clean.startsWith('HEAD ->')) {
    return { label: clean === 'HEAD' ? 'HEAD' : clean.replace('HEAD -> ', ''), kind: 'head' }
  }
  if (clean.startsWith('tag: ')) return { label: clean.slice(5), kind: 'tag' }
  if (clean.includes('/')) return { label: clean, kind: 'remote' }
  return { label: clean, kind: 'branch' }
}
