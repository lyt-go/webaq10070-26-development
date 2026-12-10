<template>
  <section class="gaps-page page" data-testid="deploy-gaps-page">
    <header class="page-head gaps-head">
      <div>
        <button class="btn ghost back-btn" type="button" data-testid="back-to-deploy-list" @click="backToList">
          ← 返回部署列表
        </button>
        <h2>{{ isIndex ? '部署缺项办理台' : `部署验证缺项办理 · ${currentDeploy ? String(currentDeploy['稿件标识'] ?? '') : `#${deployIdNum}`}` }}</h2>
        <p class="page-desc">
          从部署验证进入层证据核对：展开某个缺项时才加载相关核对资源；相同摘要跨发布版本不会自动通过，第一次判断的原因全程保留。
        </p>
      </div>
      <div class="page-actions">
        <button v-if="!isIndex" class="btn primary" type="button" data-testid="open-register-gap" @click="openRegister">
          登记缺项
        </button>
      </div>
    </header>

    <p v-if="pageMessage" class="page-message" :class="pageMessage.ok ? 'ok-text' : 'error-text'" data-testid="gaps-page-message">
      {{ pageMessage.text }}
    </p>

    <!-- 总览模式：/deploy/gaps -->
    <template v-if="isIndex">
      <div class="cross-module-panel">
        <summary class="panel-title">全部部署验证的缺项概览</summary>
        <p class="panel-hint">选择一条部署验证进入其缺项办理路径；也可以直接回到部署列表，从每行的「查看缺项」进入。</p>
        <div class="table-scroll">
          <table class="data-table">
            <thead>
              <tr>
                <th>部署编号</th>
                <th>部署环境</th>
                <th>发布版本</th>
                <th>检查结果</th>
                <th>缺项情况</th>
                <th>办理入口</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in deployRows" :key="String(row.id)" :data-testid="`deploy-gap-row-${row.id}`">
                <td>{{ String(row['稿件标识'] ?? row.id) }}</td>
                <td>{{ String(row['部署环境'] ?? '—') }}</td>
                <td>{{ String(row['发布版本'] ?? '—') }}</td>
                <td>{{ String(row['通过标记'] ?? '—') }}</td>
                <td>
                  <span class="gap-counts">
                    <span class="badge badge-gray">共 {{ summaryOf(row).total }}</span>
                    <span class="badge badge-yellow">待核对 {{ summaryOf(row).open }}</span>
                    <span class="badge badge-blue">可继续 {{ summaryOf(row).ready }}</span>
                    <span class="badge badge-green">已补齐 {{ summaryOf(row).resolved }}</span>
                    <span v-if="summaryOf(row).conflict" class="badge badge-red" data-testid="conflict-count">
                      异版同摘要 {{ summaryOf(row).conflict }}
                    </span>
                  </span>
                </td>
                <td>
                  <button
                    class="link"
                    type="button"
                    :data-testid="`index-view-gaps-${row.id}`"
                    @click="openDeploy(Number(row.id))"
                  >
                    查看缺项
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>

    <!-- 办理模式：/deploy/gaps/:deployId -->
    <template v-else>
      <div v-if="!currentDeploy" class="cross-module-panel missing-deploy" data-testid="missing-deploy">
        <p>没有找到编号为 {{ deployIdNum }} 的部署验证记录，可能数据已被重置。</p>
        <button class="btn primary" type="button" @click="backToList">返回部署列表</button>
      </div>

      <template v-else>
        <article class="deploy-context" data-testid="deploy-context">
          <div class="context-item">
            <span>部署验证</span>
            <strong>{{ String(currentDeploy['稿件标识'] ?? '') }}（#{{ currentDeploy.id }}）</strong>
          </div>
          <div class="context-item">
            <span>部署环境</span>
            <strong>{{ String(currentDeploy['部署环境'] ?? '—') }}</strong>
          </div>
          <div class="context-item">
            <span>所选发布版本</span>
            <strong class="mono">{{ String(currentDeploy['发布版本'] ?? '未登记') }}</strong>
          </div>
          <div class="context-item">
            <span>检查结果</span>
            <strong>{{ String(currentDeploy['通过标记'] ?? '—') }}</strong>
          </div>
          <div class="context-item">
            <span>验证脚本</span>
            <strong class="mono">{{ String(currentDeploy['验证脚本'] ?? '—') }}</strong>
          </div>
        </article>

        <form class="work-draft panel-card" data-testid="work-draft-panel" @submit.prevent="persistDraft">
          <div class="work-draft-head">
            <h3>本次核验环境与检查结果</h3>
            <span class="draft-hint" data-testid="draft-saved-hint">
              {{ draftSaved ? '已自动保留，返回列表再进入仍可继续' : '填写后自动保留' }}
            </span>
          </div>
          <div class="work-draft-grid">
            <label class="draft-field">
              <span>部署环境</span>
              <select v-model="draft.env" data-testid="work-draft-env" @input="persistDraft">
                <option value="">请选择环境</option>
                <option v-for="env in ENV_OPTIONS" :key="env" :value="env">{{ env }}</option>
              </select>
            </label>
            <label class="draft-field">
              <span>检查结果</span>
              <select v-model="draft.result" data-testid="work-draft-result" @input="persistDraft">
                <option value="">请选择检查结果</option>
                <option v-for="mark in RESULT_OPTIONS" :key="mark" :value="mark">{{ mark }}</option>
              </select>
            </label>
            <label class="draft-field">
              <span>办理人</span>
              <input v-model="draft.operator" data-testid="work-draft-operator" @input="persistDraft" placeholder="复核人员" />
            </label>
            <label class="draft-field draft-field-wide">
              <span>核验说明</span>
              <textarea v-model="draft.note" rows="2" data-testid="work-draft-note" @input="persistDraft"
                placeholder="记录本次环境与检查结论，离开本页后仍保留"></textarea>
            </label>
          </div>
          <div class="work-draft-actions">
            <button class="btn" type="submit" data-testid="save-work-draft">保存办理草稿</button>
          </div>
        </form>

        <div class="gap-section-head">
          <h3>已登记缺项（{{ gaps.length }}）</h3>
          <p>点击缺项展开后，浏览器才加载该层的核对资源；结论会区分“本版暂无记录”与“异版同摘要不可用”。</p>
        </div>

        <div v-if="!gaps.length" class="cross-module-panel gaps-empty" data-testid="gaps-empty">
          <p>该部署验证还没有登记镜像层缺项。</p>
          <button class="btn primary" type="button" @click="openRegister">登记第一个缺项</button>
        </div>

        <div class="gap-list" data-testid="gap-list">
        <article
          v-for="gap in gaps"
          :key="gap.id"
          class="gap-card"
          :data-testid="`gap-card-${gap.id}`"
          :data-gap-id="gap.id"
          :data-status="gap.status"
          :data-classification="kindOf(gap)"
        >
          <button
            type="button"
            class="gap-expand"
            :data-testid="`gap-expand-${gap.id}`"
            :aria-expanded="expandedId === gap.id"
            :aria-controls="`evidence-${gap.id}`"
            @click="toggleExpand(gap)"
          >
            <span class="caret" :class="{ open: expandedId === gap.id }">▸</span>
            <span class="gap-main-title">
              <span class="gap-id">{{ gap.id }}</span>
              <span class="gap-layer">{{ gap.layerName || '未命名层' }}</span>
              <span class="mono gap-digest" :title="gap.digest">{{ shortDigest(gap.digest) }}</span>
              <span v-if="gap.instruction" class="gap-instruction">{{ gap.instruction }}</span>
            </span>
            <span class="gap-badges">
              <span class="badge" :class="statusBadgeClass(gap.status)" data-testid="gap-status-badge">{{ statusLabel(gap.status) }}</span>
              <span class="badge" :class="kindBadgeClass(kindOf(gap))" data-testid="gap-kind-badge">{{ kindLabel(kindOf(gap)) }}</span>
            </span>
            <span class="expand-label">{{ expandedId === gap.id ? '收起核对资源' : '展开核对资源' }}</span>
          </button>

          <dl class="gap-meta">
            <div><dt>所选发布版本</dt><dd class="mono">{{ gap.releaseVersion }}</dd></div>
            <div><dt>层摘要</dt><dd class="mono full-digest">{{ gap.digest }}</dd></div>
            <div><dt>登记人 / 时间</dt><dd>{{ gap.registeredBy }} · {{ formatDateTime(gap.registeredAt) }}</dd></div>
            <div v-if="gap.note"><dt>登记说明</dt><dd>{{ gap.note }}</dd></div>
          </dl>

          <div
            v-if="gap.firstJudgment"
            class="first-judgment"
            data-testid="first-judgment-block"
            :data-gap-id="gap.id"
          >
            <div class="first-judgment-head">
              <strong>第一次判断（原因保留，不可覆盖）</strong>
              <span class="badge badge-yellow" data-testid="first-judgment-kind">{{ gap.firstJudgment.label }}</span>
            </div>
            <p class="judgment-reason" data-testid="first-judgment-reason">{{ gap.firstJudgment.reason }}</p>
            <small class="judgment-meta">
              {{ gap.firstJudgment.operator }} · {{ formatDateTime(gap.firstJudgment.at) }}
            </small>
          </div>

          <details v-if="gap.judgments.length > 1" class="judgment-history" data-testid="judgment-history">
            <summary>判断与办理记录（{{ gap.judgments.length }} 条）</summary>
            <ol>
              <li v-for="judgment in gap.judgments.slice(1)" :key="judgment.id" :data-testid="`judgment-item-${judgment.seq}`">
                <span class="badge badge-gray">第 {{ judgment.seq }} 次</span>
                <strong>{{ judgment.label }}</strong>
                <p>{{ judgment.reason }}</p>
                <small>{{ judgment.operator }} · {{ formatDateTime(judgment.at) }}</small>
              </li>
            </ol>
            <ul class="event-list">
              <li v-for="evt in gap.events" :key="evt.id">{{ formatDateTime(evt.at) }} ｜ {{ evt.message }}</li>
            </ul>
          </details>

          <div class="gap-card-actions">
            <button
              class="btn"
              type="button"
              :data-testid="`judge-gap-${gap.id}`"
              @click="openJudge(gap)"
            >
              {{ gap.firstJudgment ? '补充判断原因' : '记录判断原因' }}
            </button>
            <button
              v-if="gap.status === 'ready'"
              class="btn primary"
              type="button"
              :data-testid="`continue-gap-${gap.id}`"
              @click="continueGap(gap)"
            >
              继续所选缺项
            </button>
            <span v-if="gap.status === 'resolved'" class="resolved-tag" data-testid="gap-resolved-tag">
              已核验补齐（关联镜像层 #{{ gap.linkedDockerId }}）
            </span>
          </div>

          <form
            v-if="judgingId === gap.id"
            class="judge-form panel-card"
            :data-testid="`judge-form-${gap.id}`"
            @submit.prevent="submitJudgment(gap)"
          >
            <label class="draft-field">
              <span>判断结论</span>
              <select v-model="judgeForm.kind" :data-testid="`judge-kind-${gap.id}`">
                <option value="no_record">本版确实还没有记录</option>
                <option value="cross_release">保存过的镜像层信息不能用于本次核验（异版同摘要）</option>
                <option value="same_release">已找到本发布版本对应材料</option>
              </select>
            </label>
            <label class="draft-field draft-field-wide">
              <span>判断原因（第一次填写后随缺项永久保留）</span>
              <textarea
                v-model="judgeForm.reason"
                rows="3"
                :data-testid="`judge-reason-${gap.id}`"
                placeholder="例如：已按 3.3.0 与该摘要检索镜像层登记，全库无记录，判定本版尚未提交层材料"
                required
              ></textarea>
            </label>
            <label class="draft-field">
              <span>办理人</span>
              <input v-model="judgeForm.operator" :data-testid="`judge-operator-${gap.id}`" />
            </label>
            <p v-if="judgeError" class="error-text" data-testid="judge-error">{{ judgeError }}</p>
            <div class="work-draft-actions">
              <button class="btn primary" type="submit" :data-testid="`submit-judgment-${gap.id}`">保存判断原因</button>
              <button class="btn ghost" type="button" @click="judgingId = null">取消</button>
            </div>
          </form>

          <div :id="`evidence-${gap.id}`">
            <GapEvidencePanel
              v-if="expandedId === gap.id"
              :key="gap.id"
              :gap="gap"
              @changed="onEvidenceChanged"
              @judge="openJudge"
            />
          </div>
        </article>
        </div>
      </template>
    </template>

    <!-- 登记缺项弹窗 -->
    <div v-if="showRegister" class="modal-backdrop" data-testid="register-gap-modal">
      <form class="modal" @submit.prevent="submitRegister">
        <h3>登记镜像层缺项</h3>
        <p class="modal-hint">所属部署验证：{{ currentDeploy ? `${String(currentDeploy['稿件标识'] ?? '')}（#${currentDeploy.id}）` : deployIdNum }}</p>
        <label class="create-field">
          <span>所选发布版本 *</span>
          <input v-model="registerForm.releaseVersion" data-testid="register-gap-release" placeholder="如 3.3.0" required />
        </label>
        <label class="create-field">
          <span>目标层摘要 *</span>
          <input v-model="registerForm.digest" data-testid="register-gap-digest" placeholder="sha256: 后接 64 位十六进制" required />
        </label>
        <label class="create-field">
          <span>层名称</span>
          <input v-model="registerForm.layerName" data-testid="register-gap-name" placeholder="如 应用代码层" />
        </label>
        <label class="create-field">
          <span>创建指令</span>
          <input v-model="registerForm.instruction" data-testid="register-gap-instruction" placeholder="如 COPY dist /app" />
        </label>
        <label class="create-field">
          <span>登记说明</span>
          <textarea v-model="registerForm.note" rows="2" data-testid="register-gap-note"></textarea>
        </label>
        <label class="create-field">
          <span>登记人</span>
          <input v-model="registerForm.operator" data-testid="register-gap-operator" />
        </label>
        <p v-if="registerError" class="error-text" data-testid="register-gap-error">{{ registerError }}</p>
        <div class="page-actions">
          <button class="btn" type="button" @click="showRegister = false">取消</button>
          <button class="btn primary" type="submit" data-testid="submit-register-gap" :disabled="registering">
            {{ registering ? '提交中…' : '确认登记缺项' }}
          </button>
        </div>
      </form>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

import { listRows } from '@/data/local-store'
import type { EntryRow } from '@/data/types'
import type { DeployGapSummary } from '@/api/layer-gap-service'
import {
  gapSummaryForDeploy,
  listGapsForDeploy,
  recordJudgment,
  registerGap,
  syncGapStatus,
} from '@/api/layer-gap-service'
import { classifyGap, formatDateTime, shortDigest } from '@/domain/layer-gap'
import { loadDeployDraft, saveDeployDraft } from '@/data/deploy-workstate'
import type { DeployWorkDraft, JudgmentKind, LayerGap } from '@/data/layer-gap-types'

// 证据面板本身也做成异步组件：路由页加载后，只有展开缺项才会拉取面板与其核对资源模块。
const GapEvidencePanel = defineAsyncComponent(() => import('@/components/GapEvidencePanel.vue'))

const props = defineProps<{ deployId?: string }>()
const router = useRouter()

const ENV_OPTIONS = ['开发环境', '测试环境', '预发环境', '生产环境', '全环境']
const RESULT_OPTIONS = ['通过', '未通过', '跳过', '警告']

const deployIdNum = computed(() => {
  const n = Number(props.deployId)
  return Number.isFinite(n) && n > 0 ? n : null
})
const isIndex = computed(() => deployIdNum.value === null)

const deployRows = ref<EntryRow[]>([])
const dockerRows = ref<EntryRow[]>([])
const gaps = ref<LayerGap[]>([])
const summaries = ref<Record<number, DeployGapSummary>>({})
const pageMessage = ref<{ ok: boolean; text: string } | null>(null)

const currentDeploy = computed(() => deployRows.value.find((row) => Number(row.id) === deployIdNum.value) ?? null)

const draft = reactive<DeployWorkDraft>({ env: '', result: '', script: '', note: '', operator: '复核人员', updatedAt: '' })
const draftSaved = ref(false)
let draftHintTimer: ReturnType<typeof setTimeout> | undefined

const expandedId = ref<string | null>(null)
const judgingId = ref<string | null>(null)
const judgeError = ref('')
const judgeForm = reactive<{ kind: JudgmentKind; reason: string; operator: string }>({
  kind: 'no_record',
  reason: '',
  operator: '复核人员',
})

const showRegister = ref(false)
const registering = ref(false)
const registerError = ref('')
const registerForm = reactive({
  releaseVersion: '',
  digest: '',
  layerName: '',
  instruction: '',
  note: '',
  operator: '复核人员',
})

function summaryOf(row: EntryRow): DeployGapSummary {
  return summaries.value[Number(row.id)] ?? { deployId: Number(row.id), total: 0, open: 0, ready: 0, resolved: 0, conflict: 0 }
}

function kindOf(gap: LayerGap) {
  return classifyGap(gap, dockerRows.value).kind
}

function kindLabel(kind: string): string {
  switch (kind) {
    case 'no_record':
      return '本版暂无记录'
    case 'cross_release':
      return '异版同摘要·不可用'
    case 'same_release':
      return '本版材料已到'
    default:
      return kind
  }
}

function kindBadgeClass(kind: string): string {
  if (kind === 'same_release') return 'badge-green'
  if (kind === 'cross_release') return 'badge-red'
  return 'badge-gray'
}

function statusLabel(status: LayerGap['status']): string {
  if (status === 'resolved') return '已核验补齐'
  if (status === 'ready') return '本版材料已到·待核验'
  return '缺项待核对'
}

function statusBadgeClass(status: LayerGap['status']): string {
  if (status === 'resolved') return 'badge-green'
  if (status === 'ready') return 'badge-blue'
  return 'badge-yellow'
}

async function reload() {
  deployRows.value = listRows('deploy')
  dockerRows.value = listRows('docker')
  pageMessage.value = null
  if (deployIdNum.value !== null) {
    for (const gap of listGapsForDeploy(deployIdNum.value)) {
      syncGapStatus(gap.id)
    }
    gaps.value = listGapsForDeploy(deployIdNum.value)
    const saved = loadDeployDraft(deployIdNum.value)
    Object.assign(draft, saved)
    if (!draft.env && currentDeploy.value) draft.env = String(currentDeploy.value['部署环境'] ?? '')
    if (!draft.result && currentDeploy.value) draft.result = String(currentDeploy.value['通过标记'] ?? '')
  } else {
    const map: Record<number, DeployGapSummary> = {}
    for (const row of deployRows.value) {
      map[Number(row.id)] = gapSummaryForDeploy(Number(row.id), dockerRows.value)
    }
    summaries.value = map
  }
}

function backToList() {
  void router.push('/deploy')
}

function openDeploy(id: number) {
  void router.push({ name: 'deploy-gaps', params: { deployId: String(id) } })
}

function persistDraft() {
  if (deployIdNum.value === null) return
  const saved = saveDeployDraft(deployIdNum.value, { ...draft })
  draft.updatedAt = saved.updatedAt
  draftSaved.value = true
  if (draftHintTimer) clearTimeout(draftHintTimer)
  draftHintTimer = setTimeout(() => {
    draftSaved.value = false
  }, 2500)
}

// 任何字段变化（含 select 的 change）都自动落盘，跨路由往返可继续处理。
watch(draft, () => persistDraft(), { deep: true })

function toggleExpand(gap: LayerGap) {
  expandedId.value = expandedId.value === gap.id ? null : gap.id
  if (expandedId.value === gap.id && deployIdNum.value !== null) {
    // 展开前同步一次状态：补录者可能刚在镜像层模块提交了材料。
    syncGapStatus(gap.id)
    gaps.value = listGapsForDeploy(deployIdNum.value)
  }
}

function continueGap(gap: LayerGap) {
  expandedId.value = gap.id
  void nextTick(() => {
    document.querySelector(`[data-testid="gap-card-${gap.id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  })
}

function openJudge(gap: LayerGap) {
  judgingId.value = gap.id
  judgeError.value = ''
  const kind = kindOf(gap)
  judgeForm.kind = kind === 'cross_release' ? 'cross_release' : kind === 'same_release' ? 'same_release' : 'no_record'
  judgeForm.reason = ''
  judgeForm.operator = draft.operator || '复核人员'
}

function submitJudgment(gap: LayerGap) {
  judgeError.value = ''
  const result = recordJudgment(gap.id, {
    kind: judgeForm.kind,
    reason: judgeForm.reason,
    operator: judgeForm.operator,
  })
  if (!result.ok) {
    judgeError.value = result.message
    return
  }
  judgingId.value = null
  pageMessage.value = { ok: true, text: result.message }
  void reload()
}

function openRegister() {
  registerForm.releaseVersion = currentDeploy.value ? String(currentDeploy.value['发布版本'] ?? '') : ''
  registerForm.digest = ''
  registerForm.layerName = ''
  registerForm.instruction = ''
  registerForm.note = ''
  registerForm.operator = draft.operator || '经办人'
  registerError.value = ''
  showRegister.value = true
}

function submitRegister() {
  if (deployIdNum.value === null) return
  registering.value = true
  registerError.value = ''
  const result = registerGap({
    deployId: deployIdNum.value,
    releaseVersion: registerForm.releaseVersion,
    digest: registerForm.digest,
    layerName: registerForm.layerName,
    instruction: registerForm.instruction,
    note: registerForm.note,
    operator: registerForm.operator,
  })
  registering.value = false
  if (!result.ok) {
    registerError.value = result.message
    return
  }
  showRegister.value = false
  pageMessage.value = { ok: true, text: result.message }
  void reload().then(() => {
    if (result.gap) expandedId.value = result.gap.id
  })
}

function onEvidenceChanged() {
  void reload()
}

onMounted(reload)
</script>

<style scoped>
.gaps-head {
  align-items: flex-start;
}
.back-btn {
  margin-bottom: 10px;
  min-height: 36px;
  padding: 4px 12px;
  font-size: 13px;
}
.page-message {
  background: #fff;
  border: 1px solid var(--border, #cfdbd5);
  border-radius: 8px;
  padding: 10px 14px;
  font-size: 13px;
  margin: 0 0 12px;
}
.ok-text {
  color: #166534;
}
.error-text {
  color: #b42318;
}
.panel-title {
  font-weight: 700;
  font-size: 15px;
  color: #344e40;
  margin: 0 0 6px;
}
.panel-hint {
  font-size: 13px;
  color: var(--muted, #50665e);
  margin: 0 0 10px;
}
.gap-counts {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.missing-deploy,
.gaps-empty {
  text-align: center;
  padding: 28px 16px;
}
.missing-deploy .btn,
.gaps-empty .btn {
  margin-top: 10px;
}
.deploy-context {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
  gap: 10px;
  background: #fff;
  border: 1px solid var(--border, #cfdbd5);
  border-radius: 10px;
  padding: 14px 16px;
  margin-bottom: 14px;
}
.context-item span {
  display: block;
  font-size: 12px;
  color: var(--muted, #50665e);
  margin-bottom: 4px;
}
.context-item strong {
  font-size: 14px;
}
.panel-card {
  background: #fff;
  border: 1px solid var(--border, #cfdbd5);
  border-radius: 10px;
  padding: 16px;
  margin-bottom: 16px;
}
.work-draft-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}
.work-draft-head h3 {
  margin: 0;
  font-size: 16px;
  color: #344e40;
}
.draft-hint {
  font-size: 12px;
  color: var(--muted, #50665e);
}
.work-draft-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 12px;
}
.draft-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 12px;
  color: var(--muted, #50665e);
}
.draft-field-wide {
  grid-column: 1 / -1;
}
.draft-field input,
.draft-field select,
.draft-field textarea,
.judge-form select,
.judge-form input,
.judge-form textarea {
  width: 100%;
  border: 1px solid #9eafa4;
  border-radius: 6px;
  padding: 8px;
  font: inherit;
  color: #192e27;
  background: #fff;
}
.work-draft-actions {
  display: flex;
  gap: 10px;
  margin-top: 12px;
}
.gap-section-head {
  margin: 18px 0 10px;
}
.gap-section-head h3 {
  margin: 0 0 4px;
  font-size: 17px;
}
.gap-section-head p {
  margin: 0;
  font-size: 13px;
  color: var(--muted, #50665e);
  line-height: 1.7;
}
.gap-card {
  background: #fff;
  border: 1px solid var(--border, #cfdbd5);
  border-left: 4px solid #ca8a04;
  border-radius: 10px;
  padding: 14px 16px;
  margin-bottom: 14px;
}
.gap-card[data-status='ready'] {
  border-left-color: #2563eb;
}
.gap-card[data-status='resolved'] {
  border-left-color: #16a34a;
  background: #fbfefc;
}
.gap-expand {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  background: none;
  border: none;
  padding: 0;
  cursor: pointer;
  text-align: left;
  min-height: 40px;
}
.caret {
  display: inline-block;
  transition: transform 0.15s ease;
  color: #175849;
  font-size: 14px;
}
.caret.open {
  transform: rotate(90deg);
}
.gap-main-title {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  flex: 1;
  min-width: 240px;
}
.gap-id {
  font-weight: 700;
  color: #173c32;
}
.gap-layer {
  font-weight: 600;
  font-size: 14px;
}
.gap-digest {
  font-size: 12px;
  color: var(--muted, #50665e);
}
.gap-instruction {
  font-size: 12px;
  color: #344e40;
  background: #e6ede7;
  border-radius: 6px;
  padding: 2px 8px;
}
.gap-badges {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.expand-label {
  font-size: 12px;
  color: var(--brand, #1f6feb);
  font-weight: 600;
  white-space: nowrap;
}
.gap-meta {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 6px 18px;
  margin: 10px 0 0;
  padding: 10px 0;
  border-top: 1px dashed var(--border, #cfdbd5);
}
.gap-meta div {
  display: flex;
  gap: 8px;
  font-size: 12px;
  min-width: 0;
}
.gap-meta dt {
  color: var(--muted, #50665e);
  flex: 0 0 84px;
}
.gap-meta dd {
  margin: 0;
  word-break: break-all;
}
.full-digest {
  font-size: 11px;
}
.first-judgment {
  margin: 10px 0;
  padding: 12px 14px;
  border-radius: 8px;
  background: #fff8e6;
  border: 1px solid #ecd9a0;
}
.first-judgment-head {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 6px;
}
.first-judgment-head strong {
  font-size: 13px;
  color: #7c4a03;
}
.judgment-reason {
  margin: 0 0 6px;
  font-size: 13px;
  line-height: 1.7;
  color: #4a3403;
  white-space: pre-wrap;
}
.judgment-meta {
  font-size: 11px;
  color: #8a6d3b;
}
.judgment-history {
  margin: 8px 0;
  font-size: 13px;
}
.judgment-history summary {
  cursor: pointer;
  color: var(--muted, #50665e);
  font-weight: 600;
}
.judgment-history ol {
  margin: 8px 0;
  padding-left: 20px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.judgment-history li p {
  margin: 4px 0;
  line-height: 1.6;
}
.judgment-history li small {
  color: var(--muted, #50665e);
}
.event-list {
  list-style: none;
  margin: 8px 0 0;
  padding: 8px 10px;
  background: #f6f8f6;
  border-radius: 6px;
  font-size: 12px;
  color: #50665e;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.gap-card-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 10px;
}
.resolved-tag {
  font-size: 13px;
  font-weight: 600;
  color: #166534;
}
.judge-form {
  margin-top: 12px;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 12px;
}
.judge-form .draft-field-wide {
  grid-column: 1 / -1;
}
.judge-form .work-draft-actions {
  grid-column: 1 / -1;
  margin-top: 0;
}
.modal-hint {
  font-size: 12px;
  color: var(--muted, #50665e);
  margin: 0 0 12px;
}
@media (max-width: 720px) {
  .gap-expand {
    align-items: flex-start;
  }
  .expand-label {
    flex-basis: 100%;
  }
}
</style>
