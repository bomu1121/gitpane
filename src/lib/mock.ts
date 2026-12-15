import { installMockHandler } from './transport'
import type {
  ActionResult,
  CommitFile,
  GitBranch,
  GitCommit,
  GitDiff,
  RepoStatus,
  RepoSummary,
  RpcMethod,
  RpcParams,
} from '../types'

const now = Math.floor(Date.now() / 1000)

const repos: RepoSummary[] = [
  {
    id: 'yebian',
    name: 'yebian',
    path: 'D:\\Develop\\yebian',
    branch: 'feat/gitpane-shell',
    head: 'c41d9a7',
    upstream: 'origin/feat/gitpane-shell',
    ahead: 2,
    behind: 1,
    staged: 2,
    unstaged: 5,
    untracked: 2,
    changed: 7,
    detached: false,
    error: '',
  },
  {
    id: 'model-platform-web',
    name: 'model-platform-web',
    path: 'D:\\Develop\\model-platform-web',
    branch: 'develop',
    head: '9ad31c2',
    upstream: 'origin/develop',
    ahead: 0,
    behind: 3,
    staged: 0,
    unstaged: 2,
    untracked: 0,
    changed: 2,
    detached: false,
    error: '',
  },
  {
    id: 'custom-website-admin',
    name: 'custom-website-admin',
    path: 'D:\\Develop\\custom-website-admin',
    branch: 'feature/p360',
    head: '41b8e02',
    upstream: 'origin/feature/p360',
    ahead: 1,
    behind: 0,
    staged: 1,
    unstaged: 3,
    untracked: 1,
    changed: 4,
    detached: false,
    error: '',
  },
  {
    id: 'data-portal',
    name: 'data-portal',
    path: 'D:\\Develop\\data-portal',
    branch: 'feature/neo-data',
    head: '77cf113',
    upstream: 'origin/feature/neo-data',
    ahead: 0,
    behind: 0,
    staged: 0,
    unstaged: 0,
    untracked: 0,
    changed: 0,
    detached: false,
    error: '',
  },
  {
    id: 'data-element-computing-web',
    name: 'data-element-computing-web',
    path: 'D:\\Develop\\data-element-computing-web',
    branch: 'ai_learn/feature/ch',
    head: '0d8ab31',
    upstream: 'origin/ai_learn/feature/ch',
    ahead: 0,
    behind: 0,
    staged: 0,
    unstaged: 0,
    untracked: 0,
    changed: 0,
    detached: false,
    error: 'fatal: unable to read repository index',
  },
]

