<script setup lang="ts">
import { computed } from 'vue';
import type { PetState } from '../../core/state-machine/types';
import { modelManager, resolveDeskMetrics } from '../../core/pet-models/modelManager';

const props = withDefaults(defineProps<{
  state: PetState;
  frame: number;
  enabled?: boolean;
}>(), {
  enabled: true,
});

// 道具怎么演由模型声明决定，代码不再猜「这个模型有没有手」
const rig = computed(() => modelManager.currentModel.inputRig ?? 'desk');

// 键盘宽高、鼠标位置、底边高度全部由 handLine + bodyWidth 推出来
const metrics = computed(() => resolveDeskMetrics(modelManager.currentModel));

// 点击鼠标时键盘也留在桌上：否则只剩一只鼠标孤零零飘在角色左边，更像贴图
const showKeyboard = computed(
  () => props.enabled && rig.value === 'desk' && (props.state === 'typing' || props.state === 'mouseClick'),
);

const isMouseActive = computed(
  () => props.enabled && props.state === 'mouseClick' && rig.value === 'desk',
);

const isMouseDown = computed(() => props.state === 'mouseClick');

// 敲击反馈：键盘上左右两颗键交替亮起，跟着动画帧走
const leftKeyLit = computed(() => props.state === 'typing' && props.frame % 2 === 0);
const rightKeyLit = computed(() => props.state === 'typing' && props.frame % 2 === 1);
</script>

