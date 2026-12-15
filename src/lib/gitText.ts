// User-facing Chinese prompts for GitPane. The host keeps returning Git's raw
// stdout/stderr; this module turns the notices shown in toasts, banners and
// error rows into concise Chinese while preserving command detail.

const CJK = /[\u3400-\u9fff]/

export interface GitSuccessContext {
  all?: boolean
}

function normalize(text: string): string {
  return (text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim()
}

function firstLine(text: string): string {
  return (
    text
      .split('\n')
      .map((line) => line.trim())
      .find(Boolean) || ''
  )
}

function localizeInline(text: string): string {
  return text
    .replace(/\(\s*detached\s*\)/gi, '游离 HEAD')
    .replace(/([\u3400-\u9fff])\s*detached\s+HEAD/gi, '$1游离 HEAD')
    .replace(/detached\s+HEAD/gi, '游离 HEAD')
}

function translatePrefix(prefix: string): string {
  return prefix
    .replace(/^fetch\s+/i, '获取')
    .replace(/^pull\s+/i, '拉取')
    .replace(/^push\s+/i, '推送')
    .replace(/^checkout\s+/i, '签出')
}

export function isDetachedBranch(branch: string): boolean {
  const value = (branch || '').trim()
  return !value || value === '(detached)' || /^detached(?:\s+HEAD)?$/i.test(value)
}

export function branchLabel(branch: string, fallback = '游离 HEAD'): string {
  const value = (branch || '').trim()
  return isDetachedBranch(value) ? fallback : value
}

const OPERATION_LABELS: Record<string, string> = {
  merge: '合并',
  rebase: '变基',
  'cherry-pick': '拣选提交',
  revert: '还原提交',
  bisect: '二分查找',
}

export function operationLabel(operation: string): string {
  const value = (operation || '').trim()
  return OPERATION_LABELS[value.toLowerCase()] || value
}

const ACTION_LABELS: Record<string, string> = {
  push: '推送',
  publish: '发布分支',
  sync: '同步',
  checkout: '签出',
  merge: '合并',
  rebase: '变基',
  rebaseAbort: '中止变基',
  undoCommit: '撤消提交',
  discardAll: '放弃更改',
  branchCreate: '创建分支',
  branchRename: '重命名分支',
  branchDelete: '删除分支',
  branchDeleteRemote: '删除远程分支',
  tagCreate: '创建标记',
  tagDelete: '删除标记',
  tagDeleteRemote: '删除远程标记',
  tagPush: '推送标记',
  remoteAdd: '添加远端',
  remoteRemove: '删除远端',
  stashPush: '储藏',
  stashApply: '应用储藏',
  stashPop: '弹出储藏',
  stashDrop: '删除储藏',
  stashDropAll: '清空储藏',
  stashShow: '查看储藏',
  worktreeCreate: '创建工作树',
  worktreeDelete: '删除工作树',
  commit: '提交',
  fetch: '获取',
  pull: '拉取',
  pullFrom: '拉取',
  clone: '克隆',
}

function actionName(op: string): string {
  return ACTION_LABELS[op] || '操作'
}

function paramText(params: Record<string, unknown>, key: string): string {
  const value = params[key]
  return typeof value === 'string' ? value.trim() : ''
}

function actionSuccessFallback(op: string, params: Record<string, unknown>): string {
  const name = paramText(params, 'name')
  const target = paramText(params, 'target')
  const remote = paramText(params, 'remote')
  switch (op) {
    case 'push':
      return remote && name ? `已推送 ${name} 到 ${remote}` : '已推送'
    case 'publish':
      return name ? `已发布分支 ${name}` : '已发布分支'
    case 'sync':
      return '已同步'
    case 'checkout':
      return name ? `已切换到 ${name}` : '已切换分支'
    case 'merge':
      return name ? `已合并 ${name}` : '已合并'
    case 'rebase':
      return name ? `已变基到 ${name}` : '已变基'
    case 'rebaseAbort':
      return '已中止变基'
    case 'undoCommit':
      return '已撤消上次提交，改动仍在工作区'
    case 'discardAll':
      return '已放弃所有改动'
    case 'branchCreate':
      return name ? `已创建分支 ${name}` : '已创建分支'
    case 'branchRename':
      return target ? `已重命名为 ${target}` : '已重命名分支'
    case 'branchDelete':
      return name ? `已删除分支 ${name}` : '已删除分支'
    case 'branchDeleteRemote':
      return name ? `已删除远程分支 ${name}` : '已删除远程分支'
    case 'tagCreate':
      return name ? `已创建标记 ${name}` : '已创建标记'
    case 'tagDelete':
      return name ? `已删除标记 ${name}` : '已删除标记'
    case 'tagDeleteRemote':
      return name ? `已删除远程标记 ${name}` : '已删除远程标记'
    case 'tagPush':
      return '已推送标记'
    case 'remoteAdd':
      return name ? `已添加远端 ${name}` : '已添加远端'
    case 'remoteRemove':
      return name ? `已删除远端 ${name}` : '已删除远端'
    case 'stashPush':
      return '已储藏当前改动'
    case 'stashApply':
      return '已应用储藏'
    case 'stashPop':
      return '已弹出储藏'
    case 'stashDrop':
      return '已删除储藏'
    case 'stashDropAll':
      return '已删除所有储藏'
    case 'stashShow':
      return '已读取储藏内容'
    case 'worktreeCreate':
      return name ? `已创建工作树 ${name}` : '已创建工作树'
    case 'worktreeDelete':
      return name ? `已删除工作树 ${name}` : '已删除工作树'
    default:
      return '操作完成'
  }
}

function summarizeCommit(raw: string): string | null {
  if (/nothing to commit/i.test(raw) || /working tree clean/i.test(raw)) {
    return '没有可提交的改动（工作区干净）'
  }
  const match = raw.match(/^\[([^\]]+)\]\s*(.*)$/m)
  if (!match) return null
  const bracket = match[1]!.trim()
  const subject = match[2]!.trim()
  const hashMatch = bracket.match(/^(.*?)\s*([0-9a-f]{4,40})$/i)
  const hash = hashMatch ? hashMatch[2]! : ''
  const label = hash ? `已提交 ${hash}` : '已提交'
  return subject ? `${label}：${subject}` : label
}

