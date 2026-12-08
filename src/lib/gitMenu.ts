// Mirrors VS Code's built-in Git extension menu contract:
//   extensions/git/package.json -> contributes.menus["scm/title"]
// Group order, item order and separators come from the `1_header@n`,
// `2_main@n` and `3_footer` groups in that file. Labels come from the
// official zh-hans language pack:
//   vscode-loc/.../translations/extensions/vscode.git.i18n.json
// Command ids keep the upstream `git.*` names so the mapping stays auditable.

export type GitCommandId =
  | 'git.pull'
  | 'git.push'
  | 'git.clone'
  | 'git.checkout'
  | 'git.fetch'
  | 'git.commit'
  | 'git.commitStaged'
  | 'git.commitAll'
  | 'git.undoCommit'
  | 'git.rebaseAbort'
  | 'git.commitAmend'
  | 'git.commitStagedAmend'
  | 'git.commitAllAmend'
  | 'git.commitSigned'
  | 'git.commitStagedSigned'
  | 'git.commitAllSigned'
  | 'git.stageAll'
  | 'git.unstageAll'
  | 'git.cleanAll'
  | 'git.sync'
  | 'git.syncRebase'
  | 'git.pullRebase'
  | 'git.pullFrom'
  | 'git.pushForce'
  | 'git.pushTo'
  | 'git.pushToForce'
  | 'git.fetchPrune'
  | 'git.fetchAll'
  | 'git.merge'
  | 'git.rebase'
  | 'git.branch'
  | 'git.branchFrom'
  | 'git.renameBranch'
  | 'git.deleteBranch'
  | 'git.deleteRemoteBranch'
  | 'git.publish'
  | 'git.addRemote'
  | 'git.removeRemote'
  | 'git.stash'
  | 'git.stashIncludeUntracked'
  | 'git.stashStaged'
  | 'git.stashApplyLatest'
  | 'git.stashApply'
  | 'git.stashPopLatest'
  | 'git.stashPop'
  | 'git.stashDrop'
  | 'git.stashDropAll'
  | 'git.stashView'
  | 'git.createTag'
  | 'git.deleteTag'
  | 'git.deleteRemoteTag'
  | 'git.pushTags'
  | 'git.openWorktree'
  | 'git.openWorktreeInNewWindow'
  | 'git.createWorktree'
  | 'git.deleteWorktree'
  | 'git.showOutput'

export type MenuNode =
  | { kind: 'action'; id: GitCommandId; label: string }
  | { kind: 'submenu'; id: string; label: string; items: MenuNode[] }
  | { kind: 'separator'; id: string }

function action(id: GitCommandId, label: string): MenuNode {
  return { kind: 'action', id, label }
}

function submenu(id: string, label: string, items: MenuNode[]): MenuNode {
  return { kind: 'submenu', id, label, items }
}

function separator(id: string): MenuNode {
  return { kind: 'separator', id }
}

export const SCM_TITLE_MENU: MenuNode[] = [
  action('git.pull', '拉取'),
  action('git.push', '推送'),
  action('git.clone', '克隆'),
  action('git.checkout', '签出到...'),
  action('git.fetch', '抓取'),
  separator('sep.header'),
  submenu('git.commit', '提交', [
    action('git.commit', '提交'),
    action('git.commitStaged', '提交已暂存文件'),
    action('git.commitAll', '全部提交'),
    action('git.undoCommit', '撤消上次提交'),
    action('git.rebaseAbort', '中止变基'),
    separator('sep.commit.amend'),
    action('git.commitAmend', '提交(修改)'),
    action('git.commitStagedAmend', '提交已暂存文件(修改)'),
    action('git.commitAllAmend', '全部提交(修改)'),
    separator('sep.commit.signoff'),
    action('git.commitSigned', '提交(已签收)'),
    action('git.commitStagedSigned', '提交已暂存文件(已署名)'),
    action('git.commitAllSigned', '全部提交(已署名)'),
  ]),
  submenu('git.changes', '更改', [
    action('git.stageAll', '暂存所有更改'),
    action('git.unstageAll', '取消暂存所有更改'),
    action('git.cleanAll', '放弃所有更改'),
  ]),
  submenu('git.pullpush', '拉取，推送', [
    action('git.sync', '同步'),
    action('git.syncRebase', '同步(变基)'),
    separator('sep.pullpush.pull'),
    action('git.pull', '拉取'),
    action('git.pullRebase', '拉取(变基)'),
    action('git.pullFrom', '拉取自...'),
    separator('sep.pullpush.push'),
    action('git.push', '推送'),
    action('git.pushForce', '推送(强制)'),
    action('git.pushTo', '推送到...'),
    action('git.pushToForce', '推送到...(强制)'),
    separator('sep.pullpush.fetch'),
    action('git.fetch', '抓取'),
    action('git.fetchPrune', '抓取(删除)'),
    action('git.fetchAll', '从所有远程存储库中抓取'),
  ]),
  submenu('git.branch', '分支', [
    action('git.merge', '合并...'),
    action('git.rebase', '变基分支…'),
    separator('sep.branch.create'),
    action('git.branch', '创建分支...'),
    action('git.branchFrom', '从现有来源创建新的分支...'),
    separator('sep.branch.modify'),
    action('git.renameBranch', '重命名分支...'),
    action('git.deleteBranch', '删除分支...'),
    action('git.deleteRemoteBranch', '删除远程分支...'),
    separator('sep.branch.publish'),
    action('git.publish', '发布分支...'),
  ]),
  submenu('git.remotes', '远程', [
    action('git.addRemote', '添加远程存储库…'),
    action('git.removeRemote', '删除远程存储库'),
  ]),
  submenu('git.stash', '存储', [
    action('git.stash', '储藏'),
    action('git.stashIncludeUntracked', '储藏(包含未跟踪)'),
    action('git.stashStaged', '储藏暂存'),
    separator('sep.stash.apply'),
    action('git.stashApplyLatest', '应用最新储藏'),
    action('git.stashApply', '应用储藏...'),
    separator('sep.stash.pop'),
    action('git.stashPopLatest', '弹出最新储藏'),
    action('git.stashPop', '弹出储藏...'),
    separator('sep.stash.drop'),
    action('git.stashDrop', '删除储藏...'),
    action('git.stashDropAll', '删除所有储藏...'),
    separator('sep.stash.view'),
    action('git.stashView', '查看储藏条目...'),
  ]),
  submenu('git.tags', '标记', [
    action('git.createTag', '创建标记...'),
    action('git.deleteTag', '删除标签...'),
    action('git.deleteRemoteTag', '删除远程标记...'),
    separator('sep.tags.push'),
    action('git.pushTags', '推送标记'),
  ]),
  submenu('git.worktrees', '工作树', [
    action('git.openWorktree', '在当前窗口中打开工作树'),
    action('git.openWorktreeInNewWindow', '在新窗口中打开工作树'),
    separator('sep.worktrees.modify'),
    action('git.createWorktree', '创建工作树...'),
    action('git.deleteWorktree', '删除工作树'),
  ]),
  separator('sep.footer'),
  action('git.showOutput', '显示 GIT 输出'),
]

export function menuItemCount(nodes: MenuNode[]): number {
  return nodes.reduce((total, node) => {
    if (node.kind === 'action') return total + 1
    if (node.kind === 'submenu') return total + 1 + menuItemCount(node.items)
    return total
  }, 0)
}