<template>
  <div class="cyber-desk-container">
    <!-- 1. 机械键盘：顶边压在手沿线上，宽度跟角色上身走，左右两端正好垫在角色两只手下 -->
    <transition name="keyboard-slide">
      <div
        v-if="showKeyboard"
        class="keyboard-unit"
        :style="{ bottom: metrics.kbBottom, width: metrics.kbW + 'px', height: metrics.kbH + 'px' }"
      >
        <div class="desk-keyboard" :style="{ width: metrics.kbW + 'px', height: metrics.kbH + 'px' }">
          <svg
            viewBox="0 0 220 74"
            :width="metrics.kbW"
            :height="metrics.kbH"
            fill="none"
            class="keyboard-svg"
          >
            <defs>
              <linearGradient id="kbBaseGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stop-color="#1e293b" />
                <stop offset="100%" stop-color="#0f172a" />
              </linearGradient>
              <linearGradient id="kbRimGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stop-color="#475569" />
                <stop offset="50%" stop-color="#00f3ff" stop-opacity="0.8" />
                <stop offset="100%" stop-color="#475569" />
              </linearGradient>
            </defs>

            <!-- 键盘底座 -->
            <rect x="5" y="8" width="210" height="62" rx="7" fill="#090d16" />
            <rect x="5" y="5" width="210" height="62" rx="7" fill="url(#kbBaseGrad)" stroke="url(#kbRimGrad)" stroke-width="1.8" />

            <!-- 键帽第 1 排 -->
            <g class="kb-row kb-row-1" fill="#f8fafc" stroke="#cbd5e1" stroke-width="0.7">
              <rect x="12" y="11" width="12" height="8" rx="2" />
              <rect x="27" y="11" width="12" height="8" rx="2" />
              <rect x="42" y="11" width="12" height="8" rx="2" />
              <rect x="57" y="11" width="12" height="8" rx="2" />
              <rect x="72" y="11" width="12" height="8" rx="2" />
              <rect x="87" y="11" width="12" height="8" rx="2" />
              <rect x="102" y="11" width="12" height="8" rx="2" />
              <rect x="117" y="11" width="12" height="8" rx="2" />
              <rect x="132" y="11" width="12" height="8" rx="2" />
              <rect x="147" y="11" width="12" height="8" rx="2" />
              <rect x="162" y="11" width="12" height="8" rx="2" />
              <rect x="177" y="11" width="12" height="8" rx="2" />
              <rect x="192" y="11" width="16" height="8" rx="2" fill="#e2e8f0" />
            </g>

            <!-- 键帽第 2 排 -->
            <g class="kb-row kb-row-2" fill="#f8fafc" stroke="#cbd5e1" stroke-width="0.7">
              <rect x="12" y="22" width="16" height="9" rx="2" fill="#e2e8f0" />
              <rect x="31" y="22" width="12" height="9" rx="2" :fill="frame % 4 === 0 ? '#38bdf8' : '#f8fafc'" />
              <rect x="46" y="22" width="12" height="9" rx="2" />
              <rect x="61" y="22" width="12" height="9" rx="2" :fill="frame % 4 === 1 ? '#00f3ff' : '#f8fafc'" />
              <rect x="76" y="22" width="12" height="9" rx="2" />
              <rect x="91" y="22" width="12" height="9" rx="2" />
              <rect x="106" y="22" width="12" height="9" rx="2" />
              <rect x="121" y="22" width="12" height="9" rx="2" :fill="frame % 4 === 2 ? '#ff758c' : '#f8fafc'" />
              <rect x="136" y="22" width="12" height="9" rx="2" />
              <rect x="151" y="22" width="12" height="9" rx="2" :fill="frame % 4 === 3 ? '#a855f7' : '#f8fafc'" />
              <rect x="166" y="22" width="12" height="9" rx="2" />
              <rect x="181" y="22" width="12" height="9" rx="2" />
              <rect x="196" y="22" width="12" height="9" rx="2" fill="#e2e8f0" />
            </g>

            <!-- 键帽第 3 排 -->
            <g class="kb-row kb-row-3" fill="#f8fafc" stroke="#cbd5e1" stroke-width="0.7">
              <rect x="12" y="34" width="18" height="9" rx="2" fill="#e2e8f0" />
              <rect x="33" y="34" width="12" height="9" rx="2" />
              <rect x="48" y="34" width="12" height="9" rx="2" :fill="frame % 2 === 0 ? '#00f3ff' : '#f8fafc'" />
              <rect x="63" y="34" width="12" height="9" rx="2" />
              <rect x="78" y="34" width="12" height="9" rx="2" />
              <rect x="93" y="34" width="12" height="9" rx="2" />
              <rect x="108" y="34" width="12" height="9" rx="2" />
              <rect x="123" y="34" width="12" height="9" rx="2" :fill="frame % 2 === 1 ? '#ff007f' : '#f8fafc'" />
              <rect x="138" y="34" width="12" height="9" rx="2" />
              <rect x="153" y="34" width="12" height="9" rx="2" />
              <rect x="168" y="34" width="12" height="9" rx="2" />
              <rect x="183" y="34" width="25" height="9" rx="2" fill="#f59e0b" stroke="#d97706" />
            </g>

            <!-- 键帽第 4 排（空格行） -->
            <g class="kb-row kb-row-4" fill="#e2e8f0" stroke="#cbd5e1" stroke-width="0.7">
              <rect x="12" y="46" width="22" height="11" rx="2" fill="#f59e0b" stroke="#d97706" />
              <rect x="37" y="46" width="14" height="11" rx="2" />
              <rect x="54" y="46" width="14" height="11" rx="2" />
              <rect x="71" y="46" width="80" height="11" rx="2.5" fill="#f8fafc" stroke="#00f3ff" stroke-width="1.5" />
              <rect x="154" y="46" width="14" height="11" rx="2" />
              <rect x="171" y="46" width="14" height="11" rx="2" />
              <rect x="188" y="46" width="20" height="11" rx="2" />
            </g>

            <!-- 被按亮的键：左右交替（对应两只手的位置） -->
            <rect x="37" y="46" width="14" height="11" rx="2" fill="#00f3ff" :opacity="leftKeyLit ? 0.9 : 0.12" />
            <rect x="154" y="46" width="14" height="11" rx="2" fill="#00f3ff" :opacity="rightKeyLit ? 0.9 : 0.12" />
          </svg>
          <div class="kb-glow-burst"></div>
        </div>
      </div>
    </transition>

    <!-- 2. 鼠标：和键盘落在同一条台面线上，摆在键盘左端外侧 -->
    <transition name="mouse-slide">
      <div
        v-if="isMouseActive"
        class="mouse-unit"
        :class="{ 'mouse-pressed': isMouseDown }"
        :style="{
          left: metrics.mouseLeft,
          bottom: metrics.mouseBottom,
          width: metrics.mouseW + 'px',
          height: metrics.mouseH + 'px',
        }"
      >
        <div class="desk-mouse-box" :style="{ width: metrics.mouseW + 'px', height: metrics.mouseH + 'px' }">
          <svg viewBox="0 0 40 60" :width="metrics.mouseW" :height="metrics.mouseH" fill="none" class="mouse-svg">
            <ellipse cx="20" cy="34" rx="16" ry="24" fill="#090d16" opacity="0.6" />
            <ellipse cx="20" cy="30" rx="15" ry="23" fill="#ffffff" stroke="#94a3b8" stroke-width="1.6" />
            <line x1="20" y1="8" x2="20" y2="28" stroke="#94a3b8" stroke-width="1.3" />
            <rect x="18" y="15" width="4" height="9" rx="2" fill="#f59e0b" stroke="#d97706" stroke-width="0.8" />
            <path v-if="isMouseDown" d="M7 16 Q20 10 20 28" stroke="#ff007f" stroke-width="2.5" stroke-linecap="round" fill="none" opacity="0.95" />
            <path v-else d="M6 25 Q20 30 34 25" stroke="#00f3ff" stroke-width="1.5" stroke-linecap="round" fill="none" opacity="0.8" />
          </svg>
          <span v-if="isMouseDown" class="mouse-click-ripple"></span>
        </div>
      </div>
    </transition>
  </div>
