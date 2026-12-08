export type ChangeKind =
  | 'modified'
  | 'added'
  | 'deleted'
  | 'renamed'
  | 'copied'
  | 'typechange'
  | 'untracked'
  | 'conflicted'
  | 'unknown'

export interface FileChange {
  path: string
  origPath: string
  index: string
  worktree: string
  untracked: boolean
  conflicted: boolean
  kind: ChangeKind
}

export interface RepoSummary {
  id: string
  name: string
  path: string
  branch: string
  head: string
  upstream: string
  ahead: number
  behind: number
  staged: number
  unstaged: number
  untracked: number
  changed: number
  detached: boolean
  error: string
}

export interface RepoStatus extends RepoSummary {
  files: FileChange[]
  operation: string
}

export interface GitCommit {
  hash: string
  shortHash: string
  parents: string[]
  author: string
  email: string
  time: number
  refs: string[]
  subject: string
}

export interface GitBranch {
  name: string
  full: string
  kind: 'local' | 'remote'
  current: boolean
  upstream: string
  remote: string
}

export interface GitDiff {
  path: string
  staged: boolean
  patch: string
  binary: boolean
  truncated: boolean
  // Full file text is an optional host capability. When both sides are
  // present, the pane renders a true side-by-side editor with foldable
  // unchanged regions; otherwise it falls back to the patch-only view.
  oldText?: string
  newText?: string
  fullText?: boolean
}

export interface CommitFile {
  path: string
  origPath: string
  status: string
  kind: ChangeKind
}

export interface ActionResult {
  ok: boolean
  output: string
  code: number
}

export type RpcMethod =
  | 'listRepos'
  | 'summary'
  | 'addRepo'
  | 'removeRepo'
  | 'status'
  | 'log'
  | 'branches'
  | 'diff'
  | 'commitFiles'
  | 'commitDiff'
  | 'stage'
  | 'unstage'
  | 'stageAll'
  | 'unstageAll'
  | 'commit'
  | 'fetch'
  | 'pull'
  | 'gitAction'
  | 'gitOutput'
  | 'pickRepoFolder'

export type RpcParams = Record<string, unknown>
