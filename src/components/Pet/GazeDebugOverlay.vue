<script setup lang="ts">
import { computed } from 'vue';
import { globalHeadTracker } from '../../core/motion/headTracker';
import { modelManager } from '../../core/pet-models/modelManager';

const state = globalHeadTracker.getState();
const debug = globalHeadTracker.getDebugState();
const currentModel = computed(() => modelManager.currentModel);

const fmt = (n: number, digits = 2) => n.toFixed(digits);
</script>

<template>
  <div class="gaze-debug-overlay">
    <div class="dbg-row dbg-head">
      <span>GAZE DEBUG</span>
      <span :class="['dbg-badge', debug.isLoopRunning ? 'running' : 'stopped']">
        rAF {{ debug.isLoopRunning ? 'ON' : 'OFF' }} · {{ debug.fps }}fps
      </span>
    </div>
    <div class="dbg-row">
      <span>model</span>
      <span>{{ currentModel.id }} ({{ currentModel.cellWidth || 192 }}×{{ currentModel.cellHeight || 208 }})</span>
    </div>
    <div class="dbg-row">
      <span>phase</span>
      <span>{{ debug.attentionPhase }} (×{{ fmt(debug.attentionWeight, 2) }}) · fX {{ debug.facingX }}</span>
    </div>
    <div class="dbg-row">
      <span>sens</span>
      <span>{{ debug.sensitivity }} (×{{ fmt(debug.gain, 2) }}) · {{ debug.petState }} (×{{ fmt(debug.stateWeight, 1) }})</span>
    </div>
    <div class="dbg-row">
      <span>dx / dy</span>
      <span>{{ debug.lastDx }}, {{ debug.lastDy }}</span>
    </div>
    <div class="dbg-row">
      <span>yaw / shift</span>
      <span>{{ fmt(state.headYaw) }}° · {{ fmt(state.headShiftX) }}, {{ fmt(state.headShiftY) }}px</span>
    </div>
    <div class="dbg-row">
      <span>eye / dir</span>
      <span>{{ fmt(state.eyeOffsetX) }}, {{ fmt(state.eyeOffsetY) }}px · {{ currentModel.facing || 'front' }} / {{ state.facingX }}</span>
    </div>
    <div class="dbg-row">
      <span>weight</span>
      <span>dist {{ fmt(state.distanceWeight) }} · pivot 50% 45%</span>
    </div>
  </div>
</template>

<style scoped>
.gaze-debug-overlay {
  position: fixed;
  top: 6px;
  left: 6px;
  z-index: 9999;
  pointer-events: none;
  background: rgba(8, 13, 24, 0.9);
  border: 1px solid rgba(0, 243, 255, 0.45);
  border-radius: 6px;
  padding: 6px 8px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 10px;
  line-height: 1.45;
  color: #d8f3ff;
  min-width: 224px;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.45);
}

.dbg-row {
  display: flex;
  justify-content: space-between;
  gap: 8px;
}

.dbg-head {
  font-weight: 700;
  color: #00f3ff;
  border-bottom: 1px solid rgba(0, 243, 255, 0.2);
  padding-bottom: 3px;
  margin-bottom: 3px;
}

.dbg-badge {
  padding: 0 4px;
  border-radius: 3px;
  font-size: 9px;
}

.dbg-badge.running {
  background: rgba(16, 185, 129, 0.25);
  color: #34d399;
}

.dbg-badge.stopped {
  background: rgba(148, 163, 184, 0.2);
  color: #94a3b8;
}
</style>
