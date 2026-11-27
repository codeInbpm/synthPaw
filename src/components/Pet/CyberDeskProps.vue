<script setup lang="ts">
import { computed } from 'vue';
import type { PetState } from '../../core/state-machine/types';

const props = withDefaults(defineProps<{
  state: PetState;
  frame: number;
  enabled?: boolean;
}>(), {
  enabled: true,
});

// 是否处于键盘打字状态（独立触发键盘）
const isTyping = computed(() => props.enabled && props.state === 'typing');

// 是否处于鼠标操作状态（独立触发手边鼠标）
const isMouseActive = computed(() => props.enabled && (props.state === 'mouseMove' || props.state === 'mouseClick'));

// 是否处于鼠标点击按下
const isMouseDown = computed(() => props.state === 'mouseClick');
</script>

<template>
  <div class="cyber-desk-container">
    <!-- 1. 独立键盘单元：仅在打字（typing）时出现，出现在坐下/微蹲的模型身前正下方 -->
    <transition name="keyboard-slide">
      <div v-if="isTyping" class="keyboard-unit">
        <!-- 机械键盘道具 -->
        <div class="desk-keyboard">
          <svg viewBox="0 0 220 74" width="160" height="54" fill="none" class="keyboard-svg">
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

            <!-- 键帽第 2 排（敲击时交替亮起发光） -->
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
          </svg>
          <div class="kb-glow-burst"></div>
        </div>

        <!-- 键盘上方的交替敲打猫爪 -->
        <div class="cat-paws-typing">
          <div class="cat-paw paw-left" :class="{ 'paw-down': frame % 2 === 0, 'paw-up': frame % 2 === 1 }">
            <svg viewBox="0 0 40 44" width="28" height="32" fill="none">
              <ellipse cx="20" cy="22" rx="15" ry="13" fill="#3e2723" />
              <ellipse cx="20" cy="25" rx="6.5" ry="5" fill="#ffb6c1" />
              <circle cx="13" cy="16" r="2.4" fill="#ffb6c1" />
              <circle cx="20" cy="13" r="2.6" fill="#ffb6c1" />
              <circle cx="27" cy="16" r="2.4" fill="#ffb6c1" />
            </svg>
          </div>

          <div class="cat-paw paw-right" :class="{ 'paw-down': frame % 2 === 1, 'paw-up': frame % 2 === 0 }">
            <svg viewBox="0 0 40 44" width="28" height="32" fill="none">
              <ellipse cx="20" cy="22" rx="15" ry="13" fill="#3e2723" />
              <ellipse cx="20" cy="25" rx="6.5" ry="5" fill="#ffb6c1" />
              <circle cx="13" cy="16" r="2.4" fill="#ffb6c1" />
              <circle cx="20" cy="13" r="2.6" fill="#ffb6c1" />
              <circle cx="27" cy="16" r="2.4" fill="#ffb6c1" />
            </svg>
          </div>
        </div>
      </div>
    </transition>

    <!-- 2. 独立鼠标单元：仅在移动或点击鼠标（mouseMove/mouseClick）时出现，出现在模型的手边 -->
    <transition name="mouse-slide">
      <div 
        v-if="isMouseActive" 
        class="mouse-unit" 
        :class="{ 'mouse-pressed': isMouseDown, 'mouse-moving': state === 'mouseMove' }"
      >
        <!-- 手边鼠标道具 -->
        <div class="desk-mouse-box">
          <svg viewBox="0 0 40 60" width="30" height="45" fill="none" class="mouse-svg">
            <ellipse cx="20" cy="34" rx="16" ry="24" fill="#090d16" opacity="0.6" />
            <ellipse cx="20" cy="30" rx="15" ry="23" fill="#ffffff" stroke="#94a3b8" stroke-width="1.6" />
            <line x1="20" y1="8" x2="20" y2="28" stroke="#94a3b8" stroke-width="1.3" />
            <rect x="18" y="15" width="4" height="9" rx="2" fill="#f59e0b" stroke="#d97706" stroke-width="0.8" />
            <path v-if="isMouseDown" d="M7 16 Q20 10 20 28" stroke="#ff007f" stroke-width="2.5" stroke-linecap="round" fill="none" opacity="0.95" />
            <path v-else d="M6 25 Q20 30 34 25" stroke="#00f3ff" stroke-width="1.5" stroke-linecap="round" fill="none" opacity="0.8" />
          </svg>
          <span v-if="isMouseDown" class="mouse-click-ripple"></span>
        </div>

        <!-- 按在手边鼠标上的爪臂 -->
        <div class="paw-mouse-arm" :class="{ 'arm-press': isMouseDown }">
          <svg viewBox="0 0 50 70" width="42" height="60" fill="none">
            <path d="M38 0 C34 25 18 42 12 53 C9 58 11 64 17 66 C24 68 30 62 32 55 C35 44 45 20 48 0 Z" fill="#3e2723" opacity="0.95" />
            <ellipse cx="20" cy="56" rx="5" ry="4" fill="#ffb6c1" />
            <circle cx="15" cy="49" r="2" fill="#ffb6c1" />
            <circle cx="21" cy="47" r="2.2" fill="#ffb6c1" />
            <circle cx="26" cy="50" r="2" fill="#ffb6c1" />
          </svg>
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
  z-index: 45;
}

