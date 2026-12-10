import type { LayerGap } from './layer-gap-types'

/**
 * 镜像层缺项登记库。
 *
 * 缺项是「部署验证 → 查看缺项」办理路径上的独立可追查对象：
 * 它绑定某一次部署验证与“所选发布版本 + 层摘要”，并长期保留判断记录，
 * 不会因为其他发布版本出现了相同摘要就被自动判定为已通过。
 *
 * 持久化键与业务条目库分开，刷新 / 重开浏览器后仍然存在。
 */
const GAP_STORAGE_KEY = 'build-trace-desk:layer-gaps'

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

// 初始示例：DEPL-0005（v3.3.0 生产发布）登记了两个层缺项。
// GAP-0001 的摘要在镜像层库中完全没有记录（本版确实还没有记录）；
// GAP-0002 的摘要虽与 DOCK-0005 相同，但那条材料属于 3.2.0（异版同摘要，不能用于本次核验）。
export const SEED_LAYER_GAPS: LayerGap[] = [
  {
    id: 'GAP-0001',
    deployId: 5,
    deployCode: 'DEPL-0005',
    releaseVersion: '3.3.0',
    digest: 'sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    layerName: '应用代码层',
    instruction: 'COPY dist /app',
    status: 'open',
    registeredBy: '李明（经办人）',
    registeredAt: '2025-12-10T09:12:00+08:00',
    note: 'v3.3.0 生产发布需要应用代码层证据，登记时镜像层库中查无此摘要。',
    firstJudgment: null,
    judgments: [],
    events: [
      {
        id: 'EVT-GAP-0001-1',
        type: 'registered',
        message: '经办人登记缺项：所选发布版本 3.3.0 缺少应用代码层（COPY dist /app）证据。',
        operator: '李明（经办人）',
        at: '2025-12-10T09:12:00+08:00',
      },
    ],
    resolvedAt: null,
    resolvedBy: '',
    resolutionNote: '',
    linkedDockerId: null,
  },
  {
    id: 'GAP-0002',
    deployId: 5,
    deployCode: 'DEPL-0005',
    releaseVersion: '3.3.0',
    digest: 'sha256:2222222222222222222222222222222222222222222222222222222222222222',
    layerName: '依赖安装层',
    instruction: 'RUN npm ci --production',
    status: 'open',
    registeredBy: '李明（经办人）',
    registeredAt: '2025-12-10T09:18:00+08:00',
    note: '依赖层摘要与 3.2.0 补发材料相同，需确认 3.3.0 是否重新构建，不能直接沿用。',
    firstJudgment: null,
    judgments: [],
    events: [
      {
        id: 'EVT-GAP-0002-1',
        type: 'registered',
        message: '经办人登记缺项：所选发布版本 3.3.0 缺少依赖安装层（RUN npm ci --production）证据。',
        operator: '李明（经办人）',
        at: '2025-12-10T09:18:00+08:00',
      },
    ],
    resolvedAt: null,
    resolvedBy: '',
    resolutionNote: '',
    linkedDockerId: null,
  },
  {
    id: 'GAP-0003',
    deployId: 1,
    deployCode: 'DEPL-0001',
    releaseVersion: '3.2.0',
    digest: 'sha256:a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2',
    layerName: '基础镜像层',
    instruction: 'FROM node:22-alpine',
    status: 'ready',
    registeredBy: '王芳（经办人）',
    registeredAt: '2025-12-01T10:05:00+08:00',
    note: '3.2.0 基础层材料 DOCK-0001 已登记且版本一致，等待复核确认补齐。',
    firstJudgment: null,
    judgments: [],
    events: [
      {
        id: 'EVT-GAP-0003-1',
        type: 'registered',
        message: '经办人登记缺项：发布版本 3.2.0 基础镜像层证据。',
        operator: '王芳（经办人）',
        at: '2025-12-01T10:05:00+08:00',
      },
      {
        id: 'EVT-GAP-0003-2',
        type: 'material_seen',
        message: '核对到发布版本 3.2.0 的同摘要镜像层记录 DOCK-0001，缺项可继续核验。',
        operator: '系统核对',
        at: '2025-12-01T10:06:00+08:00',
      },
    ],
    resolvedAt: null,
    resolvedBy: '',
    resolutionNote: '',
    linkedDockerId: 1,
  },
]

let gapCache: LayerGap[] | null = null

function persist(gaps: LayerGap[]): void {
  gapCache = gaps
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(GAP_STORAGE_KEY, JSON.stringify(gaps))
    } catch {
      // 存储不可用时仅保留内存态，不阻断办理
    }
  }
}

export function listLayerGaps(): LayerGap[] {
  if (gapCache !== null) return gapCache
  const fallback = clone(SEED_LAYER_GAPS)
  if (typeof window === 'undefined' || !window.localStorage) {
    gapCache = fallback
    return gapCache
  }
  const raw = window.localStorage.getItem(GAP_STORAGE_KEY)
  if (!raw) {
    persist(fallback)
    return fallback
  }
  try {
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      gapCache = parsed as LayerGap[]
      return gapCache
    }
  } catch {
    // 落到示例数据
  }
  persist(fallback)
  return fallback
}

export function saveLayerGaps(gaps: LayerGap[]): void {
  persist(gaps)
}

export function resetLayerGaps(): LayerGap[] {
  const rows = clone(SEED_LAYER_GAPS)
  persist(rows)
  return clone(rows)
}

export function layerGapStorageKey(): string {
  return GAP_STORAGE_KEY
}
