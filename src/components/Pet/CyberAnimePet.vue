<script setup lang="ts">
import { computed, ref, watch, onMounted, onUnmounted } from 'vue';
import type { PetState } from '../../core/state-machine/types';
import { modelManager, resolveAnim } from '../../core/pet-models/modelManager';
import { globalHeadTracker } from '../../core/motion/headTracker';

const props = withDefaults(defineProps<{
  state: PetState;
  frame: number;
  customSpriteUrl?: string | null;
  cpuUsage?: number;
  memUsage?: number;
  isOverload?: boolean;
  isHot?: boolean;
}>(), {
  cpuUsage: 0,
  memUsage: 0,
  isOverload: false,
  isHot: false,
});

// 当前模型
const currentModel = computed(() => modelManager.currentModel);
const currentAccessory = computed(() => modelManager.currentAccessory);
const cellWidth = computed(() => currentModel.value.cellWidth || 192);
const cellHeight = computed(() => currentModel.value.cellHeight || 208);

// Codex 动画帧播放器
const codexFrame = ref(0);
let codexTimer: number | null = null;

// 按模型配置解析当前状态该播哪一行与多少帧（打字/点击不再借用走路与跳跃行）
const currentCodexAnim = computed(() => resolveAnim(currentModel.value, props.state));

const startCodexLoop = () => {
  if (codexTimer) clearInterval(codexTimer);
  codexFrame.value = 0;
  const duration = currentCodexAnim.value.frameDurationMs || 160;
  codexTimer = window.setInterval(() => {
    const frames = currentCodexAnim.value.frames || 6;
    codexFrame.value = (codexFrame.value + 1) % frames;
  }, duration);
};

watch(() => props.state, (nextState) => {
  globalHeadTracker.setPetState(nextState);
  startCodexLoop();
}, { immediate: true });

watch(() => currentModel.value.id, () => {
  // 切模型瞬间归零，防止携带上一个模型的残留位移
  globalHeadTracker.resetImmediate();
  startCodexLoop();
});

onMounted(() => {
  startCodexLoop();
});

onUnmounted(() => {
  if (codexTimer) clearInterval(codexTimer);
});

// 身体起伏位移
const bodyBobY = computed(() => {
  if (props.state === 'sick') {
    return (props.frame % 2 === 0) ? 2 : 4;
  }
  if (props.state === 'walk') {
    return (props.frame % 2 === 0) ? -4 : 2;
  }
  if (props.state === 'happy') {
    return (props.frame % 2 === 0) ? -5 : 0;
  }
  if (props.state === 'drag') {
    return (props.frame % 2 === 0) ? -2 : 4;
  }
  if (props.state === 'typing') {
    return (props.frame % 2 === 0) ? -3 : 1;
  }
  if (props.state === 'mouseClick') {
    return (props.frame % 2 === 0) ? 2 : -1;
  }
  return (props.frame % 2 === 0) ? -2 : 1;
});

// ==================== 头部/视线追踪（抑制表与错时序均集中于 HeadTracker） ====================
const tracker = globalHeadTracker.getState();

// 无头层模型的整层轴心：颈部偏上，倾斜读作「扭身」而不是「要倒」
const BODY_PIVOT_ORIGIN = '50% 45%';

// 有独立头层时：身体分担 65%，头层额外叠 45%（合计 1.1× 约 ±17.6°；头相对身体仅 ±7.2°，稳在颈口补底安全区内不断裂）
const BODY_YAW_GAIN_WITH_HEAD = 0.65;
const HEAD_YAW_EXTRA = 0.45;

// 头层只在直立姿态生效：躺下/跳跃的帧里脖子位置完全不同，固定头层会切错
const HEAD_LAYER_STATES: PetState[] = ['idle', 'bored', 'speak', 'walk', 'typing'];

const headPivotOrigin = computed(() => currentModel.value.headPivot || '50% 49%');

// 图集必须能被 cell 整除：v2 图集（不同列数/行高）若 cell 配置没同步，背景定位会静默把角色
// 横切一半，而这类错误在 11 个模型里靠肉眼逐个看是发现不了的 —— 加载期直接判并降级。
const sheetMisaligned = ref(false);
let probeToken = 0;