/* ================= 1. 独立机械键盘样式与过渡 ================= */
.keyboard-unit {
  position: absolute;
  /* 键盘出现在身前正下方，避开底部的 state-pill */
  bottom: 24px;
  left: 50%;
  transform: translateX(-50%);
  width: 170px;
  height: 60px;
  display: flex;
  justify-content: center;
  align-items: flex-end;
  transform-origin: center bottom;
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
  width: 160px;
  height: 54px;
  animation: kbJitter 0.1s infinite alternate;
  filter: drop-shadow(0 6px 14px rgba(0, 0, 0, 0.55));
}

@keyframes kbJitter {
  0% { transform: translateY(0); }
  100% { transform: translateY(0.8px); }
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

.cat-paws-typing {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
}

.cat-paw {
  position: absolute;
  bottom: 28px;
  transition: transform 0.08s cubic-bezier(0.2, 0.8, 0.2, 1);
  filter: drop-shadow(0 4px 6px rgba(0, 0, 0, 0.4));
}

.paw-left {
  left: 45px;
}

.paw-right {
  right: 45px;
}

.cat-paw.paw-down {
  transform: translateY(11px) scale(0.96);
}

.cat-paw.paw-up {
  transform: translateY(-4px) scale(1.02);
}

/* ================= 2. 独立手边鼠标样式与过渡 ================= */
.mouse-unit {
  position: absolute;
  /* 鼠标出现在模型左侧手边自然位置 */
  left: 18px;
  bottom: 28px;
  width: 44px;
  height: 60px;
  transform-origin: center bottom;
  filter: drop-shadow(0 4px 8px rgba(0, 0, 0, 0.45));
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
  width: 30px;
  height: 45px;
  transition: all 0.12s ease-out;
  transform-origin: center bottom;
}

.mouse-unit.mouse-pressed .desk-mouse-box {
  transform: scale(0.92) translateY(2px);
}

.mouse-unit.mouse-moving .desk-mouse-box {
  animation: mouseHandWiggle 0.22s infinite alternate ease-in-out;
}

@keyframes mouseHandWiggle {
  0% { transform: translate(0, 0) rotate(-3deg); }
  100% { transform: translate(2px, -2px) rotate(3deg); }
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

.paw-mouse-arm {
  position: absolute;
  left: 0px;
  bottom: 4px;
  transition: transform 0.1s ease;
  transform-origin: top right;
  pointer-events: none;
}

.paw-mouse-arm.arm-press {
  transform: translateY(3px) scale(0.96);
}
</style>