function summarizeFetch(raw: string, context: GitSuccessContext): string | null {
  if (/Everything up-to-date/i.test(raw)) return '已是最新，无需获取'
  if (context.all) return '已从所有远端获取更新'
  const destinations = [...raw.matchAll(/^From\s+(\S+)/gm)]
    .map((match) => match[1])
    .filter((value): value is string => Boolean(value))
  if (destinations.length === 1) return `已从 ${destinations[0]} 获取更新`
  if (destinations.length > 1) return `已从 ${destinations.length} 个远端获取更新`
  if (/^Fetching\s+/m.test(raw)) return '已获取远端更新'
  return null
}

function summarizePull(raw: string): string | null {
  if (/Already up[- ]to[- ]date/i.test(raw) || /^Current branch .+ is up to date/mi.test(raw)) {
    return '已是最新，无需拉取'
  }
  const rebased = raw.match(/Successfully rebased and updated refs\/heads\/([^\s.]+)/i)
  if (rebased) return `已变基并更新分支 ${rebased[1]}`
  const updating = raw.match(/^Updating\s+[0-9a-f]+\.\.([0-9a-f]+)/im)
  if (updating) {
    const short = updating[1]!.slice(0, 7)
    if (/Fast-forward/i.test(raw)) return `已快进更新到 ${short}`
    if (/Merge made by/i.test(raw)) return `已合并远端更新（${short}）`
    return `已拉取更新（${short}）`
  }
  if (/Merge made by the /i.test(raw)) return '已合并远端更新'
  if (/Fast-forward/i.test(raw)) return '已快进更新'
  if (/^First, rewinding head/im.test(raw)) return '已回退并更新到远端提交'
  return null
}