const commits: GitCommit[] = [
  {
    hash: 'c41d9a7d0b4c6c2f6d0e3b9a1f5c7e2d8a4b6c10',
    shortHash: 'c41d9a7',
    parents: ['1a7c4e9d2b5f8a3c6d9e0b1f4a7c2e5d8b3f6a91'],
    author: 'yebian',
    email: 'yebian@local',
    time: now - 420,
    refs: ['HEAD -> feat/gitpane-shell', 'origin/feat/gitpane-shell'],
    subject: 'style(GitPane): 对齐文溯主题与排版基线',
  },
  {
    hash: '1a7c4e9d2b5f8a3c6d9e0b1f4a7c2e5d8b3f6a91',
    shortHash: '1a7c4e9',
    parents: ['7f2d5b8e1a4c6f9d3b0e5a8c2f6d1b4e7a9c3f52'],
    author: 'yebian',
    email: 'yebian@local',
    time: now - 2_700,
    refs: [],
    subject: 'feat(GitPane): 增加拉取自对话框',
  },
  {
    hash: '7f2d5b8e1a4c6f9d3b0e5a8c2f6d1b4e7a9c3f52',
    shortHash: '7f2d5b8',
    parents: ['5c8e1a4f7d2b9e6c3a0f5b8d1e4c7a2f6b9d3e80'],
    author: 'yebian',
    email: 'yebian@local',
    time: now - 8_200,
    refs: [],
    subject: 'fix(GitPane): 关闭面板后释放仓库状态',
  },
  {
    hash: '5c8e1a4f7d2b9e6c3a0f5b8d1e4c7a2f6b9d3e80',
    shortHash: '5c8e1a4',
    parents: ['3b0f7d2a5c8e1b4f9d6a3c0e7b2f5d8a1c4e6b93', '9e4c1b7f3a0d6c9e2b5f8a4d1c7e0b3f6a9d2c55'],
    author: 'yebian',
    email: 'yebian@local',
    time: now - 15_000,
    refs: [],
    subject: 'Merge branch develop into feat/gitpane-shell',
  },
  {
    hash: '3b0f7d2a5c8e1b4f9d6a3c0e7b2f5d8a1c4e6b93',
    shortHash: '3b0f7d2',
    parents: ['b6d9e2f5a8c1b4e7d0f3a6c9b2e5d8f1a4c7b0e3'],
    author: 'yebian',
    email: 'yebian@local',
    time: now - 26_000,
    refs: [],
    subject: 'feat(GitPane): 按文件暂存与提交',
  },
  {
    hash: '9e4c1b7f3a0d6c9e2b5f8a4d1c7e0b3f6a9d2c55',
    shortHash: '9e4c1b7',
    parents: ['b6d9e2f5a8c1b4e7d0f3a6c9b2e5d8f1a4c7b0e3'],
    author: 'yebian',
    email: 'yebian@local',
    time: now - 38_000,
    refs: ['origin/develop'],
    subject: 'docs: 补充插件权限与按需启动边界',
  },
  {
    hash: 'b6d9e2f5a8c1b4e7d0f3a6c9b2e5d8f1a4c7b0e3',
    shortHash: 'b6d9e2f',
    parents: ['e8a1c4f7b0d3e6a9c2f5b8d1e4a7c0f3b6d9e2a5'],
    author: 'yebian',
    email: 'yebian@local',
    time: now - 58_000,
    refs: [],
    subject: 'feat(GitPane): 提交图谱与引用标签',
  },
  {
    hash: 'e8a1c4f7b0d3e6a9c2f5b8d1e4a7c0f3b6d9e2a5',
    shortHash: 'e8a1c4f',
    parents: ['4d7a0c3f6b9e2a5d8c1f4b7e0a3d6c9f2b5e8a41'],
    author: 'yebian',
    email: 'yebian@local',
    time: now - 86_000,
    refs: [],
    subject: 'feat(GitPane): 多仓库改动总览',
  },
  {
    hash: '4d7a0c3f6b9e2a5d8c1f4b7e0a3d6c9f2b5e8a41',
    shortHash: '4d7a0c3',
    parents: ['d2f5b8e1a4c7d0f3b6e9a2c5f8b1d4e7a0c3f6b2'],
    author: 'yebian',
    email: 'yebian@local',
    time: now - 132_000,
    refs: [],
    subject: 'chore: 初始化插件站点与本地桥接',
  },
  {
    hash: 'd2f5b8e1a4c7d0f3b6e9a2c5f8b1d4e7a0c3f6b2',
    shortHash: 'd2f5b8e',
    parents: ['f9c2e5b8a1d4c7f0b3e6a9d2c5f8b1e4a7d0c3f6'],
    author: 'yebian',
    email: 'yebian@local',
    time: now - 220_000,
    refs: ['origin/main'],
    subject: 'feat(shell): 左侧栏插件入口与路由',
  },
  {
    hash: 'f9c2e5b8a1d4c7f0b3e6a9d2c5f8b1e4a7d0c3f6',
    shortHash: 'f9c2e5b',
    parents: [],
    author: 'yebian',
    email: 'yebian@local',
    time: now - 480_000,
    refs: ['tag: v0.1.0'],
    subject: 'chore: 建立 GitPane 独立仓库',
  },
]

const statuses: Record<string, RepoStatus> = {
  yebian: {
    ...repos[0]!,
    operation: '',
    files: [
      { path: 'src/App.vue', origPath: '', index: 'M', worktree: ' ', untracked: false, conflicted: false, kind: 'modified' },
      { path: 'src/lib/api.ts', origPath: '', index: 'M', worktree: ' ', untracked: false, conflicted: false, kind: 'modified' },
      { path: 'src-tauri/src/lib.rs', origPath: '', index: ' ', worktree: 'M', untracked: false, conflicted: false, kind: 'modified' },
      { path: 'src/views/GitPaneView.vue', origPath: '', index: ' ', worktree: 'A', untracked: true, conflicted: false, kind: 'untracked' },
      { path: 'src/styles/plugins.css', origPath: '', index: ' ', worktree: 'M', untracked: false, conflicted: false, kind: 'modified' },
      { path: 'docs/GITPANE.md', origPath: '', index: ' ', worktree: '?', untracked: true, conflicted: false, kind: 'untracked' },
      { path: 'shots/old-shell.png', origPath: '', index: ' ', worktree: 'D', untracked: false, conflicted: false, kind: 'deleted' },
    ],
  },
  'model-platform-web': {
    ...repos[1]!,
    operation: '',
    files: [
      { path: 'src/views/management/combineProductModel.vue', origPath: '', index: ' ', worktree: 'M', untracked: false, conflicted: false, kind: 'modified' },
      { path: 'src/views/management/discount/ScopeConfigDialog.vue', origPath: '', index: ' ', worktree: 'M', untracked: false, conflicted: false, kind: 'modified' },
    ],
  },
  'custom-website-admin': {
    ...repos[2]!,
    operation: 'merge',
    files: [
      { path: '.env.production', origPath: '', index: 'M', worktree: ' ', untracked: false, conflicted: false, kind: 'modified' },
      { path: 'yarn.lock', origPath: '', index: 'M', worktree: ' ', untracked: false, conflicted: false, kind: 'modified' },
      { path: 'src/module/common/tools/commonToolsNews.vue', origPath: '', index: ' ', worktree: 'M', untracked: false, conflicted: false, kind: 'modified' },
      { path: 'src/assets/home/headerLogo_old.png', origPath: '', index: ' ', worktree: '?', untracked: true, conflicted: false, kind: 'untracked' },
    ],
  },
  'data-portal': {
    ...repos[3]!,
    operation: '',
    files: [],
  },
  'data-element-computing-web': {
    ...repos[4]!,
    operation: '',
    files: [],
  },
}