const probeSheet = () => {
  const m = currentModel.value;
  const src = m.spritesheet;
  const cw = cellWidth.value;
  const ch = cellHeight.value;
  sheetMisaligned.value = false;
  if (!src || cw <= 0 || ch <= 0) return;

  const token = ++probeToken;
  const img = new Image();
  img.onload = () => {
    if (token !== probeToken) return;
    const bad = img.naturalWidth % cw !== 0 || img.naturalHeight % ch !== 0;
    if (bad) {
      console.warn(
        `[Pet] 图集与 cell 不整除：${m.id} 图集 ${img.naturalWidth}×${img.naturalHeight}，` +
        `cell ${cw}×${ch}。已关闭该模型的头层，请核对 index.json 的 cellWidth / cellHeight。`,
      );
    }
    sheetMisaligned.value = bad;
  };
  img.src = src;
};

watch(() => [currentModel.value.id, cellWidth.value, cellHeight.value], probeSheet, { immediate: true });

const hasHeadLayer = computed(() => {
  const m = currentModel.value;
  return !!m.headLayer && !!m.bodyLayer && !sheetMisaligned.value && HEAD_LAYER_STATES.includes(props.state);
});

const hasEyesLayer = computed(() => {
  const m = currentModel.value;
  if (!m.eyesLayer || sheetMisaligned.value) return false;
  return hasHeadLayer.value || !!m.noEyesBaseLayer;
});

/** 底层精灵图：有头层用挖空身体图；无头层但有眼层用无损去眼底图；否则用原图 */
const baseSpriteSrc = computed(() => {
  const m = currentModel.value;
  if (hasHeadLayer.value && m.bodyLayer) return m.bodyLayer;
  if (hasEyesLayer.value && m.noEyesBaseLayer) return m.noEyesBaseLayer;
  return m.spritesheet;
});

/**
 * 结合模型原图默认朝向（facing）与鼠标期望朝向（tracker.facingX）计算水平翻面：
 * - facing='left' （原图朝左）：鼠标在右(+1) 才翻面(-1)
 * - facing='right'（原图朝右）：鼠标在左(-1) 才翻面(-1)
 * - facing='front'（原图纯正）：不翻面(+1)，避免发饰/小幽灵左右瞬移
 */
const renderFlipX = computed<1 | -1>(() => {
  const facing = currentModel.value.facing || 'front';
  const lookDir = tracker.facingX;
  if (facing === 'left') return lookDir === 1 ? -1 : 1;
  if (facing === 'right') return lookDir === -1 ? -1 : 1;
  return 1;
});

/** 模型级转头阻尼：头层是大片白/浅色的模型转太狠会糊成一团，用 yawGain 压小 */
const modelYawGain = computed(() => currentModel.value.yawGain ?? 1);

/** 身体层（平移 -> 旋转 -> 水平翻面，保证位移与倾斜始终严格朝向鼠标） */
const bodyGazeTransform = computed(() => {
  const gain = hasHeadLayer.value ? BODY_YAW_GAIN_WITH_HEAD : 1;
  const yaw = tracker.headYaw * gain * modelYawGain.value;
  return `translate(${tracker.headShiftX}px, ${tracker.headShiftY}px) rotate(${yaw}deg) scaleX(${renderFlipX.value})`;
});

/** 头部层在身体镜像坐标系之上再叠的额外旋转（乘以 renderFlipX 抵消父层 scaleX(-1) 镜像反转） */
const headGazeTransform = computed(
  () => `rotate(${tracker.headYaw * HEAD_YAW_EXTRA * modelYawGain.value * renderFlipX.value}deg)`,
);

/** 动态眼球层：有头层时随头同步旋转再叠眼球偏移；无头层时直接叠在整层之上指向鼠标 */
const eyesGazeTransform = computed(() => {
  const flip = renderFlipX.value;
  const eyeTx = `translate(${tracker.eyeOffsetX * flip}px, ${tracker.eyeOffsetY}px)`;
  if (hasHeadLayer.value) {
    return `rotate(${tracker.headYaw * HEAD_YAW_EXTRA * modelYawGain.value * flip}deg) ${eyeTx}`;
  }
  return eyeTx;
});
</script>

