<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { modelManager } from '../../core/pet-models/modelManager';
import { globalHeadTracker } from '../../core/motion/headTracker';

/**
 * 全模型回归自检浮层（?modelAudit=1 或 Ctrl+Shift+M 唤出）
 *
 * 目的：在「同一段鼠标输入」下逐个过模型，确认三类一致性：
 *   1. 每个模型拿到的 yaw 峰值相同（输入对齐，不是模型自己变了）
 *   2. 切模型瞬间无残留位移（由 CyberAnimePet 的 watch 归零保证）
 *   3. 有头层 / 无头层两类模型各自的幅度符合预期
 *
 * 注意：审计期间一律不写存储（setModel(id, false)），退出时恢复进入前的模型，
 * 中途崩溃也不会把你的常用模型改掉。
 */
const emit = defineEmits<{ (e: 'exit'): void }>();

const AUTO_MS = 6000;
const STIMULUS_DX = -120;
const STIMULUS_DY = 0;
const REACH_TOLERANCE = 0.15; // 峰值低于最高模型 0.15° 视为「输入没对齐」

const models = modelManager.models;
const trackState = globalHeadTracker.getState();

const auto = ref(true);
const peaks = ref<Record<string, number>>({});
let sampleTimer: number | undefined;
let stimulusRaf: number | undefined;
const countdown = ref(AUTO_MS);

const idx = computed(() =>
  Math.max(0, models.value.findIndex((m) => m.id === modelManager.currentModelId.value)),
);
const current = computed(() => modelManager.currentModel);
const hasHead = computed(() => !!current.value.headLayer && !!current.value.bodyLayer);
const maxPeak = computed(() => Math.max(0, ...Object.values(peaks.value)));

/** 切模型后等 watch 执行完 resetImmediate，下一帧注入固定 dx=-120, dy=0 激励 */
const injectStimulus = () => {
  if (stimulusRaf !== undefined) cancelAnimationFrame(stimulusRaf);
  stimulusRaf = requestAnimationFrame(() => {
    stimulusRaf = requestAnimationFrame(() => {
      stimulusRaf = undefined;
      globalHeadTracker.updateRelativePosition(STIMULUS_DX, STIMULUS_DY);
    });
  });
};

const go = (step: number) => {
  if (!models.value.length) return;
  const next = (idx.value + step + models.value.length) % models.value.length;
  modelManager.setModel(models.value[next].id, false);
  countdown.value = AUTO_MS;
  injectStimulus();
};

const sample = () => {
  const id = modelManager.currentModelId.value;
  if (!id) return;
  const y = Math.abs(trackState.headYaw);
  if (y > (peaks.value[id] ?? 0)) peaks.value = { ...peaks.value, [id]: y };
  if (auto.value) {
    countdown.value -= 100;
    if (countdown.value <= 0) go(1);
  }
};

const toggleAuto = () => {
  auto.value = !auto.value;
  countdown.value = AUTO_MS;
};

const fmt = (n: number, d = 2) => n.toFixed(d);

onMounted(() => {
  injectStimulus();
  sampleTimer = window.setInterval(sample, 100);
});

onUnmounted(() => {
  if (sampleTimer) clearInterval(sampleTimer);
  if (stimulusRaf !== undefined) cancelAnimationFrame(stimulusRaf);
});
</script>

