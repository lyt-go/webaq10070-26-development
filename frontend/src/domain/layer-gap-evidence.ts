import { listRows } from '@/data/local-store'
import type { EntryRow } from '@/data/types'
import type { LayerGap } from '@/data/layer-gap-types'
import { classifyGap, normalizeVersion, type GapClassification } from './layer-gap'

/**
 * 缺项核对资源加载器。
 *
 * 该模块只在核验者展开某个缺项时由 GapEvidencePanel 动态 import()，
 * 列表页与未展开的缺项都不会加载它，也不会提前读取核对资源。
 * 加载结果把“镜像层记录 + 关联锁定文件 + 部署验证 + 缺项登记”
 * 组装成可追查的资源清单，并给出版本一致性结论。
 */

export type EvidenceCategory =
  | 'gap-requirement'
  | 'deploy'
  | 'docker-layer'
  | 'lock'
  | 'scope'

export interface EvidenceLine {
  label: string
  value: string
}

export interface EvidenceResource {
  key: string
  category: EvidenceCategory
  categoryLabel: string
  title: string
  lines: EvidenceLine[]
  /** 该资源能否用于本次发布核验。 */
  usable: boolean
  reason: string
  testId: string
}

export interface GapEvidence {
  gapId: string
  classification: GapClassification
  resources: EvidenceResource[]
  loadedAt: string
  durationMs: number
  source: 'local-data-layer'
  scannedDockerCount: number
}

const CATEGORY_LABELS: Record<EvidenceCategory, string> = {
  'gap-requirement': '缺项登记',
  deploy: '部署验证',
  'docker-layer': '镜像层记录',
  lock: '锁定文件关联',
  scope: '核对范围',
}

function line(label: string, value: unknown): EvidenceLine {
  return { label, value: value === undefined || value === null || String(value) === '' ? '—' : String(value) }
}

function dockerResource(row: EntryRow, sameRelease: boolean, targetRelease: string): EvidenceResource {
  const release = String(row['发布版本'] ?? '').trim()
  return {
    key: `docker-${Number(row.id)}`,
    category: 'docker-layer',
    categoryLabel: CATEGORY_LABELS['docker-layer'],
    title: `镜像层 #${row.id}（${String(row['稿件标识'] ?? 'DOCK-' + row.id)}）`,
    lines: [
      line('层摘要', String(row['层摘要'] ?? '')),
      line('创建指令', String(row['创建指令'] ?? '')),
      line('层体积', String(row['层体积'] ?? '')),
      line('登记发布版本', release || '未标注'),
      line('当前状态', String(row.status ?? '')),
      line('经手编辑', String(row['经手编辑'] ?? '')),
      line('登记日期', String(row['登记日期'] ?? '')),
      line('备注', String(row['备注'] ?? '')),
    ],
    usable: sameRelease,
    reason: sameRelease
      ? `发布版本与所选版本「${targetRelease}」一致，可作为本次核验证据`
      : `该层登记的发布版本为「${release || '未标注'}」，与所选版本「${targetRelease}」不一致，不能用于本次核验`,
    testId: `evidence-docker-${Number(row.id)}`,
  }
}

function lockResourcesFor(dockerRow: EntryRow, lockRows: EntryRow[]): EvidenceResource[] {
  const resources: EvidenceResource[] = []
  const note = String(dockerRow['备注'] ?? '')
  const codes = [...new Set(note.match(/LOCK-\d{4}/g) ?? [])]
  const seen = new Set<number>()
  const pushLock = (lock: EntryRow, via: string) => {
    const id = Number(lock.id)
    if (seen.has(id)) return
    seen.add(id)
    resources.push({
      key: `lock-${id}`,
      category: 'lock',
      categoryLabel: CATEGORY_LABELS.lock,
      title: `锁定文件 #${id}（${String(lock['稿件标识'] ?? '')}）`,
      lines: [
        line('文件路径', String(lock['文件路径'] ?? '')),
        line('锁定算法', String(lock['锁定算法'] ?? '')),
        line('锁定版本', String(lock['锁定版本'] ?? '')),
        line('当前状态', String(lock.status ?? '')),
      ],
      usable: true,
      reason: via,
      testId: `evidence-lock-${id}`,
    })
  }
  for (const code of codes) {
    const lock = lockRows.find((item) => String(item['稿件标识'] ?? '') === code)
    if (lock) pushLock(lock, `镜像层备注关联到 ${code}`)
  }
  const dockerVersion = normalizeVersion(String(dockerRow['发布版本'] ?? ''))
  if (dockerVersion) {
    for (const lock of lockRows) {
      if (normalizeVersion(String(lock['锁定版本'] ?? '')) === dockerVersion) {
        pushLock(lock, `锁定版本 ${String(lock['锁定版本'] ?? '')} 与该镜像层发布版本对应`)
      }
    }
  }
  return resources
}