<template>
  <div class="cyber-anime-pet" :class="[state, { 'is-overload': isOverload, 'is-hot': isHot }]">
    <!-- 1. 如果用户自定义了外部本地立绘贴图，优先显示自定义渲染模式 -->
    <div v-if="customSpriteUrl" class="custom-sprite-view" :class="{ 'sprite-overload': isOverload, 'sprite-hot': isHot && !isOverload }">
      <div 
        class="custom-avatar-wrapper" 
        :style="{ 
          transform: `translateY(${bodyBobY}px) ${bodyGazeTransform}`,
          transformOrigin: BODY_PIVOT_ORIGIN
        }"
      >
        <img :src="customSpriteUrl" alt="Custom Pet Sprite" class="custom-sprite-img" />
        
        <!-- 全局配件挂件 -->
        <div v-if="currentAccessory.id !== 'none'" class="accessory-layer">
          <span v-if="currentAccessory.id === 'halo'" class="acc-halo">😇</span>
          <span v-if="currentAccessory.id === 'glasses'" class="acc-glasses">🕶️</span>
          <span v-if="currentAccessory.id === 'cat-ears'" class="acc-cat-ears">🎧</span>
          <span v-if="currentAccessory.id === 'basketball'" class="acc-basketball">🏀</span>
          <span v-if="currentAccessory.id === 'ribbon'" class="acc-ribbon">🎀</span>
        </div>
      </div>
      
      <!-- 自定义模式下的头顶蒸汽与流汗挂件 -->
      <div v-if="isHot || isOverload" class="overheat-steam custom-steam">
        <span class="steam-puff sp1" :class="{ overload: isOverload }">♨</span>
        <span class="steam-puff sp2" :class="{ overload: isOverload }">~</span>
        <span class="steam-puff sp3" :class="{ overload: isOverload }">♨</span>
      </div>

      <div v-if="isHot || isOverload" class="sweat-container custom-sweat">
        <div class="sweat-drop" :class="{ heavy: isOverload }">
          <svg viewBox="0 0 16 24" width="14" height="20" fill="none">
            <path d="M8 1 C8 1 2 9 2 15 C2 19 4.7 22 8 22 C11.3 22 14 19 14 15 C14 9 8 1 8 1 Z" fill="#70d6ff" opacity="0.9" stroke="#ffffff" stroke-width="1" />
            <ellipse cx="6" cy="14" rx="1.5" ry="3" fill="#ffffff" opacity="0.8" />
          </svg>
        </div>
      </div>
    </div>

    <!-- 2. 如果选中的是 Codex 模型（波奇酱、坤坤、Dimo、雷姆、耿鬼、Atri等） -->
    <div 
      v-else-if="currentModel.spritesheet" 
      class="codex-model-view" 
      :style="{ 
        '--cell-w': `${cellWidth}px`,
        '--cell-h': `${cellHeight}px`,
        transform: `translateY(${bodyBobY}px)`,
        transition: 'transform 0.15s ease-out'
      }"
    >
      <!-- 背后赛博微光 -->
      <div 
        class="back-aura" 
        :class="{ 
          'happy-aura': state === 'happy' && !isOverload, 
          'sleep-aura': state === 'sleep' && !isOverload,
          'overload-aura': isOverload,
          'hot-aura': isHot && !isOverload
        }"
      ></div>

      <!-- 统一视线变换层（身体层 + 头部层共用一次位移，头层再叠一次额外旋转） -->
      <div
        class="gaze-layer"
        :style="{
          transform: bodyGazeTransform,
          /* 有头层时必须和头层绕同一轴心：两个轴心不同的话，挖空的洞会被身体带偏，
             转头时头与洞错开，浅色脖颈会和身体糊成一条「被拉长的脸」 */
          transformOrigin: hasHeadLayer ? headPivotOrigin : BODY_PIVOT_ORIGIN
        }"
      >
        <div 
          class="codex-sprite-sheet"
          :style="{
            backgroundImage: `url(${baseSpriteSrc})`,
            backgroundPosition: `-${codexFrame * cellWidth}px -${currentCodexAnim.row * cellHeight}px`
          }"
        ></div>

        <!-- 头部图层：绕颈部轴心独立旋转，做出真正的转头 -->
        <div
          v-if="hasHeadLayer"
          class="codex-sprite-sheet codex-head-sheet"
          :style="{
            backgroundImage: `url(${currentModel.headLayer})`,
            backgroundPosition: `-${codexFrame * cellWidth}px -${currentCodexAnim.row * cellHeight}px`,
            transform: headGazeTransform,
            transformOrigin: headPivotOrigin
          }"
        ></div>

        <!-- 动态眼球图层：叠在头层之上，随鼠标实时移动实现眼神专注 -->
        <div
          v-if="hasEyesLayer"
          class="codex-sprite-sheet codex-head-sheet codex-eyes-sheet"
          :style="{
            backgroundImage: `url(${currentModel.eyesLayer})`,
            backgroundPosition: `-${codexFrame * cellWidth}px -${currentCodexAnim.row * cellHeight}px`,
            transform: eyesGazeTransform,
            transformOrigin: headPivotOrigin
          }"
        ></div>

        <!-- 全局配件挂件（跟随头部，戴在头上才不脱节） -->
        <div
          v-if="currentAccessory.id !== 'none'"
          class="accessory-layer codex-acc"
          :style="hasHeadLayer ? { transform: headGazeTransform, transformOrigin: headPivotOrigin } : undefined"
        >
          <span v-if="currentAccessory.id === 'halo'" class="acc-halo">😇</span>
          <span v-if="currentAccessory.id === 'glasses'" class="acc-glasses">🕶️</span>
          <span v-if="currentAccessory.id === 'cat-ears'" class="acc-cat-ears">🎧</span>
          <span v-if="currentAccessory.id === 'basketball'" class="acc-basketball">🏀</span>
          <span v-if="currentAccessory.id === 'ribbon'" class="acc-ribbon">🎀</span>
        </div>
      </div>

      <!-- 算力发热/过载：头顶散热蒸汽特效 -->
      <div v-if="isHot || isOverload" class="overheat-steam">
        <span class="steam-puff sp1" :class="{ overload: isOverload }">♨</span>
        <span class="steam-puff sp2" :class="{ overload: isOverload }">~</span>
        <span class="steam-puff sp3" :class="{ overload: isOverload }">♨</span>
      </div>

      <!-- 算力发热/过载：额角滑落动态汗滴 -->
      <div v-if="isHot || isOverload" class="sweat-container codex-sweat">
        <div class="sweat-drop" :class="{ heavy: isOverload }">
          <svg viewBox="0 0 16 24" width="13" height="19" fill="none">
            <path d="M8 1 C8 1 2 9 2 15 C2 19 4.7 22 8 22 C11.3 22 14 19 14 15 C14 9 8 1 8 1 Z" fill="#70d6ff" opacity="0.9" stroke="#ffffff" stroke-width="1" />
            <ellipse cx="6" cy="14" rx="1.5" ry="3" fill="#ffffff" opacity="0.85" />
          </svg>
        </div>
      </div>

      <!-- 睡眠特效：Zzz 数据流气泡 -->
      <div v-if="state === 'sleep' && !isOverload" class="sleep-zzz">
        <span class="z-char z1">Z</span>
        <span class="z-char z2">z</span>
        <span class="z-char z3">_</span>
      </div>

      <!-- 开心特效：浮动爱心/霓虹粒子 -->
      <div v-if="state === 'happy' && !isOverload" class="happy-hearts">
        <span class="neon-heart h1">♥</span>
        <span class="neon-heart h2">✦</span>
      </div>

      <!-- 说话特效：头顶微型数字音频电波 -->
      <div v-if="state === 'speak' && !isOverload" class="voice-waves">
        <span class="wave-bar wb1"></span>
        <span class="wave-bar wb2"></span>
        <span class="wave-bar wb3"></span>
        <span class="wave-bar wb4"></span>
      </div>
    </div>

  </div>
