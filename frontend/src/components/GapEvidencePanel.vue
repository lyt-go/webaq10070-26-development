<template>
  <div class="evidence-panel" :data-testid="`gap-evidence-${gap.id}`">
    <div v-if="loading" class="evidence-loading" data-testid="gap-evidence-loading">
      <span class="loading-indicator">正在加载该缺项的核对资源…</span>
    </div>

    <div v-else-if="error" class="evidence-error" data-testid="gap-evidence-error">
      <p>核对资源加载失败：{{ error }}</p>
      <button class="btn" type="button" data-testid="gap-evidence-retry" @click="loadEvidence">重新加载</button>
    </div>

    <template v-else-if="evidence">
      <div
        class="evidence-banner"
        :class="`evidence-${evidence.classification.kind}`"
        :data-kind="evidence.classification.kind"
        :data-testid="`gap-evidence-classification-${gap.id}`"
      >
        <h4 data-testid="gap-classification-headline">{{ evidence.classification.headline }}</h4>
        <p data-testid="gap-classification-detail">{{ evidence.classification.detail }}</p>
      </div>

      <div class="evidence-resources-head">
        <h5>相关核对资源</h5>
        <span class="evidence-meta" data-testid="gap-evidence-meta">
          仅展开时加载 · {{ evidence.resources.length }} 项资源 · {{ formatDateTime(evidence.loadedAt) }}
        </span>
      </div>
      <ul class="resource-list" data-testid="gap-evidence-resources">
        <li
          v-for="resource in evidence.resources"
          :key="resource.key"
          class="resource-item"
          :data-testid="resource.testId"
          :data-category="resource.category"
          :data-usable="resource.usable ? 'true' : 'false'"
        >
          <div class="resource-head">
            <span class="resource-cat">{{ resource.categoryLabel }}</span>
            <strong>{{ resource.title }}</strong>
            <span class="badge" :class="resource.usable ? 'badge-green' : 'badge-red'">
              {{ resource.usable ? '可用于本次核验' : '不能用于本次核验' }}
            </span>
          </div>
          <dl class="resource-lines">
            <div v-for="line in resource.lines" :key="line.label" class="resource-line">
              <dt>{{ line.label }}</dt>
              <dd :class="{ mono: line.label === '层摘要' || line.label === '目标层摘要' }">{{ line.value }}</dd>
            </div>
          </dl>
          <p class="resource-reason">{{ resource.reason }}</p>
        </li>
      </ul>

      <div class="evidence-actions">
        <button
          v-if="evidence.classification.kind !== 'same_release'"
          class="btn"
          type="button"
          :data-testid="`go-register-material-${gap.id}`"
          @click="goRegisterMaterial"
        >
          补录本发布版本的镜像层材料
        </button>
        <button
          class="btn ghost"
          type="button"
          :data-testid="`evidence-record-judgment-${gap.id}`"
          @click="$emit('judge', gap)"
        >
          记录判断原因
        </button>

        <template v-if="evidence.classification.kind === 'same_release' && gap.status !== 'resolved'">
          <label class="resolve-note">
            <span>核验办理说明（可选）</span>
            <input
              v-model="resolveNote"
              :data-testid="`resolve-note-${gap.id}`"
              placeholder="例如：已比对摘要与发布版本，层证据一致"
            />
          </label>
          <button
            class="btn primary"
            type="button"
            :data-testid="`resolve-gap-${gap.id}`"
            :disabled="resolving"
            @click="submitResolve"
          >
            {{ resolving ? '办结中…' : '继续核验并确认补齐' }}
          </button>
        </template>

        <div
          v-if="gap.status === 'resolved'"
          class="resolved-banner"
          data-testid="gap-resolved-banner"
        >
          该缺项已于 {{ formatDateTime(gap.resolvedAt || '') }} 由 {{ gap.resolvedBy }} 核验补齐；
          第一次判断的原因仍保留在缺项记录中。
        </div>
      </div>

      <p v-if="actionMessage" class="action-message" :class="actionOk ? 'ok-text' : 'error-text'" data-testid="gap-action-message">
        {{ actionMessage }}
      </p>
    </template>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'

import type { GapEvidence } from '@/domain/layer-gap-evidence'
import { resolveGap } from '@/api/layer-gap-service'
import { saveDockerCreateDraft } from '@/data/deploy-workstate'
import { formatDateTime } from '@/domain/layer-gap'
import type { LayerGap } from '@/data/layer-gap-types'

const props = defineProps<{ gap: LayerGap }>()
const emit = defineEmits<{
  (event: 'changed'): void
  (event: 'judge', gap: LayerGap): void
}>()

const router = useRouter()
const loading = ref(true)
const error = ref('')
const evidence = ref<GapEvidence | null>(null)
const resolveNote = ref('')
const resolving = ref(false)
const actionMessage = ref('')
const actionOk = ref(false)