function summarizePushDestination(raw: string, prefix: string): string | null {
  const destination = raw.match(/^To\s+(\S+)/m)?.[1]
  if (destination) {
    if (prefix === '已推送到') {
      if (/\[new branch\]/i.test(raw)) return `已推送新分支到 ${destination}`
      if (/\[new tag\]/i.test(raw)) return `已推送标记到 ${destination}`
    }
    return `${prefix} ${destination}`
  }
  const track = raw.match(/branch '([^']+)' set up to track '([^']+)'/i)
  if (track) return `已推送 ${track[1]}，上游设为 ${track[2]}`
  return null
}

function summarizeAction(
  op: string,
  raw: string,
  params: Record<string, unknown>,
  fallback: string,
): string | null {
  const name = paramText(params, 'name')
  switch (op) {
    case 'checkout': {
      const switched = raw.match(/Switched to (a new )?branch '([^']+)'/i)
      if (switched) {
        return switched[1] ? `已创建并切换到 ${switched[2]}` : `已切换到 ${switched[2]}`
      }
      const already = raw.match(/Already on '([^']+)'/i)
      if (already) return `已在分支 ${already[1]} 上`
      return null
    }
    case 'merge': {
      if (/Already up[- ]to[- ]date/i.test(raw)) return '已是最新，无需合并'
      const suffix = name ? ` ${name}` : ''
      if (/^Merge made by /mi.test(raw)) return `已合并${suffix}（生成合并提交）`
      if (/^Updating [0-9a-f]+\.\.[0-9a-f]+/mi.test(raw) || /^Fast-forward$/mi.test(raw)) {
        return `已合并${suffix}（快进）`
      }
      return null
    }
    case 'rebase': {
      if (/Current branch .+ is up to date/i.test(raw)) return '已是最新，无需变基'
      const rebased = raw.match(/Successfully rebased and updated refs\/heads\/([^\s.]+)/i)
      if (rebased) return name ? `已变基到 ${name}` : `已变基并更新分支 ${rebased[1]}`
      if (/^Fast-forwarded /mi.test(raw)) return name ? `已变基到 ${name}` : '已变基完成'
      return null
    }
    case 'sync': {
      const pullClean = /Already up[- ]to[- ]date/i.test(raw)
      const pushClean = /Everything up-to-date/i.test(raw)
      if (pullClean && pushClean) return '已是最新，无需同步'
      if (/^To\s+/m.test(raw) || /Updating [0-9a-f]+\.\./i.test(raw) || /Successfully rebased/i.test(raw) || /Fast-forward/i.test(raw)) {
        return '已同步'
      }
      return null
    }
    case 'push': {
      if (/Everything up-to-date/i.test(raw)) return '已是最新，无需推送'
      return summarizePushDestination(raw, '已推送到')
    }
    case 'publish': {
      if (/Everything up-to-date/i.test(raw)) return '已是最新，无需推送'
      return summarizePushDestination(raw, '已发布分支到')
    }
    case 'branchDeleteRemote':
      return /\[deleted\]/i.test(raw) ? fallback : summarizePushDestination(raw, '已删除远程分支')
    case 'tagDeleteRemote':
      return /\[deleted\]/i.test(raw) ? fallback : summarizePushDestination(raw, '已删除远程标记')
    case 'tagPush': {
      if (/Everything up-to-date/i.test(raw)) return '已是最新，无需推送'
      const destination = raw.match(/^To\s+(\S+)/m)?.[1]
      return destination ? `已推送标记到 ${destination}` : '已推送标记'
    }
    case 'branchDelete': {
      const deleted = raw.match(/Deleted branch ([^\s(]+)/i)
      return deleted ? `已删除分支 ${deleted[1]}` : null
    }
    case 'tagDelete': {
      const deleted = raw.match(/Deleted tag '([^']+)'/i)
      return deleted ? `已删除标记 ${deleted[1]}` : null
    }
    case 'stashPush': {
      if (/No local changes to save/i.test(raw)) return '没有需要储藏的改动'
      if (/Saved working directory/i.test(raw)) return '已储藏当前改动'
      return null
    }
    case 'stashDrop': {
      const dropped = raw.match(/Dropped (?:refs\/)?stash@\{(\d+)\}/i)
      return dropped ? `已删除储藏 stash@{${dropped[1]}}` : null
    }
    case 'stashApply':
      return /^On branch /mi.test(raw) ? '已应用储藏' : null
    case 'stashPop':
      return /^On branch /mi.test(raw) || /Dropped (?:refs\/)?stash@\{\d+\}/i.test(raw) ? '已弹出储藏' : null
    case 'discardAll':
      return /^HEAD is now at |^Removing /mi.test(raw) ? '已放弃所有改动' : null
    default:
      return null
  }
}

