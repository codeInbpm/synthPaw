<script setup lang="ts">
import { computed, ref, watch, onMounted, onUnmounted } from 'vue';
import type { PetState } from '../../core/state-machine/types';
import { modelManager, CODEX_ANIMATION_MAP } from '../../core/pet-models/modelManager';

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
const currentOutfit = computed(() => modelManager.currentOutfit);
const currentAccessory = computed(() => modelManager.currentAccessory);
const isCodexModel = computed(() => currentModel.value.kind === 'codex');

// Codex 动画帧播放器
const codexFrame = ref(0);
let codexTimer: number | null = null;

// 根据当前 state 获取当前行与帧数
const currentCodexAnim = computed(() => {
  return CODEX_ANIMATION_MAP[props.state] || CODEX_ANIMATION_MAP.idle;
});

const startCodexLoop = () => {
  if (codexTimer) clearInterval(codexTimer);
  codexFrame.value = 0;
  const duration = currentCodexAnim.value.frameDurationMs || 160;
  codexTimer = window.setInterval(() => {
    const frames = currentCodexAnim.value.frames || 6;
    codexFrame.value = (codexFrame.value + 1) % frames;
  }, duration);
};

watch(() => props.state, () => {
  startCodexLoop();
});

watch(() => currentModel.value.id, () => {
  if (isCodexModel.value) {
    startCodexLoop();
  }
});

onMounted(() => {
  if (isCodexModel.value) {
    startCodexLoop();
  }
});

onUnmounted(() => {
  if (codexTimer) clearInterval(codexTimer);
});

// 根据当前帧计算微妙的动画浮动与摆动位移
const eyeBlink = computed(() => {
  if (props.state === 'idle' && props.frame === 2) return true;
  return false;
});

// 耳朵摆动角度
const earTilt = computed(() => {
  if (props.state === 'sick') {
    return props.frame % 2 === 0 ? -10 : -8;
  }
  if (props.state === 'happy') {
    return props.frame % 2 === 0 ? 8 : -6;
  }
  if (props.state === 'walk') {
    return props.frame % 2 === 0 ? 3 : -3;
  }
  if (props.state === 'drag') {
    return props.frame % 2 === 0 ? 12 : -12;
  }
  return props.frame % 2 === 0 ? 2 : 0;
});

// 尾巴摆动路径
const tailSwing = computed(() => {
  if (props.state === 'sick') {
    return 'rotate(-25deg)';
  }
  if (props.state === 'happy') {
    return (props.frame % 2 === 0) ? 'rotate(18deg)' : 'rotate(-12deg)';
  }
  if (props.state === 'walk') {
    return (props.frame % 2 === 0) ? 'rotate(10deg)' : 'rotate(-8deg)';
  }
  if (props.state === 'drag') {
    return (props.frame % 2 === 0) ? 'rotate(25deg)' : 'rotate(-20deg)';
  }
  return (props.frame % 2 === 0) ? 'rotate(5deg)' : 'rotate(-3deg)';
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
  return (props.frame % 2 === 0) ? -2 : 1;
});
</script>

