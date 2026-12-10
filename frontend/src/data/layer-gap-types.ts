/** 镜像层缺项办理相关的领域类型。 */

/** 展开缺项时对镜像层库做摘要 + 发布版本双重核对后的结论。 */
export type GapClassificationKind =
  | 'no_record' // 本发布版本（乃至全库）都没有该摘要的层记录：本版确实还没有记录
  | 'cross_release' // 只有其他发布版本的同摘要层记录：保存过的信息不能用于本次核验
  | 'same_release' // 存在与所选发布版本一致的同摘要层记录：本版材料已到，可继续核验

/** 缺项办理状态：缺项待核对 → 本版材料已到待核验 → 已核验补齐。 */
export type GapStatus = 'open' | 'ready' | 'resolved'

/** 一次判断（首次判断不可改写，后续判断追加保留）。 */
export type JudgmentKind =
  | 'no_record' // 判定：本版确实还没有记录
  | 'cross_release' // 判定：异版同摘要，保存的层信息不能用于本次核验
  | 'same_release' // 判定：已找到本版对应材料
  | 'final_pass' // 终态：核验通过并补齐
  | 'final_hold' // 终态：维持缺项 / 不予通过

export interface GapJudgment {
  id: string
  seq: number
  kind: JudgmentKind
  /** 标准化结论短语，直接展示给核验者。 */
  label: string
  /** 判断原因原文；第一次判断的原因会随缺项永久保留。 */
  reason: string
  operator: string
  at: string
}

export type GapEventType =
  | 'registered'
  | 'judgment'
  | 'material_seen'
  | 'continue'
  | 'resolved'
  | 'held'

export interface GapEvent {
  id: string
  type: GapEventType
  message: string
  operator?: string
  at: string
}

export interface LayerGap {
  id: string
  /** 所属部署验证记录 id（deploy 模块 EntryRow.id）。 */
  deployId: number
  /** 部署验证稿件标识，如 DEPL-0005，便于追查。 */
  deployCode: string
  /** 本次核验所选发布版本，如 3.3.0 / v3.3.0。 */
  releaseVersion: string
  /** 目标层摘要，规范化为 sha256:<64hex>。 */
  digest: string
  /** 层的人类可读名称，如 应用代码层。 */
  layerName: string
  /** 创建指令，如 COPY dist /app。 */
  instruction: string
  status: GapStatus
  registeredBy: string
  registeredAt: string
  note: string
  /** 第一次判断；一旦写入不再覆盖。 */
  firstJudgment: GapJudgment | null
  /** 全部判断记录（含第一次），按时间追加。 */
  judgments: GapJudgment[]
  events: GapEvent[]
  resolvedAt: string | null
  resolvedBy: string
  resolutionNote: string
  /** 核验通过时关联的 docker 记录 id。 */
  linkedDockerId: number | null
}

/** 部署列表 / 缺项页中暂存的办理草稿（环境与检查结果），跨路由保留。 */
export interface DeployWorkDraft {
  env: string
  result: string
  script: string
  note: string
  operator: string
  updatedAt: string
}

export interface DeployWorkState {
  /** 部署列表筛选栏已填内容（部署环境 / 验证脚本 / 通过标记 / 发布版本）。 */
  listFilters: Record<string, string>
  /** 每个部署验证在缺项办理页填写的环境与检查结果草稿。 */
  drafts: Record<string, DeployWorkDraft>
}
