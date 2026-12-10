import { listRows } from '@/data/local-store'
import {
  listLayerGaps,
  saveLayerGaps,
} from '@/data/layer-gaps'
import type {
  GapEvent,
  GapJudgment,
  JudgmentKind,
  LayerGap,
} from '@/data/layer-gap-types'
import {
  classifyGap,
  isValidDigest,
  nextGapId,
  nextSequenceId,
} from '@/domain/layer-gap'
import type { ActionResult } from '@/data/types'

function nowIso(): string {
  return new Date().toISOString()
}

function event(idPrefix: string, type: GapEvent['type'], message: string, operator?: string): GapEvent {
  return { id: `${idPrefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, type, message, operator, at: nowIso() }
}

export function listGaps(): LayerGap[] {
  return listLayerGaps()
}

export function listGapsForDeploy(deployId: number | string): LayerGap[] {
  const id = Number(deployId)
  return listLayerGaps()
    .filter((gap) => gap.deployId === id)
    .sort((a, b) => a.registeredAt.localeCompare(b.registeredAt) || a.id.localeCompare(b.id))
}

export function getGap(gapId: string): LayerGap | undefined {
  return listLayerGaps().find((gap) => gap.id === gapId)
}

export interface RegisterGapInput {
  deployId: number
  releaseVersion: string
  digest: string
  layerName?: string
  instruction?: string
  note?: string
  operator?: string
}

export interface RegisterGapResult extends ActionResult {
  gap?: LayerGap
}

/** 从部署验证登记一个新的层缺项。 */
export function registerGap(input: RegisterGapInput): RegisterGapResult {
  const releaseVersion = input.releaseVersion.trim()
  const digest = input.digest.trim().toLowerCase()
  if (!input.deployId) return { ok: false, message: '缺少所属部署验证' }
  if (!releaseVersion) return { ok: false, message: '请填写所选发布版本' }
  if (!isValidDigest(digest)) return { ok: false, message: '层摘要需为 sha256: 加 64 位十六进制（也可只填 64 位摘要）' }

  const deploy = listRows('deploy').find((row) => Number(row.id) === Number(input.deployId))
  if (!deploy) return { ok: false, message: `没有找到编号为 ${input.deployId} 的部署验证` }

  const gaps = listLayerGaps()
  const canonical = digest.startsWith('sha256:') ? digest : `sha256:${digest}`
  const duplicate = gaps.find(
    (gap) =>
      gap.deployId === Number(input.deployId) &&
      gap.releaseVersion.trim().toLowerCase() === releaseVersion.toLowerCase().replace(/^v+/, '') &&
      gap.digest.toLowerCase() === canonical &&
      gap.status !== 'resolved',
  )
  if (duplicate) {
    return { ok: false, message: `该发布版本与层摘要的缺项已登记（${duplicate.id}），请直接展开办理`, gap: duplicate }
  }

  const operator = input.operator?.trim() || '经办人'
  const gap: LayerGap = {
    id: nextGapId(gaps),
    deployId: Number(input.deployId),
    deployCode: String(deploy['稿件标识'] ?? `DEPL-${String(input.deployId).padStart(4, '0')}`),
    releaseVersion,
    digest: canonical,
    layerName: input.layerName?.trim() ?? '',
    instruction: input.instruction?.trim() ?? '',
    status: 'open',
    registeredBy: operator,
    registeredAt: nowIso(),
    note: input.note?.trim() ?? '',
    firstJudgment: null,
    judgments: [],
    events: [],
    resolvedAt: null,
    resolvedBy: '',
    resolutionNote: '',
    linkedDockerId: null,
  }
  gap.events = [event(`EVT-${gap.id}`, 'registered', `经办人登记缺项：发布版本 ${releaseVersion} 的层 ${gap.layerName || canonical.slice(0, 18)} 证据待核对。`, operator)]

  saveLayerGaps([...gaps, gap])
  return { ok: true, message: `缺项 ${gap.id} 已登记，可在展开后加载核对资源`, gap }
}

export interface JudgmentInput {
  kind: JudgmentKind
  reason: string
  operator?: string
}

const JUDGMENT_LABELS: Record<JudgmentKind, string> = {
  no_record: '本版确实还没有记录',
  cross_release: '保存过的镜像层信息不能用于本次核验（异版同摘要）',
  same_release: '已找到本发布版本对应材料',
  final_pass: '核验通过，缺项补齐',
  final_hold: '维持缺项，暂不通过',
}

/**
 * 记录一次判断。第一次判断写入 firstJudgment 后永不覆盖；
 * 之后的判断以追加方式保留完整追查链。
 */
export function recordJudgment(gapId: string, input: JudgmentInput): ActionResult {
  const reason = input.reason.trim()
  if (!reason) return { ok: false, message: '请填写判断原因，第一次判断的原因需要留痕' }
  if (!['no_record', 'cross_release', 'same_release', 'final_pass', 'final_hold'].includes(input.kind)) {
    return { ok: false, message: '判断结论无效' }
  }
  const gaps = listLayerGaps()
  const index = gaps.findIndex((gap) => gap.id === gapId)
  if (index < 0) return { ok: false, message: `没有找到缺项 ${gapId}` }

  const gap = gaps[index]
  if (gap.status === 'resolved' && input.kind !== 'final_pass') {
    return { ok: false, message: '该缺项已核验补齐，判断记录已归档' }
  }
  const operator = input.operator?.trim() || '复核人员'
  const judgment: GapJudgment = {
    id: nextSequenceId(`JDG-${gap.id}`, gap.judgments),
    seq: gap.judgments.length + 1,
    kind: input.kind,
    label: JUDGMENT_LABELS[input.kind],
    reason,
    operator,
    at: nowIso(),
  }
  const updated: LayerGap = {
    ...gap,
    judgments: [...gap.judgments, judgment],
    firstJudgment: gap.firstJudgment ?? judgment,
    events: [
      ...gap.events,
      event(`EVT-${gap.id}`, 'judgment', `第 ${judgment.seq} 次判断（${judgment.label}）：${reason}`, operator),
    ],
  }
  const next = [...gaps]
  next[index] = updated
  saveLayerGaps(next)
  const preserved = gap.firstJudgment ? '本次判断已追加，第一次判断原因保持不变' : '第一次判断原因已永久保留'
  return { ok: true, message: `判断已记录（第 ${judgment.seq} 次），${preserved}` }
}

/**
 * 依据当前镜像层库刷新缺项状态徽标（不改写判断历史）。
 * 只有“本发布版本 + 同摘要”的记录出现时才把 open 推进到 ready；
 * 异版同摘要保持 open。
 */
export function syncGapStatus(gapId: string): LayerGap | undefined {
  const gaps = listLayerGaps()
  const index = gaps.findIndex((gap) => gap.id === gapId)
  if (index < 0) return undefined
  const gap = gaps[index]
  if (gap.status === 'resolved') return gap
  const classification = classifyGap(gap, listRows('docker'))
  if (classification.kind === 'same_release' && gap.status === 'open') {
    const match = classification.sameReleaseMatches[0]
    const updated: LayerGap = {
      ...gap,
      status: 'ready',
      linkedDockerId: Number(match.row.id),
      events: [
        ...gap.events,
        event(
          `EVT-${gap.id}`,
          'material_seen',
          `核对到发布版本 ${gap.releaseVersion} 的同摘要镜像层记录 DOCK#${match.row.id}，缺项可继续核验；此前判断原因仍保留。`,
          '系统核对',
        ),
      ],
    }
    const next = [...gaps]
    next[index] = updated
    saveLayerGaps(next)
    return updated
  }
  return gap
}