<template>
  <div class="model-audit-overlay">
    <div class="audit-row audit-head">
      <span>MODEL AUDIT</span>
      <span class="audit-badge" :class="auto ? 'on' : 'off'">
        {{ auto ? `auto ${(countdown / 1000).toFixed(0)}s` : 'paused' }}
      </span>
    </div>

    <div class="audit-row">
      <span>进度</span>
      <span>{{ idx + 1 }} / {{ models.length }}</span>
    </div>
    <div class="audit-row">
      <span>模型</span>
      <span class="audit-strong">{{ current.id }}</span>
    </div>
    <div class="audit-row">
      <span>cell</span>
      <span>{{ current.cellWidth || 192 }}×{{ current.cellHeight || 208 }}</span>
    </div>
    <div class="audit-row">
      <span>头层</span>
      <span v-if="hasHead" class="audit-ok">有 · {{ current.headPivot || '默认' }}</span>
      <span v-else class="audit-dim">无（S1 整层降级）</span>
    </div>
    <div class="audit-row">
      <span>yaw / shift</span>
      <span>{{ fmt(trackState.headYaw) }}° · {{ fmt(trackState.headShiftX) }}, {{ fmt(trackState.headShiftY) }}</span>
    </div>

    <div class="audit-sep">各模型 |yaw| 峰值（固定 dx=-120, dy=0）</div>
    <div
      v-for="m in models"
      :key="m.id"
      class="audit-row audit-peak"
      :class="{ active: m.id === current.id }"
    >
      <span>{{ m.id }}</span>
      <span :class="{ 'audit-warn': peaks[m.id] !== undefined && maxPeak > 0 && peaks[m.id] < maxPeak - REACH_TOLERANCE }">
        {{ peaks[m.id] !== undefined ? fmt(peaks[m.id]) + '°' : '—' }}
      </span>
    </div>

    <div class="audit-row audit-btns">
      <button @click.stop="go(-1)">◀</button>
      <button @click.stop="toggleAuto">{{ auto ? '暂停' : '继续' }}</button>
      <button @click.stop="go(1)">▶</button>
      <button class="exit" @click.stop="emit('exit')">结束</button>
    </div>
    <div class="audit-hint">把光标停在宠物一侧 120px 处不要动，再按 ▶ 逐个看</div>
  </div>
</template>

<style scoped>
.model-audit-overlay {
  position: fixed;
  right: 6px;
  bottom: 6px;
  z-index: 9999;
  background: rgba(8, 13, 24, 0.92);
  border: 1px solid rgba(0, 243, 255, 0.45);
  border-radius: 6px;
  padding: 6px 8px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 10px;
  line-height: 1.5;
  color: #d8f3ff;
  width: 232px;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.45);
}

.audit-row {
  display: flex;
  justify-content: space-between;
  gap: 8px;
}

.audit-head {
  font-weight: 700;
  margin-bottom: 3px;
}

.audit-badge {
  padding: 0 4px;
  border-radius: 3px;
  font-size: 9px;
}
.audit-badge.on { background: rgba(16, 185, 129, 0.25); color: #34d399; }
.audit-badge.off { background: rgba(148, 163, 184, 0.2); color: #94a3b8; }

.audit-strong { color: #7ef0ff; font-weight: 700; }
.audit-ok { color: #34d399; }
.audit-dim { color: #94a3b8; }
.audit-warn { color: #fbbf24; }

.audit-sep {
  margin: 5px 0 2px;
  padding-top: 4px;
  border-top: 1px solid rgba(0, 243, 255, 0.2);
  color: #8ea9bd;
  font-size: 9px;
}

.audit-peak { opacity: 0.75; }
.audit-peak.active { opacity: 1; color: #7ef0ff; }

.audit-btns {
  margin-top: 6px;
  gap: 4px;
}

.audit-btns button {
  flex: 1;
  padding: 2px 0;
  font-family: inherit;
  font-size: 10px;
  color: #d8f3ff;
  background: rgba(0, 243, 255, 0.12);
  border: 1px solid rgba(0, 243, 255, 0.35);
  border-radius: 3px;
  cursor: pointer;
}

.audit-btns button:hover { background: rgba(0, 243, 255, 0.24); }
.audit-btns .exit { background: rgba(248, 113, 113, 0.18); border-color: rgba(248, 113, 113, 0.45); }

.audit-hint {
  margin-top: 4px;
  color: #8ea9bd;
  font-size: 9px;
}
</style>