// 动态导入核对资源模块：只有展开缺项、面板挂载时才会发起该模块的加载。
async function loadEvidence() {
  loading.value = true
  error.value = ''
  try {
    const module = await import('@/domain/layer-gap-evidence')
    evidence.value = await module.loadGapEvidence(props.gap)
  } catch (loadError) {
    error.value = loadError instanceof Error ? loadError.message : '核对资源加载失败'
  } finally {
    loading.value = false
  }
}

function goRegisterMaterial() {
  saveDockerCreateDraft({
    层摘要: props.gap.digest,
    创建指令: props.gap.instruction || '',
    层体积: '',
    发布版本: props.gap.releaseVersion,
    备注: `由缺项 ${props.gap.id} 补录：${props.gap.layerName || '镜像层'}（${props.gap.deployCode} / ${props.gap.releaseVersion}）`,
  })
  void router.push('/docker')
}

async function submitResolve() {
  resolving.value = true
  actionMessage.value = ''
  try {
    const result = resolveGap(props.gap.id, { note: resolveNote.value, operator: '复核人员' })
    actionOk.value = result.ok
    actionMessage.value = result.message
    if (result.ok) {
      emit('changed')
      await loadEvidence()
    }
  } finally {
    resolving.value = false
  }
}

onMounted(loadEvidence)
</script>

<style scoped>
.evidence-panel {
  margin: 10px 0 4px;
  padding: 14px 16px;
  border: 1px dashed var(--border, #cfdbd5);
  border-radius: 10px;
  background: #fbfdfb;
}
.evidence-loading,
.evidence-error {
  padding: 18px 8px;
  font-size: 13px;
  color: var(--muted, #50665e);
  text-align: center;
}
.evidence-error .btn {
  margin-top: 8px;
}
.evidence-banner {
  border-radius: 8px;
  padding: 12px 14px;
  margin-bottom: 12px;
  border: 1px solid;
}
.evidence-banner h4 {
  margin: 0 0 6px;
  font-size: 15px;
}
.evidence-banner p {
  margin: 0;
  font-size: 13px;
  line-height: 1.7;
}
.evidence-no_record {
  background: #eef4ff;
  border-color: #b9ccf5;
  color: #1e3a8a;
}
.evidence-cross_release {
  background: #fef3c7;
  border-color: #e7c873;
  color: #7c4a03;
}
.evidence-same_release {
  background: #dcfce7;
  border-color: #9bd8b0;
  color: #14532d;
}
.evidence-resources-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 8px;
}
.evidence-resources-head h5 {
  margin: 0;
  font-size: 14px;
  color: #344e40;
}
.evidence-meta {
  font-size: 12px;
  color: var(--muted, #50665e);
}
.resource-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.resource-item {
  border: 1px solid var(--border, #cfdbd5);
  border-radius: 8px;
  background: #fff;
  padding: 10px 12px;
}
.resource-item[data-usable='false'] {
  border-color: #e6b4b0;
  background: #fff8f7;
}
.resource-head {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 6px;
}
.resource-cat {
  font-size: 11px;
  font-weight: 700;
  color: #175849;
  background: #e6ede7;
  border-radius: 999px;
  padding: 2px 8px;
  white-space: nowrap;
}
.resource-head strong {
  font-size: 13px;
  flex: 1;
  min-width: 160px;
}
.resource-lines {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 4px 16px;
  margin: 0;
}
.resource-line {
  display: flex;
  gap: 8px;
  font-size: 12px;
  line-height: 1.6;
  min-width: 0;
}
.resource-line dt {
  color: var(--muted, #50665e);
  flex: 0 0 76px;
}
.resource-line dd {
  margin: 0;
  color: #192e27;
  word-break: break-all;
}
.resource-reason {
  margin: 8px 0 0;
  font-size: 12px;
  line-height: 1.6;
  color: #50665e;
}
.resource-item[data-usable='false'] .resource-reason {
  color: #b42318;
  font-weight: 600;
}
.evidence-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 14px;
}
.resolve-note {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1 1 260px;
  font-size: 12px;
  color: var(--muted, #50665e);
}
.resolve-note input {
  flex: 1;
  min-width: 180px;
  border: 1px solid #9eafa4;
  border-radius: 6px;
  padding: 8px;
  font: inherit;
}
.resolved-banner {
  flex-basis: 100%;
  background: #dcfce7;
  color: #166534;
  border: 1px solid #9bd8b0;
  border-radius: 8px;
  padding: 10px 12px;
  font-size: 13px;
  line-height: 1.7;
}
.action-message {
  margin: 10px 0 0;
  font-size: 13px;
  line-height: 1.6;
}
.ok-text {
  color: #166534;
}
</style>