export function gitSuccessText(
  op: string,
  output: string,
  fallback: string,
  context: GitSuccessContext = {},
): string {
  const raw = normalize(output)
  if (!raw) return fallback
  let parsed: string | null = null
  switch (op) {
    case 'commit':
      parsed = summarizeCommit(raw)
      break
    case 'fetch':
      parsed = summarizeFetch(raw, context)
      break
    case 'pull':
      parsed = summarizePull(raw)
      break
    case 'pullFrom':
      parsed = CJK.test(firstLine(raw)) ? null : summarizePull(raw)
      break
    default:
      break
  }
  if (parsed) return parsed
  const first = firstLine(raw)
  if (CJK.test(first)) return localizeInline(first)
  return fallback
}

export function gitActionSuccess(
  op: string,
  output: string,
  params: Record<string, unknown> = {},
): string {
  const raw = normalize(output)
  const fallback = actionSuccessFallback(op, params)
  if (!raw) return fallback
  const parsed = summarizeAction(op, raw, params, fallback)
  if (parsed) return parsed
  const first = firstLine(raw)
  if (CJK.test(first)) return localizeInline(first)
  return fallback
}

function conflictLabel(type: string): string {
  const key = type.trim().toLowerCase()
  if (key === 'content') return '内容冲突'
  if (key === 'modify/delete') return '修改/删除冲突'
  if (key === 'add/add') return '新增/新增冲突'
  if (key.startsWith('rename/')) return '重命名冲突'
  if (key === 'directory rename') return '目录重命名冲突'
  if (key === 'submodule') return '子模块冲突'
  return `冲突（${key}）`
}

function overwriteAction(match: RegExpMatchArray): string {
  const raw = (match[1] || '').toLowerCase()
  const labels: Record<string, string> = {
    merge: '合并',
    rebase: '变基',
    checkout: '签出',
    'cherry-pick': '拣选提交',
    revert: '还原提交',
    stash: '储藏',
    pull: '拉取',
  }
  return `本地改动会被${labels[raw] || raw || '后续操作'}覆盖，请先提交或储藏：`
}

function untrackedOverwrite(match: RegExpMatchArray): string {
  const raw = (match[1] || '').toLowerCase()
  const labels: Record<string, string> = {
    merge: '合并',
    rebase: '变基',
    checkout: '签出',
    'cherry-pick': '拣选提交',
    revert: '还原提交',
  }
  return `以下未跟踪文件会被${labels[raw] || raw || '后续操作'}覆盖，请先移动或删除：`
}