// The headless stability scenarios need real stage/unstage/commit transitions,
// not a static list. Keep a mutable copy so the layout can be sampled while
// rows actually move between groups and disappear after a commit.
const liveStatuses: Record<string, RepoStatus> = structuredClone(statuses)

function recalcStatus(status: RepoStatus): void {
  const staged = status.files.filter((file) => file.index && file.index !== '.' && file.index !== ' ')
  const working = status.files.filter(
    (file) => file.worktree !== '.' && file.worktree !== ' ' && !file.untracked,
  )
  status.staged = staged.length
  status.unstaged = working.length
  status.untracked = status.files.filter((file) => file.untracked).length
  status.changed = status.files.length
}

function stageFiles(status: RepoStatus, paths: string[] | null): void {
  for (const file of status.files) {
    if (paths && !paths.includes(file.path)) continue
    const letter = file.worktree !== ' ' && file.worktree !== '.' ? file.worktree : 'M'
    file.index = file.untracked ? 'A' : letter
    file.worktree = ' '
    file.untracked = false
    if (file.index === 'A') file.kind = 'added'
  }
  recalcStatus(status)
}

function unstageFiles(status: RepoStatus, paths: string[] | null): void {
  for (const file of status.files) {
    if (paths && !paths.includes(file.path)) continue
    if (file.index === ' ' || file.index === '.') continue
    const letter = file.index
    file.index = ' '
    if (letter === 'A') {
      file.untracked = true
      file.worktree = '?'
      file.kind = 'untracked'
    } else {
      file.worktree = letter
      file.untracked = false
    }
  }
  recalcStatus(status)
}

const branches: GitBranch[] = [
  { name: 'origin', full: 'refs/remotes/origin/HEAD', kind: 'remote', current: false, upstream: '', remote: '' },
  { name: 'origin/develop', full: 'refs/remotes/origin/develop', kind: 'remote', current: false, upstream: '', remote: 'origin' },
  { name: 'origin/main', full: 'refs/remotes/origin/main', kind: 'remote', current: false, upstream: '', remote: 'origin' },
  { name: 'origin/feature/p360', full: 'refs/remotes/origin/feature/p360', kind: 'remote', current: false, upstream: '', remote: 'origin' },
  { name: 'origin/feat/gitpane-shell', full: 'refs/remotes/origin/feat/gitpane-shell', kind: 'remote', current: false, upstream: '', remote: 'origin' },
  { name: 'feat/gitpane-shell', full: 'refs/heads/feat/gitpane-shell', kind: 'local', current: true, upstream: 'origin/feat/gitpane-shell', remote: '' },
  { name: 'develop', full: 'refs/heads/develop', kind: 'local', current: false, upstream: 'origin/develop', remote: '' },
]

