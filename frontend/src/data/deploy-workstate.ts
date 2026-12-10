import type { DeployWorkDraft, DeployWorkState } from './layer-gap-types'

/**
 * 部署验证办理过程中的草稿态：
 * - 部署列表筛选栏里已填的“部署环境 / 检查结果（通过标记）”等；
 * - 缺项办理页里填写的环境与检查结论。
 *
 * 从部署列表进入缺项、再返回部署列表（路由切换会重建页面组件）时，
 * 这些内容从 localStorage 恢复，经办人可以接着处理，不必重填。
 */
const WORKSTATE_KEY = 'build-trace-desk:deploy-workstate'
const DOCKER_DRAFT_KEY = 'build-trace-desk:docker-create-draft'

const EMPTY_STATE: DeployWorkState = { listFilters: {}, drafts: {} }

let cache: DeployWorkState | null = null

function readState(): DeployWorkState {
  if (cache) return cache
  if (typeof window === 'undefined' || !window.localStorage) {
    cache = { ...EMPTY_STATE, listFilters: {}, drafts: {} }
    return cache
  }
  const raw = window.localStorage.getItem(WORKSTATE_KEY)
  if (!raw) {
    cache = { listFilters: {}, drafts: {} }
    return cache
  }
  try {
    const parsed = JSON.parse(raw) as Partial<DeployWorkState>
    cache = {
      listFilters: { ...(parsed.listFilters ?? {}) },
      drafts: { ...(parsed.drafts ?? {}) },
    }
  } catch {
    cache = { listFilters: {}, drafts: {} }
  }
  return cache
}

function writeState(state: DeployWorkState): void {
  cache = state
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(WORKSTATE_KEY, JSON.stringify(state))
    } catch {
      // 存储不可用时保留内存态
    }
  }
}

export function loadDeployListFilters(): Record<string, string> {
  return { ...readState().listFilters }
}

export function saveDeployListFilters(filters: Record<string, string>): void {
  const state = readState()
  writeState({ ...state, listFilters: { ...filters } })
}

export function loadDeployDraft(deployId: number | string): DeployWorkDraft {
  const saved = readState().drafts[String(deployId)]
  return {
    env: saved?.env ?? '',
    result: saved?.result ?? '',
    script: saved?.script ?? '',
    note: saved?.note ?? '',
    operator: saved?.operator ?? '复核人员',
    updatedAt: saved?.updatedAt ?? '',
  }
}

export function saveDeployDraft(deployId: number | string, draft: Partial<DeployWorkDraft>): DeployWorkDraft {
  const state = readState()
  const previous = state.drafts[String(deployId)] ?? {
    env: '',
    result: '',
    script: '',
    note: '',
    operator: '复核人员',
    updatedAt: '',
  }
  const next: DeployWorkDraft = { ...previous, ...draft, updatedAt: new Date().toISOString() }
  writeState({ ...state, drafts: { ...state.drafts, [String(deployId)]: next } })
  return next
}

/** 缺项面板“补录本版材料”时，把摘要 / 版本预填到镜像层登记弹窗。 */
export function saveDockerCreateDraft(values: Record<string, string>): void {
  if (typeof window === 'undefined' || !window.localStorage) return
  try {
    window.localStorage.setItem(DOCKER_DRAFT_KEY, JSON.stringify(values))
  } catch {
    // ignore
  }
}

export function takeDockerCreateDraft(): Record<string, string> | null {
  if (typeof window === 'undefined' || !window.localStorage) return null
  const raw = window.localStorage.getItem(DOCKER_DRAFT_KEY)
  if (!raw) return null
  try {
    window.localStorage.removeItem(DOCKER_DRAFT_KEY)
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : null
  } catch {
    window.localStorage.removeItem(DOCKER_DRAFT_KEY)
    return null
  }
}