</template>

<style scoped>
.cyber-desk-container {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  /* 高于角色（10）：键盘要挡住角色的前臂与小腿，才有前后关系 */
  z-index: 48;
}

/* ================= 1. 键盘 ================= */
.keyboard-unit {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  transform-origin: center bottom;
  display: flex;
  justify-content: center;
  align-items: flex-end;
}

.keyboard-slide-enter-active {
  transition: all 0.16s cubic-bezier(0.16, 1, 0.3, 1);
}
.keyboard-slide-leave-active {
  transition: all 0.2s ease-out;
}
.keyboard-slide-enter-from,
.keyboard-slide-leave-to {
  opacity: 0;
  transform: translateX(-50%) translateY(14px) scale(0.92);
}

.desk-keyboard {
  position: relative;
  /* 躺平在桌面上：后仰 46°，近边放大、远边收窄，才有「摆在身前」的纵深 */
  transform: perspective(200px) rotateX(46deg);
  transform-origin: center bottom;
  animation: kbJitter 0.1s infinite alternate;
  filter: drop-shadow(0 6px 10px rgba(0, 0, 0, 0.45));
}

@keyframes kbJitter {
  0% { transform: perspective(200px) rotateX(46deg) translateY(0); }
  100% { transform: perspective(200px) rotateX(46deg) translateY(0.7px); }
}

.kb-glow-burst {
  position: absolute;
  bottom: 0;
  left: 10%;
  width: 80%;
  height: 8px;
  background: radial-gradient(ellipse at center, rgba(0, 243, 255, 0.45) 0%, transparent 80%);
  filter: blur(4px);
  pointer-events: none;
}

/* 键盘接地阴影：和角色共用同一条台面线 */
.keyboard-unit::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  bottom: -4px;
  height: 10px;
  border-radius: 50%;
  background: radial-gradient(ellipse at center, rgba(15, 23, 42, 0.42) 0%, transparent 70%);
  filter: blur(3px);
  pointer-events: none;
}

/* ================= 2. 鼠标 ================= */
.mouse-unit {
  position: absolute;
  transform-origin: center bottom;
}

.mouse-slide-enter-active {
  transition: all 0.16s cubic-bezier(0.16, 1, 0.3, 1);
}
.mouse-slide-leave-active {
  transition: all 0.2s ease-out;
}
.mouse-slide-enter-from,
.mouse-slide-leave-to {
  opacity: 0;
  transform: translateY(12px) scale(0.85);
}

.desk-mouse-box {
  position: absolute;
  left: 0;
  bottom: 0;
  transition: all 0.12s ease-out;
  transform-origin: center bottom;
  transform: perspective(160px) rotateX(38deg);
  filter: drop-shadow(0 4px 8px rgba(0, 0, 0, 0.4));
}

.mouse-unit.mouse-pressed .desk-mouse-box {
  transform: perspective(160px) rotateX(38deg) scale(0.94) translateY(1px);
}

.mouse-click-ripple {
  position: absolute;
  top: 6px;
  left: 50%;
  transform: translateX(-50%);
  width: 16px;
  height: 16px;
  border: 1.5px solid #ff007f;
  border-radius: 50%;
  animation: ripplePop 0.35s ease-out forwards;
}

@keyframes ripplePop {
  0% { opacity: 0.95; transform: translateX(-50%) scale(0.5); }
  100% { opacity: 0; transform: translateX(-50%) scale(2.2); }
}
</style>