export interface ResolveGapInput {
  note?: string
  operator?: string
}

/**
 * 核验者继续所选缺项并确认补齐。
 * 硬性规则：必须存在“同一发布版本 + 同一摘要”的镜像层记录；
 * 仅因其他发布版本出现相同摘要（cross_release）一律拒绝办结，
 * 缺项继续保持可追查。
 */
export function resolveGap(gapId: string, input: ResolveGapInput = {}): ActionResult {
  const gaps = listLayerGaps()
  const index = gaps.findIndex((gap) => gap.id === gapId)
  if (index < 0) return { ok: false, message: `没有找到缺项 ${gapId}` }
  const gap = gaps[index]
  if (gap.status === 'resolved') return { ok: false, message: '该缺项已经核验补齐' }

  const classification = classifyGap(gap, listRows('docker'))
  if (!classification.usable) {
    if (classification.kind === 'cross_release') {
      return {
        ok: false,
        message: `不能办结：相同摘要仅出现在其他发布版本（${classification.otherReleases.join('、')}），不是本次发布 ${gap.releaseVersion} 的层材料。缺项继续追查，不会因同摘要自动通过。`,
      }
    }
    return { ok: false, message: `不能办结：发布版本 ${gap.releaseVersion} 仍无该摘要的镜像层记录，请先补录本版材料` }
  }

  const operator = input.operator?.trim() || '复核人员'
  const note = (input.note ?? '').trim() || '已核对本发布版本的同摘要镜像层资源，确认缺项补齐。'
  const match = classification.sameReleaseMatches[0]
  const finalJudgment: GapJudgment = {
    id: nextSequenceId(`JDG-${gap.id}`, gap.judgments),
    seq: gap.judgments.length + 1,
    kind: 'final_pass',
    label: JUDGMENT_LABELS.final_pass,
    reason: note,
    operator,
    at: nowIso(),
  }
  const updated: LayerGap = {
    ...gap,
    status: 'resolved',
    resolvedAt: nowIso(),
    resolvedBy: operator,
    resolutionNote: note,
    linkedDockerId: Number(match.row.id),
    judgments: [...gap.judgments, finalJudgment],
    firstJudgment: gap.firstJudgment ?? finalJudgment,
    events: [
      ...gap.events,
      event(`EVT-${gap.id}`, 'continue', `核验者继续办理缺项 ${gap.id}，核对本版材料 DOCK#${match.row.id} 后确认补齐。`, operator),
      event(`EVT-${gap.id}`, 'resolved', `缺项 ${gap.id} 已核验通过；第一次判断原因仍保留在判断记录中。`, operator),
    ],
  }
  const next = [...gaps]
  next[index] = updated
  saveLayerGaps(next)
  return { ok: true, message: `缺项 ${gap.id} 已核验补齐并归档，第一次判断原因保留可查` }
}

/** 维持缺项（例如核验者判定材料仍不足），追加留痕但不改变 open/ready 的可办理性。 */
export function holdGap(gapId: string, input: JudgmentInput): ActionResult {
  return recordJudgment(gapId, { ...input, kind: 'final_hold' })
}

export interface DeployGapSummary {
  deployId: number
  total: number
  open: number
  ready: number
  resolved: number
  conflict: number
}

/** 部署列表 / 总览用的缺项计数；conflict 表示存在异版同摘要的缺项。 */
export function gapSummaryForDeploy(deployId: number | string, dockerRows = listRows('docker')): DeployGapSummary {
  const gaps = listGapsForDeploy(deployId)
  const summary: DeployGapSummary = { deployId: Number(deployId), total: gaps.length, open: 0, ready: 0, resolved: 0, conflict: 0 }
  for (const gap of gaps) {
    if (gap.status === 'resolved') summary.resolved += 1
    else if (gap.status === 'ready') summary.ready += 1
    else summary.open += 1
    if (gap.status !== 'resolved' && classifyGap(gap, dockerRows).kind === 'cross_release') summary.conflict += 1
  }
  return summary
}