</template>

<style scoped>
.cyber-anime-pet {
  position: relative;
  /* 低于桌面道具层（键盘/鼠标 z-index 48），否则键盘会被身体挡住 */
  z-index: 10;
  width: 220px;
  height: 250px;
  display: flex;
  align-items: center;
  justify-content: center;
  user-select: none;
}

.cyber-anime-pet.sick {
  animation: sick-shiver 2.4s infinite ease-in-out;
}

@keyframes sick-shiver {
  0%, 100% {
    transform: translateY(0) rotate(0deg);
    filter: drop-shadow(0 0 8px rgba(239, 68, 68, 0.45));
  }
  25% {
    transform: translateY(1.5px) rotate(-1deg);
  }
  50% {
    transform: translateY(0.5px) rotate(0.8deg);
    filter: drop-shadow(0 0 14px rgba(239, 68, 68, 0.75));
  }
  75% {
    transform: translateY(2px) rotate(-0.5deg);
  }
}

.sweat-drop {
  animation: sweat-anim 1.8s infinite;
}

@keyframes sweat-anim {
  0% { transform: translateY(0); opacity: 0; }
  25% { opacity: 0.95; }
  100% { transform: translateY(10px); opacity: 0; }
}

/* 1. Codex 像素模型图层 */
.codex-model-view {
  position: relative;
  width: var(--cell-w, 192px);
  height: var(--cell-h, 208px);
  display: flex;
  align-items: center;
  justify-content: center;
  transition: transform 0.15s ease-out;
}

.gaze-layer {
  position: relative;
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
}