/**
 * 加载某个缺项的核对资源。浏览器仅在展开缺项时调用本函数。
 * 保留一个很短的异步边界，让“资源加载中”状态真实可见，也方便调用方统一走异步加载。
 */
export async function loadGapEvidence(gap: LayerGap): Promise<GapEvidence> {
  const started = typeof performance !== 'undefined' ? performance.now() : Date.now()
  await new Promise((resolve) => setTimeout(resolve, 120))

  const dockerRows = listRows('docker')
  const deployRows = listRows('deploy')
  const lockRows = listRows('lock')
  const classification = classifyGap(gap, dockerRows)

  const resources: EvidenceResource[] = []

  resources.push({
    key: `gap-${gap.id}`,
    category: 'gap-requirement',
    categoryLabel: CATEGORY_LABELS['gap-requirement'],
    title: `缺项登记 ${gap.id}`,
    lines: [
      line('所属部署验证', `${gap.deployCode}（#${gap.deployId}）`),
      line('所选发布版本', gap.releaseVersion),
      line('目标层摘要', gap.digest),
      line('层说明', gap.layerName || '—'),
      line('创建指令', gap.instruction || '—'),
      line('登记人', gap.registeredBy),
      line('登记时间', gap.registeredAt),
      line('登记说明', gap.note || '—'),
    ],
    usable: true,
    reason: '缺项本身是本次办理的追查锚点',
    testId: `evidence-gap-${gap.id}`,
  })

  const deploy = deployRows.find((row) => Number(row.id) === gap.deployId)
  if (deploy) {
    resources.push({
      key: `deploy-${Number(deploy.id)}`,
      category: 'deploy',
      categoryLabel: CATEGORY_LABELS.deploy,
      title: `部署验证 #${Number(deploy.id)}（${String(deploy['稿件标识'] ?? '')}）`,
      lines: [
        line('部署环境', String(deploy['部署环境'] ?? '')),
        line('验证脚本', String(deploy['验证脚本'] ?? '')),
        line('通过标记', String(deploy['通过标记'] ?? '')),
        line('发布版本', String(deploy['发布版本'] ?? gap.releaseVersion)),
        line('当前状态', String(deploy.status ?? '')),
        line('备注', String(deploy['备注'] ?? '')),
      ],
      usable: true,
      reason: '部署验证是缺项的办理来源',
      testId: `evidence-deploy-${Number(deploy.id)}`,
    })
  }

  for (const match of classification.matches) {
    resources.push(dockerResource(match.row, match.sameRelease, classification.targetRelease))
    resources.push(...lockResourcesFor(match.row, lockRows))
  }

  resources.push({
    key: 'scope-docker',
    category: 'scope',
    categoryLabel: CATEGORY_LABELS.scope,
    title: '本次核对范围',
    lines: [
      line('镜像层登记总数', dockerRows.length),
      line('摘要精确匹配数', classification.matches.length),
      line('其中本版一致', classification.sameReleaseMatches.length),
      line('其中异版同摘要', classification.otherReleaseMatches.length),
      line('匹配规则', '层摘要规范化后精确相等，且发布版本归一化后一致'),
    ],
    usable: classification.usable,
    reason: classification.usable
      ? '已在镜像层库中定位到本发布版本的对应层'
      : classification.kind === 'cross_release'
        ? '仅有异版同摘要记录，不能作为本次发布证据'
        : '镜像层库中没有该摘要的任何记录',
    testId: 'evidence-scope',
  })

  const finished = typeof performance !== 'undefined' ? performance.now() : Date.now()
  return {
    gapId: gap.id,
    classification,
    resources,
    loadedAt: new Date().toISOString(),
    durationMs: Math.round(finished - started),
    source: 'local-data-layer',
    scannedDockerCount: dockerRows.length,
  }
}