function rejectionText(reason: string): string {
  const key = reason.trim().toLowerCase()
  if (key === 'fetch first') return '推送被拒绝：远端有新提交，请先拉取后再推送。'
  if (key === 'non-fast-forward') return '推送被拒绝：需要先拉取并合并远端提交。'
  if (key === 'stale info') return '推送被拒绝：远端引用已更新，请重试。'
  if (key.includes('remote rejected')) return '推送被拒绝：远端未接受本次推送。'
  if (key.includes('remote failure')) return '推送失败：无法连接远端。'
  return `推送被拒绝：${reason}`
}

function networkReason(detail: string): string {
  const text = detail.trim()
  const dns = text.match(/Could not resolve host:\s*(.+)/i)
  if (dns) return `无法解析主机 ${dns[1]}`
  const connect = text.match(/Failed to connect to\s+(.+?)\s+port\s+(\d+)/i)
  if (connect) return `无法连接到 ${connect[1]}（端口 ${connect[2]}）`
  const http = text.match(/The requested URL returned error:\s*(\d+)/i)
  if (http) {
    const code = http[1]
    if (code === '401') return '远端返回 HTTP 401（认证失败）'
    if (code === '403') return '远端返回 HTTP 403（没有权限）'
    if (code === '404') return '远端返回 HTTP 404（地址不存在）'
    return `远端返回 HTTP ${code}`
  }
  if (/SSL certificate problem/i.test(text)) return 'SSL 证书校验失败'
  if (/Connection was reset|connection reset/i.test(text)) return '连接被重置'
  if (/Operation timed out|timed out/i.test(text)) return '连接超时'
  if (/Permission denied/i.test(text)) return '权限不足'
  if (/No such file or directory/i.test(text)) return '文件或目录不存在'
  return text
}

function remoteMessage(detail: string): string {
  const text = detail.trim()
  const denied = text.match(/Permission to (.+?) denied to (.+?)\.?$/i)
  if (denied) return `远端权限不足：${denied[2]} 无权访问 ${denied[1]}。`
  if (/Repository not found/i.test(text)) return '远端仓库不存在或没有访问权限。'
  if (/support for password authentication was removed/i.test(text)) {
    return '远端已不支持密码认证，请改用访问令牌。'
  }
  return `远端提示：${text}`
}

type LineRule = [RegExp, string | ((match: RegExpMatchArray) => string)]