function fixtureVue(): { oldText: string; newText: string } {
  const filler = (line: number) =>
    `    <div class="fixture-row-${line}" :data-index="${line}">{{ label${line} }}</div>`
  const base: Record<number, string> = {
    1: '<template>',
    621: '</template>',
    622: '',
    623: '<script setup lang="ts">',
    624: "import { ref } from 'vue'",
    625: "const newSecurityGroupName = ref('')",
    626: '</script>',
    627: '<style scoped>',
    628: '.security-group-name-input {',
    629: '  font-family: "Microsoft YaHei";',
    630: '  align-items: center;',
    631: '  gap: 8px;',
    632: '}',
    633: '',
    634: '.security-group-name-status {',
    635: '  display: flex;',
    636: '  align-items: center;',
    637: '}',
    638: '',
    639: '.el-icon {',
    640: '  font-size: 16px;',
    641: '}',
    642: '',
    643: '.el-icon.is-loading {',
    644: '  color: #409eff;',
    645: '}',
    646: '',
    647: '.el-icon.is-error {',
    648: '  color: #f56c6c;',
    649: '}',
  }
  const next: Record<number, string> = {
    ...base,
    631: '  gap: 6px;',
    634: '.security-group-name-item {',
    635: '  margin-bottom: 0;',
    636: '  content: "安全组";',
    637: '',
    638: '  :deep(.el-form-item__content) {',
    639: '    line-height: 1;',
    640: '  }',
    641: '}',
    642: '',
    643: '.security-group-name-status {',
    644: '  display: flex;',
    645: '  align-items: center;',
    646: '}',
    647: '',
    648: '.el-icon {',
    649: '  font-size: 16px;',
    650: '}',
    651: '',
    652: '.el-icon.is-loading {',
    653: '  color: #3b82f6;',
    654: '}',
    655: '',
    656: '.el-icon.is-error {',
    657: '  color: #f56c6c;',
    658: '}',
  }
  const make = (overrides: Record<number, string>, total: number) =>
    Array.from({ length: total }, (_, index) => overrides[index + 1] ?? filler(index + 1))
  return { oldText: make(base, 690).join('\n'), newText: make(next, 699).join('\n') }
}

const fixtureText = fixtureVue()

const diff: GitDiff = {
  path: 'src/App.vue',
  staged: false,
  binary: false,
  truncated: false,
  fullText: true,
  oldText: fixtureText.oldText,
  newText: fixtureText.newText,
  patch: [
    'diff --git a/src/App.vue b/src/App.vue',
    'index 1a2b3c4..5d6e7f8 100644',
    '--- a/src/App.vue',
    '+++ b/src/App.vue',
    '@@ -628,10 +628,19 @@',
    ' .security-group-name-input {',
    '   font-family: "Microsoft YaHei";',
    '   align-items: center;',
    '-  gap: 8px;',
    '+  gap: 6px;',
    ' }',
    ' ',
    '+.security-group-name-item {',
    '+  margin-bottom: 0;',
    '+  content: "安全组";',
    '+',
    '+  :deep(.el-form-item__content) {',
    '+    line-height: 1;',
    '+  }',
    '+}',
    '+',
    ' .security-group-name-status {',
    '   display: flex;',
    '   align-items: center;',
    ' }',
    '@@ -639,7 +648,7 @@',
    ' .el-icon {',
    '   font-size: 16px;',
    ' }',
    ' ',
    ' .el-icon.is-loading {',
    '-  color: #409eff;',
    '+  color: #3b82f6;',
    ' }',
  ].join('\n'),
}

const commitFiles: CommitFile[] = [
  { path: 'src/App.tsx', origPath: '', status: 'M', kind: 'modified' },
  { path: 'src/styles.css', origPath: '', status: 'M', kind: 'modified' },
  { path: 'src/components/Graph.tsx', origPath: '', status: 'M', kind: 'modified' },
  { path: 'src/lib/theme.ts', origPath: '', status: 'A', kind: 'added' },
  { path: 'public/fonts/sora-400.woff2', origPath: '', status: 'A', kind: 'added' },
]

const pullResult: ActionResult = {
  ok: true,
  output: 'Updating c41d9a7..8e2f4b1\nFast-forward\n src/App.tsx | 12 +++++++++---\n 1 file changed, 9 insertions(+), 3 deletions(-)',
  code: 0,
}

