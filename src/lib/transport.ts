import type { RpcMethod, RpcParams } from '../types'
import { createPaneClient, PaneError } from './wensu-pane'

let mockHandler: ((method: RpcMethod, params: RpcParams) => unknown) | null = null
const WRITE_METHODS = new Set<RpcMethod>([
  'stage',
  'unstage',
  'stageAll',
  'unstageAll',
  'commit',
  'fetch',
  'pull',
  'gitAction',
])

export const paneClient = createPaneClient({ timeoutMs: 180_000, readyTimeoutMs: 600 })

function embedded(): boolean {
  try {
    return window.parent !== window
  } catch {
    return false
  }
}

export function isEmbedded(): boolean {
  return embedded()
}

export function installMockHandler(handler: (method: RpcMethod, params: RpcParams) => unknown): void {
  mockHandler = handler
}

export function rpc<T>(method: RpcMethod, params: RpcParams = {}): Promise<T> {
  if (import.meta.env.DEV && mockHandler) {
    return Promise.resolve(mockHandler(method, params) as T)
  }
  if (!embedded()) {
    return Promise.reject(new Error('GitPane 需要从文溯插件面板打开；当前是独立预览。'))
  }
  const capability = WRITE_METHODS.has(method) ? 'git.write' : 'git.read'
  return paneClient.call<T>(capability, method, params, 180_000).catch((cause: unknown) => {
    if (cause instanceof PaneError && cause.message.includes('没有响应')) {
      throw new Error('GitPane 请求超时，请检查仓库是否被其他 Git 进程占用。')
    }
    throw cause
  })
}

export function onPaneActive(handler: (active: boolean) => void): () => void {
  return paneClient.onActive(handler)
}

export function closePanel(): void {
  paneClient.close()
}