const ERROR_RULES: LineRule[] = [
  [/^fatal: not a git repository \(or any of the parent directories\):.*$/i, '不是一个 Git 仓库'],
  [/^fatal: unable to read repository index$/i, '无法读取仓库索引'],
  [/^fatal: Unable to create '[^']*index\.lock': File exists\.?$/i, '仓库正被其他 Git 进程占用，请稍后重试'],
  [/^fatal: Unable to create '[^']+': Permission denied\.?$/i, '没有权限写入仓库文件'],

  [/^error: Your local changes to the following files would be overwritten by ([a-z-]+):$/i, overwriteAction],
  [/^error: The following untracked working tree files would be overwritten by ([a-z-]+):$/i, untrackedOverwrite],
  [/^Please commit your changes or stash them before you (?:merge|rebase|switch branches|checkout|pull)\.?$/i, '请先提交或储藏本地改动。'],
  [/^Please move or remove them before you (?:merge|rebase|switch branches|checkout|pull)\.?$/i, '请先移动或删除这些文件。'],
  [/^Aborting\.?$/i, '操作已中止。'],
  [/^error: cannot rebase: You have unstaged changes\.?$/i, '无法变基：工作区有未暂存的改动。'],
  [/^error: cannot rebase: Your index contains uncommitted changes\.?$/i, '无法变基：暂存区有尚未提交的改动。'],
  [/^error: Please commit or stash them\.?$/i, '请先提交或储藏这些改动。'],
  [/^error: cannot (?:checkout|switch) branch while rebasing\.?$/i, '变基过程中无法切换分支。'],
  [/^error: you need to resolve your current index first\.?$/i, '请先解决当前的冲突并完成合并。'],

  [/^CONFLICT \(([^)]+)\): (?:Merge conflict in|.*?conflict in) (.+)$/i, (match) => `${conflictLabel(match[1]!)}：${match[2]}`],
  [/^Auto-merging (.+)$/i, (match) => `正在自动合并 ${match[1]}`],
  [/^error: could not apply ([0-9a-f]+)\.{0,3}\s*(.*)$/i, (match) => `应用提交 ${match[1]!.slice(0, 7)} 时发生冲突${match[2] ? `：${match[2]}` : ''}。`],
  [/^error: could not revert ([0-9a-f]+)\.{0,3}\s*(.*)$/i, (match) => `还原提交 ${match[1]!.slice(0, 7)} 时发生冲突${match[2] ? `：${match[2]}` : ''}。`],
  [/^Automatic merge failed; fix conflicts and then commit the result\.?$/i, '合并发生冲突，请解决冲突后再提交。'],

  [/^fatal: Not possible to fast-forward, aborting\.?$/i, '无法快进更新，请先拉取并合并远端提交。'],
  [/^fatal: Need to specify how to reconcile divergent branches\.?$/i, '本地与远端提交已分叉，请先配置 pull.rebase 或 pull.ff，或使用“拉取自…”。'],
  [/^fatal: refusing to merge unrelated histories$/i, '两个分支没有共同历史，无法自动合并。'],
  [/^fatal: The current branch (.+?) has no upstream branch\.?$/i, (match) => `当前分支 ${match[1]} 没有设置上游分支。`],
  [/^fatal: no upstream configured for branch '?([^'\s]+)'?\.?$/i, (match) => `分支 ${match[1]} 没有设置上游分支。`],
  [/^fatal: No configured push destination\.?$/i, '当前分支没有配置推送目标。'],
  [/^fatal: No configured upstream .*$/i, '当前分支没有配置上游分支。'],
  [/^fatal: No such remote:?\s*'?([^']+)'?\.?$/i, (match) => `找不到远端“${match[1]!.trim()}”。`],
  [/^fatal: A branch named '([^']+)' already exists\.?$/i, (match) => `分支“${match[1]}”已存在。`],
  [/^(?:fatal|error): remote ([^ ]+) already exists\.?$/i, (match) => `远端“${match[1]}”已存在。`],
  [/^error: pathspec '([^']+)' did not match any file\(s\) known to git\.?$/i, (match) => `找不到“${match[1]}”（不是有效的分支、标签或路径）。`],
  [/^fatal: invalid reference: (.+)$/i, (match) => `无效的引用：${match[1]}。`],
  [/^fatal: (.+?) is not a commit and a branch '([^']+)' cannot be created from it\.?$/i, (match) => `${match[1]} 不是有效提交，无法基于它创建分支 ${match[2]}。`],
  [/^fatal: Not a valid object name:?\s*(.+)$/i, (match) => `找不到对象：${match[1]}。`],
  [/^fatal: bad revision '?([^']+)'?\.?$/i, (match) => `无效的版本：${match[1]}。`],
  [/^fatal: ambiguous argument '([^']+)': unknown revision or path not in the working tree\.?$/i, (match) => `找不到“${match[1]}”：不是有效的提交或路径。`],
  [/^fatal: unknown revision or path not in the working tree\.?$/i, '找不到指定的提交或路径。'],
  [/^fatal: bad object (.+)$/i, (match) => `找不到 Git 对象：${match[1]}。`],

  [/^fatal: You are in the middle of a merge.*$/i, '正在合并中，无法执行该操作。'],
  [/^fatal: You have not concluded your merge \(MERGE_HEAD exists\)\.?$/i, '合并尚未完成，请先解决冲突并提交。'],
  [/^fatal: It seems that there is already a rebase-merge directory.*$/i, '仓库里已有进行中的变基。'],
  [/^fatal: No rebase in progress\??\.?$/i, '当前没有进行中的变基。'],
  [/^fatal: cannot do a partial commit during a merge\.?$/i, '合并过程中不能只提交部分文件。'],
  [/^fatal: You are in the middle of a cherry-pick.*$/i, '正在拣选提交中，无法执行该操作。'],
  [/^fatal: A cherry-pick is already in progress.*$/i, '已有进行中的拣选提交。'],

  [/^fatal: repository '([^']+)' not found\.?$/i, (match) => `找不到远端仓库：${match[1]}。`],
  [/^fatal: '([^']+)' does not appear to be a git repository\.?$/i, (match) => `“${match[1]}”不是一个 Git 仓库。`],
  [/^fatal: Could not read from remote repository\.?$/i, '无法读取远端仓库，请检查地址和访问权限。'],
  [/^fatal: Authentication failed for '([^']+)'\.?$/i, (match) => `远端认证失败：${match[1]}，请检查账号凭据。`],
  [/^fatal: could not read (Username|Password) for '([^']+)': terminal prompts disabled\.?$/i, (match) => `访问 ${match[2]} 需要${match[1]!.toLowerCase() === 'username' ? '用户名' : '密码'}，请先在系统 Git 中配置凭据。`],
  [/^fatal: unable to access '([^']+)': (.+)$/i, (match) => `无法访问远端“${match[1]}”：${networkReason(match[2]!)}。`],
  [/^fatal: destination path '([^']+)' already exists and is not an empty directory\.?$/i, (match) => `目标目录“${match[1]}”已存在且不是空目录。`],
  [/^fatal: could not create work tree dir '([^']+)': (.+)$/i, (match) => `无法创建工作树目录“${match[1]}”：${match[2]}。`],
  [/^fatal: couldn't find remote ref (.+)$/i, (match) => `远端不存在引用 ${match[1]}。`],
  [/^fatal: Remote branch (.+?) not found in upstream (.+?)\.?$/i, (match) => `远端 ${match[2]} 中不存在分支 ${match[1]}。`],
  [/^fatal: Cannot delete branch '([^']+)' checked out at .*$/i, (match) => `无法删除正在使用的分支“${match[1]}”。`],
  [/^error: Cannot delete branch '([^']+)' checked out at .*$/i, (match) => `无法删除正在使用的分支“${match[1]}”。`],
  [/^error: the branch '([^']+)' is not fully merged\.?$/i, (match) => `分支“${match[1]}”尚未完全合并，无法删除。`],
  [/^fatal: tag '([^']+)' already exists\.?$/i, (match) => `标记“${match[1]}”已存在。`],
  [/^fatal: tag '([^']+)' not found\.?$/i, (match) => `找不到标记“${match[1]}”。`],
  [/^fatal: '([^']+)' is already checked out at '?([^']+)'?\.?$/i, (match) => `分支“${match[1]}”已在工作树“${match[2]}”中签出。`],
  [/^fatal: '([^']+)' is a missing but already registered worktree\.?$/i, (match) => `工作树“${match[1]}”已登记但目录不存在。`],
  [/^fatal: cannot force update the current branch\.?$/i, '不能强制更新当前分支。'],
  [/^error: insufficient permission for adding an object to repository database .*$/i, '没有权限写入 Git 对象库。'],
  [/^error: unable to create file (.+): Permission denied\.?$/i, (match) => `无法创建文件 ${match[1]}：权限不足。`],
  [/^error: unable to unlink old '([^']+)': Permission denied\.?$/i, (match) => `无法替换文件 ${match[1]}：权限不足。`],
  [/^fatal: could not open '([^']+)' for writing: Permission denied\.?$/i, (match) => `无法写入 ${match[1]}：权限不足。`],
  [/^fatal: Unable to create '([^']+)': File exists\.?$/i, (match) => `文件被占用：${match[1]}。`],

  [/^To\s+(\S+)$/i, (match) => `目标远端：${match[1]}`],
  [/^!\s+\[rejected\]\s+.*\(([^)]+)\)\s*$/i, (match) => rejectionText(match[1]!)],
  [/^!\s+\[remote rejected\]/i, '推送被拒绝：远端未接受本次推送。'],
  [/^error: failed to push some refs to '?([^']+)'?\.?$/i, (match) => `部分引用未更新（${match[1]}）。`],
  [/^remote:\s*(.+)$/i, (match) => remoteMessage(match[1]!)],
  [/^Cloning into '([^']+)'\.\.\.$/i, (match) => `正在克隆到 ${match[1]}…`],

  [/^On branch (.+)$/i, (match) => `当前分支：${match[1]}`],
  [/^Your branch is up to date with '([^']+)'\.?$/i, (match) => `当前分支已与 ${match[1]} 同步。`],
  [/^Changes not staged for commit:$/i, '未暂存的改动：'],
  [/^Untracked files:$/i, '未跟踪的文件：'],
  [/^modified:\s+(.+)$/i, (match) => `已修改：${match[1]}`],
  [/^new file:\s+(.+)$/i, (match) => `新增：${match[1]}`],
  [/^deleted:\s+(.+)$/i, (match) => `已删除：${match[1]}`],
  [/^nothing added to commit but untracked files present.*$/i, '没有暂存任何改动（仓库中有未跟踪文件）。'],
  [/^no changes added to commit.*$/i, '没有暂存任何改动，无法提交。'],
  [/^nothing to commit, working tree clean\.?$/i, '没有可提交的改动（工作区干净）。'],
  [/^nothing to commit.*$/i, '没有可提交的改动。'],
]