export function installFixture(): void {
  const params = new URLSearchParams(window.location.search)
  const slowParam = params.get('slow')
  const slowMs = slowParam ? Number(slowParam) || 90 : 0
  const longMode = params.has('long')
  const longDiff = params.has('long') ? Array.from({ length: 40 }, () => diff.patch).join('\n') : diff.patch
  const fixtureBranches = params.has('manyBranches')
    ? [
        ...branches,
        ...Array.from({ length: 36 }, (_, index): GitBranch => {
          const suffix = String(index + 1).padStart(2, '0')
          return {
            name: `origin/topic-${suffix}`,
            full: `refs/remotes/origin/topic-${suffix}`,
            kind: 'remote',
            current: false,
            upstream: '',
            remote: 'origin',
          }
        }),
      ]
    : branches
  const delayed = <T,>(value: T): Promise<T> =>
    slowMs > 0 ? new Promise((resolve) => setTimeout(() => resolve(value), slowMs)) : Promise.resolve(value)
  installMockHandler((method: RpcMethod, params: RpcParams) => {
    const id = typeof params.id === 'string' ? params.id : 'yebian'
    const status = liveStatuses[id] || liveStatuses.yebian!
    switch (method) {
      case 'summary':
      case 'listRepos':
        return delayed(repos)
      case 'status':
        return delayed(structuredClone(status))
      case 'log':
        return delayed(commits)
      case 'branches':
        return fixtureBranches
      case 'diff':
      case 'commitDiff':
        return delayed({
          ...diff,
          patch: longDiff,
          oldText: longMode ? '' : diff.oldText,
          newText: longMode ? '' : diff.newText,
          fullText: longMode ? false : diff.fullText,
          path: typeof params.path === 'string' ? params.path : diff.path,
          staged: Boolean(params.staged),
        })
      case 'commitFiles':
        return delayed(commitFiles)
      case 'commit':
        status.files = []
        recalcStatus(status)
        return { ok: true, output: '[feat/gitpane-shell c41d9a7] style: 对齐主题', code: 0 }
      case 'fetch':
        return { ok: true, output: 'From github.com:yebian/yebian\n   c41d9a7..8e2f4b1  feat/gitpane-shell -> origin/feat/gitpane-shell', code: 0 }
      case 'pull':
        return typeof params.remote === 'string'
          ? { ...pullResult, output: `已从 ${params.remote}/${String(params.branch || '')} 拉取并合并` }
          : { ...pullResult, output: 'Already up to date.' }
      case 'gitAction': {
        const op = String(params.op || '')
        if (op === 'checkout') {
          // Mirror the host contract: one `git checkout <ref>`, then re-read
          // status. The fixture also flips the current flag so the branch chip
          // and picker can be asserted end to end.
          const name = String(params.name || '')
          const local = branches.find((branch) => branch.kind === 'local' && branch.name === name)
          const remote = branches.find(
            (branch) => branch.kind === 'remote' && (branch.name === name || branch.name.endsWith(`/${name}`)),
          )
          if (!local && !remote) {
            return { ok: false, output: `error: pathspec '${name}' did not match any file(s) known to git`, code: 1 }
          }
          const effective = local?.name || name
          for (const branch of branches) branch.current = branch.kind === 'local' && branch.name === effective
          status.branch = effective
          status.detached = false
          status.upstream = local?.upstream || `${remote?.remote || 'origin'}/${effective}`
          const repo = repos.find((item) => item.id === status.id)
          if (repo) {
            repo.branch = status.branch
            repo.detached = false
            repo.upstream = status.upstream
          }
          return { ok: true, output: `Switched to branch '${effective}'`, code: 0 }
        }
        if (op === 'stashList') {
          return {
            ok: true,
            output:
              'stash@{0}: On feat/gitpane-shell: wip: 差异面板保活\nstash@{1}: On feat/gitpane-shell: wip: 主题对齐',
            code: 0,
          }
        }
        if (op === 'tagList') return { ok: true, output: 'v0.1.0\nv0.1.2', code: 0 }
        if (op === 'worktreeList') {
          return {
            ok: true,
            output: `worktree ${repos[0]!.path}\nHEAD c41d9a7\nbranch refs/heads/feat/gitpane-shell\n\nworktree D:\\Develop\\gitpane-wt\nHEAD 8e2f4b1\nbranch refs/heads/feature/lanes`,
            code: 0,
          }
        }
        if (op === 'stashShow') return { ok: true, output: ' src/App.tsx | 42 ++++++++++++-------\n 1 file changed', code: 0 }
        return { ok: true, output: `已执行 ${op}`, code: 0 }
      }
      case 'gitOutput':
        return '$ git fetch\n$ git pull --rebase\nAlready up to date.\n$ git status --porcelain=v2'
      case 'addRepo': {
        const path = typeof params.path === 'string' ? params.path : 'D:\\Develop\\demo'
        return { ...repos[3]!, id: path, name: path.split('\\').pop() || 'demo', path }
      }
      case 'removeRepo':
        return true
      case 'pickRepoFolder':
        return null
      case 'stage':
        stageFiles(status, Array.isArray(params.paths) ? (params.paths as string[]) : null)
        return delayed(null)
      case 'unstage':
        unstageFiles(status, Array.isArray(params.paths) ? (params.paths as string[]) : null)
        return delayed(null)
      case 'stageAll':
        stageFiles(status, null)
        return delayed(null)
      case 'unstageAll':
        unstageFiles(status, null)
        return delayed(null)
      default:
        return null
    }
  })
}