.codex-sprite-sheet {
  width: var(--cell-w, 192px);
  height: var(--cell-h, 208px);
  background-repeat: no-repeat;
  image-rendering: pixelated;
  image-rendering: crisp-edges;
  filter: drop-shadow(0 4px 12px rgba(0, 0, 0, 0.4));
}

/* 头部图层：叠在挖空的身体层上，绕颈部轴心独立旋转 */
.codex-head-sheet {
  position: absolute;
  /* 必须 margin:auto 居中，不能只写 inset:0 —— 那样元素会被拉满 220×250 的舞台，
     视口超出当前 cell，把相邻帧的头/眼睛也框进来，表现为「脸被拉长、眼睛变两个圈」 */
  inset: 0;
  margin: auto;
  pointer-events: none;
  /* 旋转必然重采样，这里用平滑插值，避免 nearest 旋转产生的锯齿阶梯 */
  image-rendering: auto;
  filter: none;
  will-change: transform;
}

/* 2. 本地自定义立绘图层 */
.custom-sprite-view {
  position: relative;
  width: 220px;
  height: 250px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.custom-avatar-wrapper {
  position: relative;
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
}

.custom-sprite-img {
  max-width: 190px;
  max-height: 220px;
  object-fit: contain;
  border-radius: 12px;
  filter: drop-shadow(0 0 16px rgba(0, 243, 255, 0.45));
}

/* 3. 配件挂件层 */
.accessory-layer {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  z-index: 20;
}

.acc-halo {
  position: absolute;
  top: -12px;
  left: 50%;
  transform: translateX(-50%);
  font-size: 28px;
  filter: drop-shadow(0 0 10px #ffd700);
  animation: floatHalo 2s ease-in-out infinite alternate;
}

.acc-glasses {
  position: absolute;
  top: 65px;
  left: 50%;
  transform: translateX(-50%);
  font-size: 26px;
  filter: drop-shadow(0 2px 5px rgba(0,0,0,0.7));
}

.acc-cat-ears {
  position: absolute;
  top: 25px;
  left: 50%;
  transform: translateX(-50%);
  font-size: 32px;
  filter: drop-shadow(0 0 8px #ff4081);
}

.acc-basketball {
  position: absolute;
  bottom: 30px;
  right: 15px;
  font-size: 24px;
  filter: drop-shadow(0 2px 6px rgba(0,0,0,0.6));
  animation: bounceBall 0.8s ease-in-out infinite alternate;
}

.acc-ribbon {
  position: absolute;
  top: 35px;
  right: 40px;
  font-size: 24px;
  filter: drop-shadow(0 0 6px #ff007f);
}

@keyframes floatHalo {
  from { transform: translateX(-50%) translateY(0); }
  to { transform: translateX(-50%) translateY(-6px); }
}

@keyframes bounceBall {
  from { transform: translateY(0); }
  to { transform: translateY(-8px); }
}

/* 背后环形赛博光圈 */
.back-aura {
  position: absolute;
  width: 160px;
  height: 160px;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(0, 243, 255, 0.22) 0%, rgba(255, 0, 127, 0.12) 60%, transparent 80%);
  filter: blur(14px);
  z-index: -1;
  transition: all 0.5s ease;
}

.happy-aura {
  background: radial-gradient(circle, rgba(255, 0, 127, 0.35) 0%, rgba(255, 230, 0, 0.2) 65%, transparent 80%);
  transform: scale(1.15);
}

.sleep-aura {
  background: radial-gradient(circle, rgba(75, 0, 130, 0.25) 0%, rgba(0, 243, 255, 0.08) 60%, transparent 80%);
  transform: scale(0.9);
}

.overload-aura {
  background: radial-gradient(circle, rgba(255, 34, 0, 0.45) 0%, rgba(255, 120, 0, 0.25) 60%, transparent 80%);
  animation: pulseOverloadAura 0.8s ease-in-out infinite alternate;
}

.hot-aura {
  background: radial-gradient(circle, rgba(255, 136, 0, 0.35) 0%, rgba(255, 68, 0, 0.18) 60%, transparent 80%);
}

@keyframes pulseOverloadAura {
  from { transform: scale(1.0); opacity: 0.8; }
  to { transform: scale(1.25); opacity: 1; }
}

/* 算力发热/过载蒸汽 */
.overheat-steam {
  position: absolute;
  top: -8px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  gap: 12px;
  pointer-events: none;
  z-index: 15;
}

.steam-puff {
  color: #ff9900;
  font-size: 16px;
  font-weight: bold;
  opacity: 0;
  animation: riseSteam 1.6s ease-out infinite;
}

.steam-puff.overload {
  color: #ff2200;
  font-size: 19px;
  text-shadow: 0 0 6px #ff2200;
}

.sp1 { animation-delay: 0s; }
.sp2 { animation-delay: 0.5s; font-size: 20px; }
.sp3 { animation-delay: 1.0s; }

@keyframes riseSteam {
  0% { transform: translateY(4px) scale(0.7); opacity: 0; }
  30% { opacity: 0.85; }
  100% { transform: translateY(-24px) scale(1.3); opacity: 0; }
}

/* 额角流汗 */
.sweat-container {
  position: absolute;
  top: 50px;
  right: 48px;
  pointer-events: none;
  z-index: 16;
}

.sweat-container.codex-sweat {
  top: 40px;
  right: 35px;
}

.sweat-drop {
  animation: sweatDrop 1.8s ease-in infinite;
}

.sweat-drop.heavy {
  animation: sweatDrop 1.0s ease-in infinite;
}

@keyframes sweatDrop {
  0% { transform: translateY(-4px) scale(0.6); opacity: 0; }
  25% { opacity: 1; transform: translateY(0) scale(1); }
  85% { opacity: 0.9; transform: translateY(12px) scale(1.1); }
  100% { transform: translateY(18px) scale(0.4); opacity: 0; }
}

/* 状态特效挂件 */
.sleep-zzz {
  position: absolute;
  top: 20px;
  right: 30px;
  display: flex;
  flex-direction: column;
  pointer-events: none;
  z-index: 15;
}

.z-char {
  color: #00f3ff;
  font-weight: bold;
  font-family: monospace;
  text-shadow: 0 0 6px #00f3ff;
  opacity: 0;
  animation: floatZ 2.4s ease-out infinite;
}

.z1 { font-size: 16px; animation-delay: 0s; }
.z2 { font-size: 12px; animation-delay: 0.8s; margin-left: 8px; }
.z3 { font-size: 9px; animation-delay: 1.6s; margin-left: 14px; }

@keyframes floatZ {
  0% { transform: translate(0, 0) scale(0.8); opacity: 0; }
  40% { opacity: 0.9; }
  100% { transform: translate(14px, -24px) scale(1.2); opacity: 0; }
}

.happy-hearts {
  position: absolute;
  top: 25px;
  display: flex;
  gap: 70px;
  pointer-events: none;
  z-index: 15;
}

.neon-heart {
  color: #ff007f;
  text-shadow: 0 0 8px #ff007f;
  animation: floatHeart 1.5s ease-in-out infinite alternate;
}

.h1 { font-size: 16px; animation-delay: 0.2s; }
.h2 { font-size: 14px; animation-delay: 0.7s; color: #00f3ff; text-shadow: 0 0 8px #00f3ff; }

@keyframes floatHeart {
  from { transform: translateY(0) scale(1); }
  to { transform: translateY(-8px) scale(1.15); }
}

.voice-waves {
  position: absolute;
  top: 15px;
  display: flex;
  align-items: center;
  gap: 3px;
  height: 18px;
  pointer-events: none;
  z-index: 15;
}

.wave-bar {
  width: 3px;
  background: #00f3ff;
  border-radius: 2px;
  box-shadow: 0 0 6px #00f3ff;
  animation: waveBounce 0.6s ease-in-out infinite alternate;
}

.wb1 { height: 6px; animation-delay: 0.1s; }
.wb2 { height: 14px; animation-delay: 0.3s; }
.wb3 { height: 18px; animation-delay: 0.2s; }
.wb4 { height: 8px; animation-delay: 0.4s; }

@keyframes waveBounce {
  from { height: 4px; }
  to { height: 18px; }
}

.glow-core {
  box-shadow: 0 0 8px #00f3ff;
}

.glow-dot {
  filter: drop-shadow(0 0 4px #00f3ff);
}

.spin-spiral {
  animation: spin 1.5s linear infinite;
  transform-origin: center;
}

@keyframes spin {
  100% { transform: rotate(360deg); }
}

/* ================= 打字/点击姿态 =================
   旧做法用 scale(0.96,0.93) 把走路的站姿硬压成「坐着」，实际看起来是整个人被压扁，
   而且它靠 !important 抢掉行内 transform。现在打字/点击各自播放模型自己的姿态行，
   位移由 bodyBobY 行内控制（typing -3/1px、mouseClick 2/-1px），这里不再做任何压缩。 */

</style>