function localizeGitBlock(input: string): string {
  const out: string[] = []
  for (const rawLine of input.split('\n')) {
    const line = rawLine.trim()
    if (!line) continue
    if (line.startsWith('(use "git ') || line.startsWith('(use `git ')) continue
    let translated: string | null = null
    for (const [pattern, replacement] of ERROR_RULES) {
      const match = line.match(pattern)
      if (!match) continue
      translated = typeof replacement === 'string' ? replacement : replacement(match)
      break
    }
    if (translated == null) {
      if (/^hint:/i.test(line)) continue
      if (/^fatal:\s*/i.test(line)) translated = `错误：${line.replace(/^fatal:\s*/i, '')}`
      else if (/^error:\s*/i.test(line)) translated = `错误：${line.replace(/^error:\s*/i, '')}`
      else if (/^warning:\s*/i.test(line)) translated = `警告：${line.replace(/^warning:\s*/i, '')}`
      else translated = line
    }
    const value = localizeInline(translated)
    if (out.length && out[out.length - 1] === value) continue
    out.push(value)
  }
  return out.join('\n')
}

export function localizeGitText(input: string): string {
  const text = normalize(input || '')
  if (!text) return input || ''
  const split = text.indexOf('：')
  if (split > 0 && split <= 24) {
    const prefix = text.slice(0, split)
    if (CJK.test(prefix)) {
      const head = localizeInline(translatePrefix(prefix))
      const body = text.slice(split + 1).trim()
      if (!body) return `${head}：`
      const localized = localizeGitBlock(body)
      if (!localized || localized === head || head.endsWith(localized)) return `${head}。`
      return `${head}：${localized}`
    }
  }
  return localizeInline(localizeGitBlock(text))
}

export function gitFailureText(label: string, output: string, fallback?: string): string {
  const detail = localizeGitText(output || '').trim()
  if (!detail) return fallback || `${label}失败`
  if (/^[^：\n]{1,24}失败：/.test(detail)) return detail
  return `${label}失败：${detail}`
}

export function gitActionFailure(
  op: string,
  output: string,
  params: Record<string, unknown> = {},
): string {
  const name = paramText(params, 'name')
  const fallback = `${actionName(op)}失败`
  return gitFailureText(actionName(op), output, name ? `${fallback}（${name}）` : fallback)
}