<template>
  <div class="cyber-anime-pet" :class="[state, { 'is-overload': isOverload, 'is-hot': isHot }]">
    <!-- 1. 如果用户自定义了外部本地立绘贴图，优先显示自定义渲染模式 -->
    <div v-if="customSpriteUrl" class="custom-sprite-view" :class="{ 'sprite-overload': isOverload, 'sprite-hot': isHot && !isOverload }">
      <div class="custom-avatar-wrapper" :style="{ transform: `translateY(${bodyBobY}px)` }">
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
    <div v-else-if="isCodexModel && currentModel.spritesheet" class="codex-model-view" :style="{ transform: `translateY(${bodyBobY}px)` }">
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

      <!-- Codex 像素精灵图层 -->
      <div 
        class="codex-sprite-sheet"
        :style="{
          backgroundImage: `url(${currentModel.spritesheet})`,
          backgroundPosition: `-${codexFrame * 192}px -${currentCodexAnim.row * 208}px`,
        }"
      ></div>

      <!-- 全局配件挂件 -->
      <div v-if="currentAccessory.id !== 'none'" class="accessory-layer codex-acc">
        <span v-if="currentAccessory.id === 'halo'" class="acc-halo">😇</span>
        <span v-if="currentAccessory.id === 'glasses'" class="acc-glasses">🕶️</span>
        <span v-if="currentAccessory.id === 'cat-ears'" class="acc-cat-ears">🎧</span>
        <span v-if="currentAccessory.id === 'basketball'" class="acc-basketball">🏀</span>
        <span v-if="currentAccessory.id === 'ribbon'" class="acc-ribbon">🎀</span>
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

    <!-- 3. 默认：原创二次元赛博猫耳少女（高颜值纸片人萌系风格，支持 4 套衣服切换） -->
    <div v-else class="anime-model-wrapper" :class="[currentOutfit.suitClass]" :style="{ transform: `translateY(${bodyBobY}px)` }">
      <!-- 背后赛博霓虹微光 -->
      <div 
        class="back-aura" 
        :class="{ 
          'happy-aura': state === 'happy' && !isOverload, 
          'sleep-aura': state === 'sleep' && !isOverload,
          'overload-aura': isOverload,
          'hot-aura': isHot && !isOverload
        }"
      ></div>

      <!-- 全局配件挂件 -->
      <div v-if="currentAccessory.id !== 'none'" class="accessory-layer original-acc">
        <span v-if="currentAccessory.id === 'halo'" class="acc-halo">😇</span>
        <span v-if="currentAccessory.id === 'glasses'" class="acc-glasses">🕶️</span>
        <span v-if="currentAccessory.id === 'cat-ears'" class="acc-cat-ears">🎧</span>
        <span v-if="currentAccessory.id === 'basketball'" class="acc-basketball">🏀</span>
        <span v-if="currentAccessory.id === 'ribbon'" class="acc-ribbon">🎀</span>
      </div>

      <!-- 算力发热/过载：头顶散热蒸汽特效 -->
      <div v-if="isHot || isOverload" class="overheat-steam">
        <span class="steam-puff sp1" :class="{ overload: isOverload }">♨</span>
        <span class="steam-puff sp2" :class="{ overload: isOverload }">~</span>
        <span class="steam-puff sp3" :class="{ overload: isOverload }">♨</span>
      </div>

      <!-- 算力发热/过载：额角滑落动态汗滴 -->
      <div v-if="isHot || isOverload" class="sweat-container">
        <div class="sweat-drop" :class="{ heavy: isOverload }">
          <svg viewBox="0 0 16 24" width="13" height="19" fill="none">
            <path d="M8 1 C8 1 2 9 2 15 C2 19 4.7 22 8 22 C11.3 22 14 19 14 15 C14 9 8 1 8 1 Z" fill="#70d6ff" opacity="0.9" stroke="#ffffff" stroke-width="1" />
            <ellipse cx="6" cy="14" rx="1.5" ry="3" fill="#ffffff" opacity="0.85" />
          </svg>
        </div>
      </div>

      <!-- 睡眠特效：Zzz 数据流气泡 (非过载时) -->
      <div v-if="state === 'sleep' && !isOverload" class="sleep-zzz">
        <span class="z-char z1">Z</span>
        <span class="z-char z2">z</span>
        <span class="z-char z3">_</span>
      </div>

      <!-- 开心特效：浮动爱心/霓虹粒子 (非过载时) -->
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

      <svg class="anime-svg" viewBox="0 0 240 280" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <!-- 默认头发渐变 -->
          <linearGradient id="hairGradDefault" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#4facfe" />
            <stop offset="60%" stop-color="#00f2fe" />
            <stop offset="100%" stop-color="#ff758c" />
          </linearGradient>

          <!-- 女仆发色渐变 (柔和粉紫) -->
          <linearGradient id="hairGradMaid" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#ff758c" />
            <stop offset="60%" stop-color="#ff7eb3" />
            <stop offset="100%" stop-color="#7028e4" />
          </linearGradient>

          <!-- 极客发色渐变 (深邃银灰极光) -->
          <linearGradient id="hairGradHacker" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#64748b" />
            <stop offset="60%" stop-color="#94a3b8" />
            <stop offset="100%" stop-color="#00ffcc" />
          </linearGradient>

          <!-- 夏日发色渐变 (薄荷柠檬绿) -->
          <linearGradient id="hairGradSummer" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#34d399" />
            <stop offset="60%" stop-color="#10b981" />
            <stop offset="100%" stop-color="#06b6d4" />
          </linearGradient>

          <!-- 机械尾巴发光渐变 -->
          <linearGradient id="tailGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#1a2035" />
            <stop offset="60%" stop-color="#00f3ff" />
            <stop offset="100%" stop-color="#ff007f" />
          </linearGradient>

          <!-- 眼睛晶莹水灵渐变 -->
          <linearGradient id="eyeCyanGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#0052d4" />
            <stop offset="50%" stop-color="#4364f7" />
            <stop offset="100%" stop-color="#6fb1fc" />
          </linearGradient>
          <linearGradient id="eyePinkGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#f857a6" />
            <stop offset="100%" stop-color="#ff5858" />
          </linearGradient>
        </defs>

        <!-- 1. 背后长发与大机械狐尾 -->
        <g class="tail-group" :style="{ transform: tailSwing }">
          <path d="M150 200 C210 220 235 150 185 110 C160 90 170 140 155 175 Z" fill="url(#tailGrad)" opacity="0.95" />
          <path d="M155 190 Q215 160 180 125" :stroke="isOverload ? '#ff3300' : '#00f3ff'" stroke-width="2.5" stroke-linecap="round" />
          <circle cx="180" cy="125" r="4.5" :fill="isOverload ? '#ff3300' : '#ff007f'" class="glow-dot" />
        </g>

        <!-- 2. 角色身体：根据服装样式变换 -->
        <g class="character-body">
          <!-- 女仆装特别设计 -->
          <g v-if="currentOutfit.id === 'cyber-maid'">
            <path d="M85 155 C70 165 70 215 80 230 L160 230 C170 215 170 165 155 155 Z" fill="#181124" stroke="#ff4081" stroke-width="1.8" />
            <!-- 女仆白色围裙胸前 -->
            <path d="M100 160 L140 160 L145 228 L95 228 Z" fill="#ffffff" opacity="0.9" />
            <!-- 女仆蝴蝶结领结 -->
            <polygon points="120,165 110,160 110,170" fill="#ff4081" />
            <polygon points="120,165 130,160 130,170" fill="#ff4081" />
            <circle cx="120" cy="165" r="3" fill="#ffffff" />
          </g>

          <!-- 极客暗影风衣 -->
          <g v-else-if="currentOutfit.id === 'cyber-hacker'">
            <path d="M82 150 C65 165 68 220 78 232 L162 232 C172 220 175 165 158 150 Z" fill="#0f111a" stroke="#a855f7" stroke-width="2" />
            <line x1="120" y1="152" x2="120" y2="230" stroke="#00ffcc" stroke-width="2" />
            <circle cx="120" cy="180" r="5" fill="#a855f7" />
          </g>

          <!-- 夏日薄荷水手装 -->
          <g v-else-if="currentOutfit.id === 'cyber-summer'">
            <path d="M85 155 C70 165 70 215 80 230 L160 230 C170 215 170 165 155 155 Z" fill="#ffffff" stroke="#10b981" stroke-width="1.8" />
            <!-- 薄荷水手领巾 -->
            <polygon points="105,155 135,155 120,185" fill="#10b981" />
            <circle cx="120" cy="185" r="3.5" fill="#f59e0b" />
          </g>

          <!-- 默认电光战衣 -->
          <g v-else>
            <path d="M85 155 C70 165 70 215 80 230 L160 230 C170 215 170 165 155 155 Z" fill="#151b2b" :stroke="isOverload ? '#ff3300' : (isHot ? '#ff8800' : '#00f3ff')" stroke-width="1.8" />
            <line x1="120" y1="160" x2="120" y2="215" :stroke="isOverload ? '#ff0033' : '#ff007f'" stroke-width="2" />
            <rect 
              x="115" 
              y="175" 
              width="10" 
              height="10" 
              rx="3" 
              :fill="isOverload ? '#ff2200' : (isHot ? '#ff9900' : '#00f3ff')" 
              :class="['glow-core', { 'overload-core': isOverload, 'hot-core': isHot && !isOverload }]" 
            />
            <path d="M95 180 L115 180" :stroke="isOverload ? '#ff3300' : '#00f3ff'" stroke-width="1.5" stroke-dasharray="2,2" />
            <path d="M125 180 L145 180" :stroke="isOverload ? '#ff3300' : '#00f3ff'" stroke-width="1.5" stroke-dasharray="2,2" />
          </g>

          <!-- 双手 -->
          <g v-if="state === 'drag'">
            <circle cx="68" cy="170" r="7" fill="#ffe0bd" stroke="#ff007f" stroke-width="1.5" />
            <circle cx="172" cy="170" r="7" fill="#ffe0bd" stroke="#00f3ff" stroke-width="1.5" />
          </g>
          <g v-else>
            <circle cx="100" cy="190" r="6" fill="#ffe0bd" />
            <circle cx="140" cy="190" r="6" fill="#ffe0bd" />
          </g>

          <!-- 小脚部 -->
          <rect :x="state === 'walk' && frame % 2 === 0 ? 90 : 93" y="228" width="16" height="12" rx="6" fill="#0b0f19" :stroke="isOverload ? '#ff3300' : '#00f3ff'" stroke-width="1.5" />
          <rect :x="state === 'walk' && frame % 2 === 1 ? 134 : 131" y="228" width="16" height="12" rx="6" fill="#0b0f19" :stroke="isOverload ? '#ff0033' : '#ff007f'" stroke-width="1.5" />
        </g>

        <!-- 3. 二次元萌系头部与面容 -->
        <g class="character-head">
          <!-- 脸部皮肤 -->
          <path d="M80 115 C80 155 160 155 160 115 C160 85 80 85 80 115 Z" fill="#fff2e8" />

          <!-- 机甲兽耳 -->
          <!-- 左耳 -->
          <g :style="{ transform: `rotate(${earTilt}deg)`, transformOrigin: '80px 80px' }">
            <polygon points="80,85 50,30 105,65" fill="#1b2438" :stroke="isOverload ? '#ff3300' : '#00f3ff'" stroke-width="2" />
            <polygon points="78,80 62,45 98,68" :fill="isOverload ? '#ff4444' : '#ff758c'" />
            <line x1="50" y1="30" x2="42" y2="20" :stroke="isOverload ? '#ff3300' : '#00f3ff'" stroke-width="2" />
            <circle cx="42" cy="20" r="3" :fill="isOverload ? '#ff3300' : '#00f3ff'" class="glow-dot" />
          </g>

          <!-- 右耳 -->
          <g :style="{ transform: `rotate(${-earTilt}deg)`, transformOrigin: '160px 80px' }">
            <polygon points="160,85 190,30 135,65" fill="#1b2438" :stroke="isOverload ? '#ff0033' : '#ff007f'" stroke-width="2" />
            <polygon points="162,80 178,45 142,68" :fill="isOverload ? '#ff8800' : '#00f2fe'" />
            <line x1="190" y1="30" x2="200" y2="20" :stroke="isOverload ? '#ff0033' : '#ff007f'" stroke-width="2" />
            <circle cx="200" cy="20" r="3" :fill="isOverload ? '#ff0033' : '#ff007f'" class="glow-dot" />
          </g>

          <!-- 发型根据服装选择不同的渐变发色 -->
          <g>
            <!-- 飘逸长发两侧 -->
            <path 
              d="M72 100 C68 140 76 160 78 165 C82 155 85 125 85 110 Z" 
              :fill="currentOutfit.id === 'cyber-maid' ? 'url(#hairGradMaid)' : (currentOutfit.id === 'cyber-hacker' ? 'url(#hairGradHacker)' : (currentOutfit.id === 'cyber-summer' ? 'url(#hairGradSummer)' : 'url(#hairGradDefault)'))" 
            />
            <path 
              d="M168 100 C172 140 164 160 162 165 C158 155 155 125 155 110 Z" 
              :fill="currentOutfit.id === 'cyber-maid' ? 'url(#hairGradMaid)' : (currentOutfit.id === 'cyber-hacker' ? 'url(#hairGradHacker)' : (currentOutfit.id === 'cyber-summer' ? 'url(#hairGradSummer)' : 'url(#hairGradDefault)'))" 
            />
            <!-- 额前萌系齐刘海 -->
            <path 
              d="M75 90 Q120 70 165 90 Q145 115 130 95 Q120 115 110 95 Q95 115 75 90 Z" 
              :fill="currentOutfit.id === 'cyber-maid' ? 'url(#hairGradMaid)' : (currentOutfit.id === 'cyber-hacker' ? 'url(#hairGradHacker)' : (currentOutfit.id === 'cyber-summer' ? 'url(#hairGradSummer)' : 'url(#hairGradDefault)'))" 
            />
          </g>

          <!-- 女仆发带喀秋莎装饰 -->
          <g v-if="currentOutfit.id === 'cyber-maid'">
            <path d="M78 82 Q120 62 162 82" stroke="#ffffff" stroke-width="4.5" stroke-linecap="round" />
            <path d="M78 82 Q120 62 162 82" stroke="#ff4081" stroke-width="2" stroke-linecap="round" />
            <circle cx="80" cy="83" r="3" fill="#ff4081" />
            <circle cx="160" cy="83" r="3" fill="#ff4081" />
          </g>

          <!-- 脸颊赛博光印纹理 -->
          <line x1="82" y1="126" x2="90" y2="126" :stroke="isOverload ? '#ff2200' : '#ff007f'" stroke-width="2" stroke-linecap="round" :class="{ 'overload-blink': isOverload }" />
          <line x1="150" y1="126" x2="158" y2="126" :stroke="isOverload ? '#ff2200' : '#00f3ff'" stroke-width="2" stroke-linecap="round" :class="{ 'overload-blink': isOverload }" />

          <!-- 脸颊发烫红晕 -->
          <g v-if="isOverload">
            <ellipse cx="92" cy="130" rx="9" ry="5.5" fill="#ff2244" opacity="0.8" class="blush-pulse" />
            <ellipse cx="148" cy="130" rx="9" ry="5.5" fill="#ff2244" opacity="0.8" class="blush-pulse" />
          </g>
          <g v-else-if="isHot">
            <ellipse cx="92" cy="130" rx="7.5" ry="4.5" fill="#ff5533" opacity="0.65" />
            <ellipse cx="148" cy="130" rx="7.5" ry="4.5" fill="#ff5533" opacity="0.65" />
          </g>
          <g v-else>
            <ellipse cx="92" cy="130" rx="6" ry="3.5" fill="#ff99bb" opacity="0.5" />
            <ellipse cx="148" cy="130" rx="6" ry="3.5" fill="#ff99bb" opacity="0.5" />
          </g>

          <!-- 灵动双眼与神态 -->
          <!-- 闭眼/睡眠 -->
          <g v-if="state === 'sleep'">
            <path d="M92 118 Q100 126 108 118" stroke="#1b2438" stroke-width="3" stroke-linecap="round" />
            <path d="M132 118 Q140 126 148 118" stroke="#1b2438" stroke-width="3" stroke-linecap="round" />
          </g>

          <!-- 眨眼或开怀大笑 -->
          <g v-else-if="eyeBlink || (state === 'happy' && frame % 2 === 0)">
            <path d="M92 120 Q100 110 108 120" stroke="#ff007f" stroke-width="3" stroke-linecap="round" />
            <path d="M132 120 Q140 110 148 120" stroke="#00f3ff" stroke-width="3" stroke-linecap="round" />
          </g>

          <!-- 挣扎眩晕/蚊香眼 -->
          <g v-else-if="state === 'drag'">
            <g transform="translate(100, 118)">
              <circle cx="0" cy="0" r="7" stroke="#ff007f" stroke-width="2" fill="none" class="spin-spiral" />
              <circle cx="0" cy="0" r="3" stroke="#00f3ff" stroke-width="1.5" fill="none" />
            </g>
            <g transform="translate(140, 118)">
              <circle cx="0" cy="0" r="7" stroke="#00f3ff" stroke-width="2" fill="none" class="spin-spiral" />
              <circle cx="0" cy="0" r="3" stroke="#ff007f" stroke-width="1.5" fill="none" />
            </g>
          </g>

          <!-- 故障生病/虚弱半阖眼与冷汗 -->
          <g v-else-if="state === 'sick'">
            <path d="M92 116 Q100 121 108 116" stroke="#475569" stroke-width="2.5" stroke-linecap="round" />
            <path d="M132 116 Q140 121 148 116" stroke="#475569" stroke-width="2.5" stroke-linecap="round" />
            <circle cx="100" cy="119" r="2.2" fill="#ef4444" opacity="0.85" />
            <circle cx="140" cy="119" r="2.2" fill="#ef4444" opacity="0.85" />
            <!-- 额头虚弱冷汗珠 -->
            <path d="M152 105 Q154 100 156 105 Q158 110 154 112 Q150 110 152 105 Z" fill="#38bdf8" class="sweat-drop" />
          </g>

          <!-- 正常晶莹大眼睛 -->
          <g v-else>
            <!-- 左眼：深蓝赛博异色瞳 -->
            <ellipse cx="100" cy="118" rx="8" ry="11" fill="url(#eyeCyanGrad)" />
            <circle cx="98" cy="113" r="3.2" fill="#ffffff" />
            <circle cx="103" cy="122" r="1.6" fill="#a0e9ff" />
            <path d="M91 106 Q100 102 109 106" stroke="#1b2438" stroke-width="2.5" stroke-linecap="round" />

            <!-- 右眼：品红霓虹异色瞳 -->
            <ellipse cx="140" cy="118" rx="8" ry="11" fill="url(#eyePinkGrad)" />
            <circle cx="138" cy="113" r="3.2" fill="#ffffff" />
            <circle cx="143" cy="122" r="1.6" fill="#ffb3d9" />
            <path d="M131 106 Q140 102 149 106" stroke="#1b2438" stroke-width="2.5" stroke-linecap="round" />
          </g>

          <!-- 嘴部 -->
          <g v-if="state === 'happy' || state === 'speak'">
            <path d="M115 136 Q120 144 125 136 Z" fill="#ff5858" stroke="#1b2438" stroke-width="1.2" />
          </g>
          <g v-else-if="state === 'bored'">
            <circle cx="120" cy="138" r="3" fill="#1b2438" />
          </g>
          <g v-else-if="state === 'drag'">
            <ellipse cx="120" cy="138" rx="4.5" ry="3" fill="#ff3366" stroke="#1b2438" stroke-width="1" />
          </g>
          <g v-else-if="state === 'sick'">
            <path d="M116 137 Q118 135 120 137 Q122 139 124 137" stroke="#1b2438" stroke-width="1.5" stroke-linecap="round" />
          </g>
          <g v-else>
            <path d="M117 135 Q120 138 123 135" stroke="#1b2438" stroke-width="1.5" stroke-linecap="round" />
          </g>
        </g>
      </svg>
    </div>
  </div>
</template>

<style scoped>
.cyber-anime-pet {
  position: relative;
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
  width: 192px;
  height: 208px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: transform 0.15s ease-out;
}

.codex-sprite-sheet {
  width: 192px;
  height: 208px;
  background-repeat: no-repeat;
  image-rendering: pixelated;
  image-rendering: crisp-edges;
  filter: drop-shadow(0 4px 12px rgba(0, 0, 0, 0.4));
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

/* 4. 原创 SVG 模型容器 */
.anime-model-wrapper {
  position: relative;
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: transform 0.15s ease-out;
}

.anime-svg {
  width: 100%;
  height: 100%;
  filter: drop-shadow(0 0 14px rgba(0, 243, 255, 0.35));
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
</style>
