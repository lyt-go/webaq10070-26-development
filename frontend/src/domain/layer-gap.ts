import type { EntryRow } from '@/data/types'
import type { GapClassificationKind, JudgmentKind, LayerGap } from '@/data/layer-gap-types'

/**
 * 镜像层缺项核对的纯领域规则。
 *
 * 关键 invariant：层摘要只用于定位“同一个层”，能否作为本次发布的证据
 * 还必须通过“发布版本一致”的校验。其他发布版本提交过相同摘要，
 * 只会得到 cross_release 结论，绝不能把缺项自动变成已通过。
 */

const DIGEST_BODY_RE = /^[a-f0-9]{64}$/
const DIGEST_FULL_RE = /^sha256:[a-f0-9]{64}$/

/** 把用户输入 / 库中值规范化为小写的 sha256:<64hex>；非法返回 ''。 */
export function canonicalDigest(raw: unknown): string {
  const text = String(raw ?? '').trim().toLowerCase()
  if (!text) return ''
  const body = text.startsWith('sha256:') ? text.slice('sha256:'.length) : text
  if (!DIGEST_BODY_RE.test(body)) return ''
  return `sha256:${body}`
}

export function isValidDigest(raw: unknown): boolean {
  return DIGEST_FULL_RE.test(String(raw ?? '').trim().toLowerCase()) || DIGEST_BODY_RE.test(String(raw ?? '').trim().toLowerCase())
}

/** 版本号归一：去掉开头的 v、空白，小写，便于 v3.3.0 与 3.3.0 比较。 */
export function normalizeVersion(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/^v+/, '')
    .replace(/\s+/g, '')
}

const VERSION_FIELDS = ['发布版本', '镜像版本', 'releaseVersion', 'release', '编译版本', '目标版本']

/**
 * 读取一条镜像层记录所属的发布版本。
 * 优先使用新增的“发布版本”字段；兼容测试 / 历史数据里的其他版本字段，
 * 最后从备注中的 vX.Y.Z 线索兜底。无法确定时返回 ''（不可冒充本版证据）。
 */
export function rowReleaseVersion(row: EntryRow): string {
  for (const field of VERSION_FIELDS) {
    const value = row[field]
    if (value !== undefined && String(value).trim()) return String(value).trim()
  }
  const note = String(row['备注'] ?? '')
  const match = note.match(/v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)/)
  return match ? match[1] : ''
}

export function rowDigest(row: EntryRow): string {
  return canonicalDigest(row['层摘要'] ?? row['digest'] ?? '')
}

export interface LayerMatch {
  row: EntryRow
  digest: string
  releaseVersion: string
  /** 版本是否与缺项所选发布版本一致。 */
  sameRelease: boolean
}

export interface GapClassification {
  kind: GapClassificationKind
  targetRelease: string
  digest: string
  matches: LayerMatch[]
  sameReleaseMatches: LayerMatch[]
  otherReleaseMatches: LayerMatch[]
  /** 异版同摘要记录涉及的发布版本（去重，保留顺序）。 */
  otherReleases: string[]
  /** 是否存在可用于本次核验的本版层证据。 */
  usable: boolean
  headline: string
  detail: string
}

export function classifyGap(
  gap: Pick<LayerGap, 'releaseVersion' | 'digest'>,
  dockerRows: EntryRow[],
): GapClassification {
  const targetRelease = String(gap.releaseVersion ?? '').trim()
  const target = normalizeVersion(targetRelease)
  const digest = canonicalDigest(gap.digest)

  const matches: LayerMatch[] = []
  if (digest) {
    for (const row of dockerRows) {
      if (rowDigest(row) !== digest) continue
      const releaseVersion = rowReleaseVersion(row)
      const sameRelease = Boolean(target) && Boolean(releaseVersion) && normalizeVersion(releaseVersion) === target
      matches.push({ row, digest, releaseVersion, sameRelease })
    }
  }

  const sameReleaseMatches = matches.filter((item) => item.sameRelease)
  const otherReleaseMatches = matches.filter((item) => !item.sameRelease)
  const otherReleases = [...new Set(otherReleaseMatches.map((item) => item.releaseVersion || '未标注版本'))]

  let kind: GapClassificationKind
  let headline: string
  let detail: string
  if (sameReleaseMatches.length > 0) {
    kind = 'same_release'
    headline = '已收到本次发布的对应镜像层材料'
    detail = `镜像层库中存在摘要一致且发布版本同为「${targetRelease}」的记录，可以继续所选缺项的核验。`
  } else if (matches.length > 0) {
    kind = 'cross_release'
    const versions = otherReleases.join('、') || '其他发布版本'
    headline = '保存过的镜像层信息不能用于本次核验'
    detail = `找到 ${matches.length} 条相同摘要的镜像层记录，但它们属于 ${versions}，与所选发布版本「${targetRelease}」不一致。相同摘要只能定位同一个层，不能证明该层属于本次发布；缺项保持可追查，不得直接判定通过。`
  } else {
    kind = 'no_record'
    headline = '本版确实还没有镜像层记录'
    detail = `镜像层登记中没有摘要为 ${digest || '（未填写）'} 的任何记录，所选发布版本「${targetRelease}」目前缺少该层证据。`
  }

  return {
    kind,
    targetRelease,
    digest,
    matches,
    sameReleaseMatches,
    otherReleaseMatches,
    otherReleases,
    usable: sameReleaseMatches.length > 0,
    headline,
    detail,
  }
}

export const JUDGMENT_LABELS: Record<JudgmentKind, string> = {
  no_record: '本版确实还没有记录',
  cross_release: '异版同摘要，保存的层信息不能用于本次核验',
  same_release: '已找到本发布版本对应材料',
  final_pass: '核验通过，缺项补齐',
  final_hold: '维持缺项，暂不通过',
}

/** 生成缺项 / 事件 / 判断 id。 */
export function nextGapId(existing: LayerGap[]): string {
  let max = 0
  for (const gap of existing) {
    const match = /^GAP-(\d+)$/.exec(gap.id)
    if (match) max = Math.max(max, Number(match[1]))
  }
  return `GAP-${String(max + 1).padStart(4, '0')}`
}

export function nextSequenceId(prefix: string, existing: { id: string }[]): string {
  let max = 0
  for (const item of existing) {
    const match = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-(\\d+)$`).exec(item.id)
    if (match) max = Math.max(max, Number(match[1]))
  }
  return `${prefix}-${String(max + 1).padStart(4, '0')}`
}

/** 短摘要展示：sha256: 前 12 位 + … + 后 6 位。 */
export function shortDigest(digest: unknown): string {
  const canonical = canonicalDigest(digest) || String(digest ?? '')
  if (canonical.length <= 24) return canonical
  const body = canonical.startsWith('sha256:') ? canonical.slice(7) : canonical
  return `sha256:${body.slice(0, 10)}…${body.slice(-6)}`
}

export function formatDateTime(iso: string): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}
