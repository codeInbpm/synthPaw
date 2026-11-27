<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue';
import type { PetState } from '../../core/state-machine/types';
import { STATE_METAS } from '../../core/state-machine/petStateMachine';
import { cyberSound } from '../../core/sound/cyberSound';
import { 
  modelManager, 
  PRESET_ACCESSORIES,
  type PetModelMeta,
  type AccessoryMeta 
} from '../../core/pet-models/modelManager';
import { windowSync } from '../../core/sync/windowSync';
import { inventoryManager } from '../../core/inventory/inventoryManager';
import { getItemDefinition } from '../../core/inventory/itemRegistry';
import type { ItemCategory, ItemRarity, InventorySlot, ItemUseResult } from '../../core/inventory/types';
import { globalHeadTracker, type GazeSensitivity } from '../../core/motion/headTracker';

const props = withDefaults(defineProps<{
  visible: boolean;
  currentState: PetState;
  stats: {
    favor: number;
    hunger: number;
    energy: number;
    moodScore: number;
    cleanliness?: number;
    health?: number;
    isSick?: boolean;
    lastBathTime?: number;
    lastTreatTime?: number;
    nanoRepairCount?: number;
  };
  systemMetrics?: {
    cpuUsage: number;
    memUsage: number;
    isOverload: boolean;
    isHot: boolean;
    freeMemMb: number;
    totalMemMb: number;
  };
  tierLabel: string;
  isMuted: boolean;
  scale: number;
  hasCustomAvatar: boolean;
  isStandalone?: boolean;
}>(), {
  systemMetrics: () => ({
    cpuUsage: 0,
    memUsage: 0,
    isOverload: false,
    isHot: false,
    freeMemMb: 0,
    totalMemMb: 0,
  }),
  isStandalone: false,
});

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'change-state', state: PetState): void;
  (e: 'feed'): void;
  (e: 'cool-down'): void;
  (e: 'bath'): void;
  (e: 'treat'): void;
  (e: 'toggle-mute'): void;
  (e: 'change-scale', scale: number): void;
  (e: 'select-custom-image'): void;
  (e: 'reset-default-avatar'): void;
  (e: 'model-changed', model: PetModelMeta): void;
  (e: 'accessory-changed', accessory: AccessoryMeta): void;
  (e: 'item-used', result: ItemUseResult): void;
  (e: 'minimize'): void;
  (e: 'close-app'): void;
}>();

// 当前选中的 Tab: models(换模型), outfits(配饰), custom(图片换装), actions(动作), status(动力), backpack(背包), settings(设置)
const activeTab = ref<'models' | 'outfits' | 'custom' | 'actions' | 'status' | 'backpack' | 'settings'>('models');

// 隐藏的原生文件上传引用
const hiddenFileInput = ref<HTMLInputElement | null>(null);

const switchTab = (tab: typeof activeTab.value) => {
  cyberSound.playBip();
  activeTab.value = tab;
};

// 换模型
const handleSelectModel = (model: PetModelMeta) => {
  modelManager.setModel(model.id);
  if (modelManager.customAvatarUrl.value) {
    modelManager.setCustomAvatar(null);
    emit('reset-default-avatar');
    windowSync.send('set-custom-avatar', null);
  }
  cyberSound.playHappy();
  emit('model-changed', model);
  windowSync.send('change-model', model);
};

// 换配饰
const handleSelectAccessory = (acc: AccessoryMeta) => {
  modelManager.setAccessory(acc.id);
  cyberSound.playBip();
  emit('accessory-changed', acc);
  windowSync.send('change-accessory', acc);
};

// 动作演练播放
const handlePlayAction = (stateKey: PetState) => {
  cyberSound.playBip();
  emit('change-state', stateKey);
  windowSync.send('change-state', stateKey);
};

// 投喂
const handleFeed = () => {
  emit('feed');
  windowSync.send('feed');
};

// 降温
const handleCoolDown = () => {
  emit('cool-down');
  windowSync.send('cool-down');
};

// 纳米清洁洗澡
const handleBath = () => {
  emit('bath');
  windowSync.send('bath');
};

// 纳米吃药治疗
const handleTreat = () => {
  emit('treat');
  windowSync.send('treat');
};

// 当前时钟更新（用于冷却计算）
const currentTime = ref(Date.now());
let cdTimer: number | null = null;
let unsubSync: (() => void) | null = null;

onMounted(() => {
  cdTimer = window.setInterval(() => {
    currentTime.value = Date.now();
  }, 1000);
  loadKeyMouseSyncStatus();
  loadHeadTrackStatus();

  unsubSync = windowSync.on((msg) => {
    if (msg.type === 'key-mouse-sync-changed' && typeof msg.payload === 'boolean') {
      isKeyMouseSyncEnabled.value = msg.payload;
    }
    if (msg.type === 'gaze-sensitivity-changed' && typeof msg.payload === 'string') {
      const level = msg.payload as GazeSensitivity;
      gazeSensitivity.value = level;
      globalHeadTracker.setSensitivity(level);
    }
    if (msg.type === 'head-track-enabled-changed' && typeof msg.payload === 'boolean') {
      globalHeadTracker.setEnabled(msg.payload);
      gazeSensitivity.value = globalHeadTracker.getSensitivity();
    }
  });
});
onUnmounted(() => {
  if (cdTimer) clearInterval(cdTimer);
  if (unsubSync) unsubSync();
});

// 洗澡冷却倒计时 (8 分钟 = 480 秒)
const bathCooldownSec = computed(() => {
  const last = props.stats.lastBathTime || 0;
  const elapsed = currentTime.value - last;
  return Math.max(0, Math.ceil((8 * 60 * 1000 - elapsed) / 1000));
});

const bathCdText = computed(() => {
  if (bathCooldownSec.value <= 0) return '就绪';
  const m = Math.floor(bathCooldownSec.value / 60);
  const s = bathCooldownSec.value % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
});

// 吃药治疗冷却倒计时 (12 分钟 = 720 秒)
const treatCooldownSec = computed(() => {
  const last = props.stats.lastTreatTime || 0;
  const elapsed = currentTime.value - last;
  return Math.max(0, Math.ceil((12 * 60 * 1000 - elapsed) / 1000));
});

const treatCdText = computed(() => {
  if (treatCooldownSec.value <= 0) return '就绪';
  const m = Math.floor(treatCooldownSec.value / 60);
  const s = treatCooldownSec.value % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
});

// 清洁度状态计算
const cleanlinessVal = computed(() => Math.round(props.stats.cleanliness ?? 85));
const cleanlinessLabel = computed(() => {
  const val = cleanlinessVal.value;
  if (val > 70) return '清爽无尘';
  if (val >= 40) return '微尘附着';
  if (val > 18) return '机体污损';
  return '严重污染(易病)';
});

// 健康度状态计算
const healthVal = computed(() => Math.round(props.stats.health ?? 90));
const healthLabel = computed(() => {
  const val = healthVal.value;
  if (props.stats.isSick) {
    if (val <= 0) return '严重故障宕机';
    return '⚠️ 机体生病故障';
  }
  if (val > 75) return '核心稳健';
  if (val >= 40) return '轻微亚健康';
  if (val > 28) return '异常预警';
  return '极度虚弱';
});

// 唤起本地图片换装
const triggerLocalImagePicker = () => {
  cyberSound.playClick();
  if ((window as any).electronAPI?.selectLocalImage) {
    (window as any).electronAPI.selectLocalImage().then((imgUrl: string | null) => {
      if (imgUrl) {
        modelManager.setCustomAvatar(imgUrl);
        cyberSound.playHappy();
        emit('select-custom-image');
        windowSync.send('set-custom-avatar', imgUrl);
      }
    });
  } else if (hiddenFileInput.value) {
    hiddenFileInput.value.click();
  }
};

// 原生 input file 选择回调
const onNativeFileChange = (e: Event) => {
  const target = e.target as HTMLInputElement;
  if (!target.files || target.files.length === 0) return;
  const file = target.files[0];
  const reader = new FileReader();
  reader.onload = (event) => {
    const base64 = event.target?.result as string;
    if (base64) {
      modelManager.setCustomAvatar(base64);
      cyberSound.playHappy();
      emit('select-custom-image');
      windowSync.send('set-custom-avatar', base64);
    }
  };
  reader.readAsDataURL(file);
  target.value = '';
};

// 拖拽本地文件直接换装
const onFileDrop = (e: DragEvent) => {
  e.preventDefault();
  if (!e.dataTransfer?.files || e.dataTransfer.files.length === 0) return;
  const file = e.dataTransfer.files[0];
  if (!file.type.startsWith('image/')) return;
  const reader = new FileReader();
  reader.onload = (event) => {
    const base64 = event.target?.result as string;
    if (base64) {
      modelManager.setCustomAvatar(base64);
      cyberSound.playHappy();
      emit('select-custom-image');
      windowSync.send('set-custom-avatar', base64);
    }
  };
  reader.readAsDataURL(file);
};

// 卸下自定义立绘
const handleResetAvatar = () => {
  modelManager.setCustomAvatar(null);
  emit('reset-default-avatar');
  windowSync.send('set-custom-avatar', null);
};

// 缩放调节
const handleScale = (s: number) => {
  emit('change-scale', s);
  windowSync.send('change-scale', s);
};

// 静音切换
const handleToggleMute = () => {
  emit('toggle-mute');
  windowSync.send('toggle-mute');
};

// ==================== 键鼠同步开关相关逻辑 ====================
const isKeyMouseSyncEnabled = ref(true);

const loadKeyMouseSyncStatus = async () => {
  if ((window as any).electronAPI?.getKeyMouseSyncStatus) {
    try {
      const status = await (window as any).electronAPI.getKeyMouseSyncStatus();
      if (typeof status === 'boolean') {
        isKeyMouseSyncEnabled.value = status;
      }
    } catch (e) {
      console.warn('[ControlCenter] 获取键鼠同步状态失败:', e);
    }
  } else if ((window as any).electronAPI?.getStore) {
    try {
      const saved = await (window as any).electronAPI.getStore('settings.keyMouseSync');
      if (typeof saved === 'boolean') {
        isKeyMouseSyncEnabled.value = saved;
      }
    } catch (e) {
      console.warn(e);
    }
  }
};

const handleToggleKeyMouseSync = async () => {
  const newVal = !isKeyMouseSyncEnabled.value;
  isKeyMouseSyncEnabled.value = newVal;
  cyberSound.playClick();
  if ((window as any).electronAPI?.setKeyMouseSyncEnabled) {
    try {
      await (window as any).electronAPI.setKeyMouseSyncEnabled(newVal);
    } catch (e) {
      console.warn('[ControlCenter] 设置键鼠同步开关失败:', e);
    }
  }
  windowSync.send('key-mouse-sync-changed', newVal);
};

// ==================== 视线跟随灵敏度相关逻辑 ====================
const GAZE_SENSITIVITY_OPTIONS: { value: GazeSensitivity; label: string }[] = [
  { value: 'off', label: '关' },
  { value: 'low', label: '低' },
  { value: 'medium', label: '中' },
  { value: 'high', label: '高' },
];
const gazeSensitivity = ref<GazeSensitivity>(globalHeadTracker.getSensitivity());

const loadHeadTrackStatus = async () => {
  if ((window as any).electronAPI?.getStore) {
    try {
      const savedSens = await (window as any).electronAPI.getStore('settings.gazeSensitivity');
      if (savedSens && ['off', 'low', 'medium', 'high'].includes(savedSens)) {
        gazeSensitivity.value = savedSens as GazeSensitivity;
        globalHeadTracker.setSensitivity(savedSens as GazeSensitivity);
        return;
      }
      const saved = await (window as any).electronAPI.getStore('settings.headTrackEnabled');
      if (typeof saved === 'boolean') {
        globalHeadTracker.setEnabled(saved);
        gazeSensitivity.value = globalHeadTracker.getSensitivity();
      }
    } catch (e) {
      console.warn(e);
    }
  }
};

const handleSelectGazeSensitivity = async (level: GazeSensitivity) => {
  gazeSensitivity.value = level;
  globalHeadTracker.setSensitivity(level);
  cyberSound.playClick();
  if ((window as any).electronAPI?.setStore) {
    try {
      await (window as any).electronAPI.setStore('settings.gazeSensitivity', level);
      await (window as any).electronAPI.setStore('settings.headTrackEnabled', level !== 'off');
    } catch (e) {
      console.warn(e);
    }
  }
  windowSync.send('gaze-sensitivity-changed', level);
};

// ==================== 赛博背包系统相关逻辑 ====================

// 背包分类过滤器
const categoryFilter = ref<'all' | ItemCategory>('all');
// 当前选中的背包格子序号
const selectedSlotIndex = ref<number>(0);

// 获取格子道具定义
const getItemDef = (itemId: string | null) => getItemDefinition(itemId);

// 获取道具冷却剩余
const getItemCd = (itemId: string | null) => {
  if (!itemId) return 0;
  // 依赖 currentTime 触发每秒动态重绘
  if (currentTime.value < 0) return 0;
  return inventoryManager.getItemCooldownRemaining(itemId);
};

// 选中的格子对象
const selectedSlot = computed(() => {
  return inventoryManager.state.slots[selectedSlotIndex.value] || null;
});

// 选中的道具定义
const selectedItemDef = computed(() => {
  const slot = selectedSlot.value;
  if (!slot || !slot.itemId) return null;
  return getItemDefinition(slot.itemId) || null;
});

// 选中的道具数量
const selectedSlotCount = computed(() => {
  return selectedSlot.value?.count || 0;
});

// 选中的道具冷却剩余秒数
const selectedItemCd = computed(() => {
  if (!selectedItemDef.value) return 0;
  if (currentTime.value < 0) return 0;
  return inventoryManager.getItemCooldownRemaining(selectedItemDef.value.id);
});

// 检查格子是否符合当前过滤器
const isSlotMatchFilter = (slot: InventorySlot) => {
  if (categoryFilter.value === 'all') return true;
  if (!slot.itemId) return false;
  const def = getItemDefinition(slot.itemId);
  return def?.category === categoryFilter.value;
};

// 槽位稀有度样式
const getSlotRarityClass = (slot: InventorySlot) => {
  if (!slot.itemId) return 'rarity-empty';
  const def = getItemDefinition(slot.itemId);
  return def ? `rarity-${def.rarity}` : 'rarity-common';
};

// 稀有度中文名
const getRarityName = (r: ItemRarity) => {
  switch (r) {
    case 'legendary': return '传说';
    case 'epic': return '史诗';
    case 'rare': return '稀有';
    case 'common':
    default: return '普通';
  }
};

// 分类中文名
const getCategoryName = (c: ItemCategory) => {
  switch (c) {
    case 'food': return '食物类';
    case 'clean_heal': return '清洁与治疗';
    case 'special': return '特殊道具';
    default: return '通用道具';
  }
};

// 选中槽位
const handleSelectSlot = (idx: number) => {
  cyberSound.playBip();
  selectedSlotIndex.value = idx;
};

// 使用反馈飘字状态
const feedbackToast = ref<{ show: boolean; text: string; subText?: string }>({
  show: false,
  text: '',
  subText: '',
});
let toastTimer: number | null = null;

const showToast = (text: string, subText?: string) => {
  feedbackToast.value = { show: true, text, subText };
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    feedbackToast.value.show = false;
  }, 3200);
};

// 使用道具
const handleUseItem = (slotIdx: number = selectedSlotIndex.value) => {
  const res = inventoryManager.useItem(slotIdx);
  if (res.success) {
    // 构造属性变动总结展示
    const changeParts: string[] = [];
    if (res.changes?.hunger) changeParts.push(`饱食度 ${res.changes.hunger > 0 ? '+' : ''}${res.changes.hunger}`);
    if (res.changes?.mood) changeParts.push(`心情 ${res.changes.mood > 0 ? '+' : ''}${res.changes.mood}`);
    if (res.changes?.favor) changeParts.push(`好感度 ${res.changes.favor > 0 ? '+' : ''}${res.changes.favor}`);
    if (res.changes?.health) changeParts.push(`健康值 ${res.changes.health > 0 ? '+' : ''}${res.changes.health}`);
    if (res.changes?.energy) changeParts.push(`精力 ${res.changes.energy > 0 ? '+' : ''}${res.changes.energy}`);
    if (res.changes?.cleanliness) changeParts.push(`清洁度 ${res.changes.cleanliness > 0 ? '+' : ''}${res.changes.cleanliness}`);
    if (res.changes?.cured) changeParts.push(`🎉 故障代码已肃清！`);

    showToast(res.message, changeParts.join(' | '));
    emit('item-used', res);
  } else {
    cyberSound.playBip();
    showToast(res.message);
  }
};

// 整理背包
const handleSortInventory = () => {
  inventoryManager.sortInventory();
  showToast('🧹 道具背包整理完成！已按品质堆叠归纳');
};

// 领取空投补给
const handleClaimAirdrop = () => {
  const res = inventoryManager.claimAirdrop();
  if (res.success) {
    const listStr = res.itemsReceived?.map(i => `${i.name}x${i.count}`).join('、') || '';
    showToast(res.message, listStr ? `获得: ${listStr}` : undefined);
  } else {
    cyberSound.playBip();
    showToast(res.message);
  }
};
</script>

<template>
  <div 
    v-if="visible || isStandalone" 
    class="control-center-panel"
    :class="{ 'standalone-mode': isStandalone }"
    @click.stop
  >
    <!-- 顶部标题栏（带拖拽属性，允许直接按住拖动窗口） -->
    <div class="card-header drag-header">
      <div class="header-title">
        <span class="cyber-icon">✦</span>
        <span>SYNTH·PAW 控制中心</span>
      </div>
      <div class="header-actions no-drag">
        <span class="pos-badge">{{ isStandalone ? '独立控制台' : '右侧面板' }}</span>
        <button class="close-card-btn" title="关闭面板" @click="emit('close')">✕</button>
      </div>
    </div>

    <!-- 导航 Tab 栏 -->
    <div class="tab-nav no-drag">
      <button 
        class="tab-btn" 
        :class="{ active: activeTab === 'models' }"
        @click="switchTab('models')"
        title="切换角色模型"
      >
        🎭 换模型
      </button>
      <button 
        class="tab-btn" 
        :class="{ active: activeTab === 'outfits' }"
        @click="switchTab('outfits')"
        title="给角色戴挂件"
      >
        🎩 配饰
      </button>
      <button 
        class="tab-btn" 
        :class="{ active: activeTab === 'custom' }"
        @click="switchTab('custom')"
        title="本地图片一键换装"
      >
        🖼️ 图片换装
      </button>
      <button 
        class="tab-btn" 
        :class="{ active: activeTab === 'actions' }"
        @click="switchTab('actions')"
        title="动作演练与播放"
      >
        ⚡ 动作演练
      </button>
      <button 
        class="tab-btn" 
        :class="{ active: activeTab === 'backpack' }"
        @click="switchTab('backpack')"
        title="道具与食物背包"
      >
        🎒 赛博背包
      </button>
      <button 
        class="tab-btn" 
        :class="{ active: activeTab === 'status' }"
        @click="switchTab('status')"
        title="机体状态与算力监测"
      >
        📊 机体动力
      </button>
      <button 
        class="tab-btn" 
        :class="{ active: activeTab === 'settings' }"
        @click="switchTab('settings')"
        title="系统设置"
      >
        ⚙️ 设置
      </button>
    </div>

    <!-- 卡片主体内容 -->
    <div class="card-body custom-scrollbar no-drag">
      <!-- 1. 换模型 Tab -->
      <div v-if="activeTab === 'models'" class="tab-pane models-pane">
        <div class="section-title-bar">
          <span>✨ 精选模型库 (来自 Codex-Pets)</span>
          <span class="sub-counter">共 {{ modelManager.models.value.length }} 款模型</span>
        </div>
        
        <div class="model-cards-grid">
          <div 
            v-for="model in modelManager.models.value" 
            :key="model.id"
            class="model-card"
            :class="{ active: modelManager.currentModelId.value === model.id && !modelManager.customAvatarUrl.value }"
            @click="handleSelectModel(model)"
          >
            <div class="model-poster-box">
              <img v-if="model.poster" :src="model.poster" :alt="model.name" class="model-poster-img" />
              <span v-else class="model-emoji-avatar">{{ model.avatarIcon || '🐱' }}</span>
              <span v-if="modelManager.currentModelId.value === model.id && !modelManager.customAvatarUrl.value" class="active-badge">使用中</span>
            </div>
            <div class="model-info">
              <div class="model-name">{{ model.name }}</div>
              <div class="model-desc">{{ model.description }}</div>
              <div class="model-tags" v-if="model.tags">
                <span v-for="tag in model.tags.slice(0, 2)" :key="tag" class="tag-pill">{{ tag }}</span>
              </div>
            </div>
          </div>
        </div>
        <div class="pane-hint">点击卡片，左侧宠物立刻变身并播放专属动作！</div>
      </div>

      <!-- 2. 换衣服与配饰 Tab -->
      <div v-if="activeTab === 'outfits'" class="tab-pane outfits-pane">
        <div class="section-title-bar">
          <span>🎩 全角色通用趣味挂件 / 配饰</span>
        </div>
        <div class="accessory-grid">
          <button 
            v-for="acc in PRESET_ACCESSORIES" 
            :key="acc.id"
            class="acc-btn"
            :class="{ active: modelManager.currentAccessoryId.value === acc.id }"
            @click="handleSelectAccessory(acc)"
          >
            <span class="acc-icon">{{ acc.icon }}</span>
            <span class="acc-name">{{ acc.name }}</span>
          </button>
        </div>
        <div class="pane-hint">选中的配饰将直接佩戴在角色头顶或身旁</div>
      </div>

      <!-- 3. 本地图片一键换装 Tab -->
      <div v-if="activeTab === 'custom'" class="tab-pane custom-pane">
        <div class="section-title-bar">
          <span>📂 本地图片一键换装</span>
          <span class="status-indicator" :class="{ 'status-active': !!modelManager.customAvatarUrl.value }">
            {{ modelManager.customAvatarUrl.value ? '● 当前正在使用自定义立绘' : '○ 当前使用预置模型' }}
          </span>
        </div>

        <!-- 隐藏文件上传 input 作为双保险 -->
        <input 
          ref="hiddenFileInput" 
          type="file" 
          accept="image/png, image/jpeg, image/jpg, image/webp, image/gif" 
          style="display: none" 
          @change="onNativeFileChange" 
        />

        <!-- 拖拽上传与按钮操作区 -->
        <div 
          class="drag-drop-area"
          @dragover.prevent
          @drop="onFileDrop"
          @click="triggerLocalImagePicker"
        >
          <div class="upload-icon-large">🖼️</div>
          <div class="upload-title">点击选择本地图片 或 直接拖拽图片到此处</div>
          <div class="upload-sub">支持 PNG, JPG, WEBP, GIF 透明背景图效果最佳</div>
          <button class="big-action-btn file-pick-btn" @click.stop="triggerLocalImagePicker">
            <span>📁 浏览电脑中的图片</span>
          </button>
        </div>

        <!-- 当前已装扮立绘预览与清除 -->
        <div v-if="modelManager.customAvatarUrl.value" class="custom-preview-box">
          <div class="preview-img-wrapper">
            <img :src="modelManager.customAvatarUrl.value" alt="Preview" class="preview-thumb" />
          </div>
          <div class="preview-ops">
            <div class="preview-label">当前装扮已生效并自动保存</div>
            <button class="reset-avatar-btn" @click="handleResetAvatar">
              <span>🔄 卸下自定义装扮，恢复原模型</span>
            </button>
          </div>
        </div>

        <!-- 桌面缩放尺寸 -->
        <div class="section-title-bar" style="margin-top: 14px;">
          <span>🔍 宠物桌面尺寸缩放</span>
        </div>
        <div class="scale-buttons">
          <button 
            v-for="s in [0.85, 1.0, 1.15, 1.3]" 
            :key="s"
            class="scale-btn"
            :class="{ active: scale === s }"
            @click="handleScale(s)"
          >
            {{ Math.round(s * 100) }}%
          </button>
        </div>
      </div>

      <!-- 4. 动作演练 Tab -->
      <div v-if="activeTab === 'actions'" class="tab-pane actions-pane">
        <div class="action-grid">
          <button 
            v-for="(meta, stateKey) in STATE_METAS" 
            :key="stateKey"
            class="state-card-btn"
            :class="{ current: currentState === stateKey }"
            @click="handlePlayAction(stateKey as PetState)"
          >
            <div class="state-dot" :class="stateKey"></div>
            <span class="state-title">{{ meta.label }}</span>
          </button>
        </div>
        <div class="pane-hint">点击任意动作，桌面的宠物将立即切换演示</div>
      </div>

      <!-- 5. 机体动力与负荷监控 Tab -->
      <div v-if="activeTab === 'status'" class="tab-pane status-pane">
        <!-- 生病与严重故障警报横幅 -->
        <div v-if="stats.isSick" class="sick-alert-banner" :class="{ 'critical-banner': healthVal <= 0 }">
          <div class="alert-pulse-icon">{{ healthVal <= 0 ? '💥' : '🚨' }}</div>
          <div class="alert-info">
            <div class="alert-title">{{ healthVal <= 0 ? '【CRITICAL ALERT】核心健康归零 · 严重故障！' : '⚠️ 机体异常 · 生病故障状态中' }}</div>
            <div class="alert-desc">
              好感获取 -70% | 精力恢复 -50% | 心情额外衰减，请及时使用「纳米治疗」！
            </div>
          </div>
        </div>

        <div class="stats-grid">
          <div class="stat-card">
            <div class="stat-title">
              <span>💖 好感度</span>
              <span class="stat-tier">{{ tierLabel }}</span>
            </div>
            <div class="stat-val-row">
              <span class="stat-num">{{ stats.favor }}</span>
              <span class="stat-unit">/ 100</span>
            </div>
            <div class="stat-progress-track">
              <div class="stat-progress-fill favor-fill" :style="{ width: `${stats.favor}%` }"></div>
            </div>
          </div>

          <div class="stat-card">
            <div class="stat-title">
              <span>⚡ 能量储备</span>
              <span class="stat-tier">{{ stats.energy > 50 ? '动力充沛' : '低功耗' }}</span>
            </div>
            <div class="stat-val-row">
              <span class="stat-num">{{ stats.energy }}</span>
              <span class="stat-unit">/ 100</span>
            </div>
            <div class="stat-progress-track">
              <div class="stat-progress-fill energy-fill" :style="{ width: `${stats.energy}%` }"></div>
            </div>
          </div>

          <div class="stat-card">
            <div class="stat-title">
              <span>🍙 饱腹值</span>
              <span class="stat-tier">{{ stats.hunger > 40 ? '机体饱满' : '饥饿预警' }}</span>
            </div>
            <div class="stat-val-row">
              <span class="stat-num">{{ stats.hunger }}</span>
              <span class="stat-unit">/ 100</span>
            </div>
            <div class="stat-progress-track">
              <div class="stat-progress-fill hunger-fill" :style="{ width: `${stats.hunger}%` }"></div>
            </div>
          </div>

          <!-- 新增清洁度卡片 -->
          <div class="stat-card" :class="{ 'card-warn': cleanlinessVal < 40 }">
            <div class="stat-title">
              <span>🧼 清洁度</span>
              <span class="stat-tier" :class="{ 'tier-warn': cleanlinessVal < 40 }">{{ cleanlinessLabel }}</span>
            </div>
            <div class="stat-val-row">
              <span class="stat-num">{{ cleanlinessVal }}</span>
              <span class="stat-unit">/ 100</span>
            </div>
            <div class="stat-progress-track">
              <div class="stat-progress-fill cleanliness-fill" :style="{ width: `${cleanlinessVal}%` }"></div>
            </div>
          </div>

          <!-- 新增健康度卡片 -->
          <div class="stat-card" :class="{ 'card-danger': stats.isSick || healthVal <= 28 }">
            <div class="stat-title">
              <span>❤️ 核心健康</span>
              <span class="stat-tier" :class="{ 'tier-danger': stats.isSick || healthVal <= 28 }">{{ healthLabel }}</span>
            </div>
            <div class="stat-val-row">
              <span class="stat-num" :class="{ 'text-danger': stats.isSick || healthVal <= 28 }">{{ healthVal }}</span>
              <span class="stat-unit">/ 100</span>
            </div>
            <div class="stat-progress-track">
              <div 
                class="stat-progress-fill health-fill" 
                :class="{ 'is-danger': stats.isSick || healthVal <= 28 }"
                :style="{ width: `${healthVal}%` }"
              ></div>
            </div>
          </div>

          <div class="stat-card">
            <div class="stat-title">
              <span>🌟 综合心情</span>
              <span class="stat-tier">{{ Math.round(stats.moodScore) }}分</span>
            </div>
            <div class="stat-val-row">
              <span class="stat-num">{{ Math.round(stats.moodScore) }}</span>
              <span class="stat-unit">PTS</span>
            </div>
            <div class="stat-progress-track">
              <div class="stat-progress-fill mood-fill" :style="{ width: `${Math.round(stats.moodScore)}%` }"></div>
            </div>
          </div>
        </div>

        <div class="quick-interact-row">
          <button class="interact-action-btn bag-shortcut-btn" @click="switchTab('backpack')">
            <span>🎒 物品背包</span>
          </button>
          <button class="interact-action-btn feed-btn" @click="handleFeed">
            <span>🍱 快捷充能</span>
          </button>
          <button class="interact-action-btn fan-btn" @click="handleCoolDown">
            <span>🍃 扇风降温</span>
          </button>
          <button 
            class="interact-action-btn bath-btn" 
            :class="{ 'is-cooling': bathCooldownSec > 0 }"
            :disabled="bathCooldownSec > 0" 
            @click="handleBath"
          >
            <span>🚿 纳米洗澡 ({{ bathCdText }})</span>
          </button>
          <button 
            class="interact-action-btn treat-btn" 
            :class="{ 'is-cooling': treatCooldownSec > 0, 'is-urgent': stats.isSick }"
            :disabled="treatCooldownSec > 0" 
            @click="handleTreat"
          >
            <span>💊 纳米治疗 ({{ treatCdText }})</span>
          </button>
        </div>

        <div class="system-monitor-section">
          <div class="section-badge-header">
            <span class="sys-title">🖥️ 宿主算力负荷与发热监测</span>
            <span 
              class="thermal-status-tag"
              :class="{ 
                'status-overload': systemMetrics.isOverload, 
                'status-hot': systemMetrics.isHot && !systemMetrics.isOverload,
                'status-cool': !systemMetrics.isHot 
              }"
            >
              {{ systemMetrics.isOverload ? '⚡ 算力严重过载' : (systemMetrics.isHot ? '🔥 机体中度发热' : '❄ 运行清凉舒适') }}
            </span>
          </div>

          <div class="sys-meter-grid">
            <div class="sys-meter-box">
              <div class="sys-meter-label">
                <span>CPU 占用率</span>
                <span class="sys-val" :class="{ 'val-red': systemMetrics.isOverload, 'val-orange': systemMetrics.isHot && !systemMetrics.isOverload }">
                  {{ systemMetrics.cpuUsage }}%
                </span>
              </div>
              <div class="sys-track">
                <div 
                  class="sys-bar" 
                  :class="{ 'bar-red': systemMetrics.isOverload, 'bar-orange': systemMetrics.isHot && !systemMetrics.isOverload, 'bar-cyan': !systemMetrics.isHot }"
                  :style="{ width: `${systemMetrics.cpuUsage}%` }"
                ></div>
              </div>
            </div>

            <div class="sys-meter-box" :title="systemMetrics.totalMemMb ? `已用: ${((systemMetrics.totalMemMb - systemMetrics.freeMemMb) / 1024).toFixed(1)} GB / 总计: ${(systemMetrics.totalMemMb / 1024).toFixed(1)} GB` : ''">
              <div class="sys-meter-label">
                <span>物理内存</span>
                <span class="sys-val">
                  {{ systemMetrics.memUsage }}%
                  <span v-if="systemMetrics.totalMemMb" style="font-size: 11px; opacity: 0.75; font-weight: normal; margin-left: 3px;">
                    ({{ ((systemMetrics.totalMemMb - systemMetrics.freeMemMb) / 1024).toFixed(1) }}/{{ (systemMetrics.totalMemMb / 1024).toFixed(1) }}G)
                  </span>
                </span>
              </div>
              <div class="sys-track">
                <div 
                  class="sys-bar" 
                  :class="{ 'bar-orange': systemMetrics.memUsage >= 80, 'bar-magenta': systemMetrics.memUsage < 80 }"
                  :style="{ width: `${systemMetrics.memUsage}%` }"
                ></div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 6. 赛博背包 Tab (20格经典QQ宠物道具使用体验) -->
      <div v-if="activeTab === 'backpack'" class="tab-pane backpack-pane">
        <!-- 顶部工具控制栏 -->
        <div class="backpack-toolbar">
          <div class="category-filter-chips">
            <button 
              class="filter-chip" 
              :class="{ active: categoryFilter === 'all' }"
              @click="categoryFilter = 'all'"
            >
              全部
            </button>
            <button 
              class="filter-chip" 
              :class="{ active: categoryFilter === 'food' }"
              @click="categoryFilter = 'food'"
            >
              🍱 食物
            </button>
            <button 
              class="filter-chip" 
              :class="{ active: categoryFilter === 'clean_heal' }"
              @click="categoryFilter = 'clean_heal'"
            >
              🧼 医疗清洁
            </button>
            <button 
              class="filter-chip" 
              :class="{ active: categoryFilter === 'special' }"
              @click="categoryFilter = 'special'"
            >
              🔮 特殊
            </button>
          </div>

          <div class="backpack-actions">
            <span class="capacity-pill" :class="{ 'is-full': inventoryManager.isFull }">
              <span class="capacity-dot"></span>
              <span>{{ inventoryManager.occupiedSlotsCount }}/{{ inventoryManager.state.capacity }}格</span>
            </span>
            <button class="tool-btn sort-btn" title="整理归类并合并同类道具" @click="handleSortInventory">
              <span>🧹 整理</span>
            </button>
            <button class="tool-btn airdrop-btn" title="领取算力空投补给" @click="handleClaimAirdrop">
              <span>🎁 补给</span>
            </button>
          </div>
        </div>

        <!-- 20 格经典背包网格 (4行 x 5列) -->
        <div class="inventory-grid-wrap">
          <div class="inventory-grid">
            <div 
              v-for="slot in inventoryManager.state.slots" 
              :key="slot.slotIndex"
              class="inventory-slot"
              :class="[
                getSlotRarityClass(slot),
                { 
                  'is-selected': selectedSlotIndex === slot.slotIndex,
                  'is-empty': !slot.itemId || slot.count <= 0,
                  'is-dimmed': !isSlotMatchFilter(slot),
                  'is-cooldown': getItemCd(slot.itemId) > 0
                }
              ]"
              @click="handleSelectSlot(slot.slotIndex)"
              @dblclick="handleUseItem(slot.slotIndex)"
            >
              <!-- 槽位索引标识 -->
              <span class="slot-index-hint">{{ slot.slotIndex + 1 }}</span>

              <!-- 空格子靶心十字准星 -->
              <div v-if="!slot.itemId || slot.count <= 0" class="slot-empty-crosshair"></div>
              
              <!-- 道具图标与信息 -->
              <template v-else>
                <div class="slot-item-icon">{{ getItemDef(slot.itemId)?.icon || '📦' }}</div>
                
                <!-- 稀有度流光标记线 -->
                <div class="slot-rarity-strip" :class="getItemDef(slot.itemId)?.rarity"></div>

                <!-- 堆叠数量角标 -->
                <span class="slot-count-badge">x{{ slot.count }}</span>

                <!-- 冷却遮罩与倒计时文本 -->
                <div v-if="getItemCd(slot.itemId) > 0" class="slot-cd-overlay">
                  <span class="slot-cd-text">{{ getItemCd(slot.itemId) }}s</span>
                </div>
              </template>
            </div>
          </div>
        </div>

        <!-- 选中道具的详情展示与使用区 (经典对标QQ宠物操作卡) -->
        <div class="item-detail-card" v-if="selectedItemDef && selectedSlot && selectedSlot.count > 0">
          <div class="item-detail-header">
            <div class="item-identity">
              <span class="detail-icon">{{ selectedItemDef.icon }}</span>
              <div class="detail-name-wrap">
                <div class="detail-name-row">
                  <span class="detail-name">{{ selectedItemDef.name }}</span>
                  <span class="rarity-badge" :class="selectedItemDef.rarity">
                    {{ getRarityName(selectedItemDef.rarity) }}
                  </span>
                  <span class="category-badge">
                    {{ getCategoryName(selectedItemDef.category) }}
                  </span>
                </div>
                <div class="detail-stock">
                  当前格子堆叠: <strong>x{{ selectedSlotCount }}</strong> 件
                </div>
              </div>
            </div>

            <!-- 立即使用按钮 -->
            <button 
              class="use-item-btn"
              :class="{ 
                'btn-cooling': selectedItemCd > 0,
                'btn-disabled': selectedSlotCount <= 0 
              }"
              :disabled="selectedItemCd > 0 || selectedSlotCount <= 0"
              @click="handleUseItem(selectedSlotIndex)"
            >
              <span v-if="selectedItemCd > 0">⌛ 冷却 ({{ selectedItemCd }}s)</span>
              <span v-else-if="selectedSlotCount <= 0">已用尽</span>
              <span v-else>⚡ 立即使用</span>
            </button>
          </div>

          <!-- 属性收益标签排布 -->
          <div class="effect-pills-row">
            <span v-if="selectedItemDef.effect.hunger" class="effect-pill pill-hunger">
              饱食度 {{ selectedItemDef.effect.hunger > 0 ? '+' : '' }}{{ selectedItemDef.effect.hunger }}
            </span>
            <span v-if="selectedItemDef.effect.energy" class="effect-pill pill-energy">
              精力 {{ selectedItemDef.effect.energy > 0 ? '+' : '' }}{{ selectedItemDef.effect.energy }}
            </span>
            <span v-if="selectedItemDef.effect.cleanliness" class="effect-pill pill-clean" :class="{ 'pill-negative': selectedItemDef.effect.cleanliness < 0 }">
              清洁度 {{ selectedItemDef.effect.cleanliness > 0 ? '+' : '' }}{{ selectedItemDef.effect.cleanliness }}
            </span>
            <span v-if="selectedItemDef.effect.health" class="effect-pill pill-health">
              健康值 {{ selectedItemDef.effect.health > 0 ? '+' : '' }}{{ selectedItemDef.effect.health }}
            </span>
            <span v-if="selectedItemDef.effect.cureSick" class="effect-pill pill-cure">
              ✨ 彻底清除生病故障
            </span>
            <span v-if="selectedItemDef.effect.mood" class="effect-pill pill-mood">
              心情 {{ selectedItemDef.effect.mood > 0 ? '+' : '' }}{{ selectedItemDef.effect.mood }}
            </span>
            <span v-if="selectedItemDef.effect.favor" class="effect-pill pill-favor">
              好感度 {{ selectedItemDef.effect.favor > 0 ? '+' : '' }}{{ selectedItemDef.effect.favor }}
            </span>
          </div>

          <!-- 风趣赛博背景文本 -->
          <div class="item-flavor-text" v-if="selectedItemDef.flavorText">
            "{{ selectedItemDef.flavorText }}"
          </div>
        </div>

        <!-- 空白卡片提示 -->
        <div v-else class="item-detail-card card-empty-hint">
          <span class="hint-icon">💡</span>
          <span class="hint-text">点击选中道具卡片查看属性效果，双击格子可快速使用！</span>
        </div>

        <!-- 实时操作反馈飘字 Toast 动画 -->
        <transition name="toast-pop">
          <div v-if="feedbackToast.show" class="cyber-feedback-toast">
            <div class="toast-title">{{ feedbackToast.text }}</div>
            <div v-if="feedbackToast.subText" class="toast-sub">{{ feedbackToast.subText }}</div>
          </div>
        </transition>
      </div>

      <!-- 7. 系统设置 Tab -->
      <div v-if="activeTab === 'settings'" class="tab-pane settings-pane">
        <!-- 键鼠同步开关 -->
        <div class="setting-row">
          <div class="setting-label">
            <span class="setting-title-line">
              <span class="setting-icon">⌨️</span> 键鼠同步显示
            </span>
            <span class="sub-tip">感知键盘输入与鼠标移动/点击，显示赛博霓虹按键标签</span>
          </div>
          <button 
            class="toggle-sync-btn" 
            :class="{ active: isKeyMouseSyncEnabled, paused: !isKeyMouseSyncEnabled }"
            @click="handleToggleKeyMouseSync"
          >
            {{ isKeyMouseSyncEnabled ? '⚡ 键鼠同步已开启' : '⚪ 同步已暂停' }}
          </button>
        </div>

        <div class="setting-divider"></div>

        <!-- 视线跟随灵敏度（关/低/中/高） -->
        <div class="setting-row">
          <div class="setting-label">
            <span class="setting-title-line">
              <span class="setting-icon">👀</span> 视线跟随灵敏度
            </span>
            <span class="sub-tip">调节桌宠注视鼠标的响应幅度（关 / 低 / 中 / 高）</span>
          </div>
          <div class="gaze-sens-group">
            <button
              v-for="opt in GAZE_SENSITIVITY_OPTIONS"
              :key="opt.value"
              type="button"
              class="gaze-sens-btn"
              :class="{ active: gazeSensitivity === opt.value, off: opt.value === 'off' && gazeSensitivity === 'off' }"
              @click="handleSelectGazeSensitivity(opt.value)"
            >
              {{ opt.label }}
            </button>
          </div>
        </div>

        <div class="setting-divider"></div>

        <div class="setting-row">
          <div class="setting-label">
            <span class="setting-title-line">
              <span class="setting-icon">🔊</span> 音效系统
            </span>
            <span class="sub-tip">合成器音效与交互反馈声</span>
          </div>
          <button 
            class="toggle-mute-btn" 
            :class="{ muted: isMuted }"
            @click="handleToggleMute"
          >
            {{ isMuted ? '🔇 当前已静音' : '🔊 音效开启中' }}
          </button>
        </div>

        <div class="setting-divider"></div>

        <div class="window-op-row">
          <button class="sys-btn min-btn" @click="emit('minimize')">
            <span>最小化到任务栏</span>
          </button>
          <button class="sys-btn quit-btn" @click="emit('close-app')">
            <span>退出 SynthPaw</span>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* 控制中心主面板容器：独立模式充满窗口，嵌入模式作为右侧弹性子元素 */
.control-center-panel {
  display: flex;
  flex-direction: column;
  background: rgba(11, 17, 30, 0.96);
  border: 1.5px solid #00f3ff;
  border-radius: 14px;
  box-shadow: 0 0 30px rgba(0, 243, 255, 0.4), 0 10px 40px rgba(0, 0, 0, 0.85);
  backdrop-filter: blur(14px);
  overflow: hidden;
  box-sizing: border-box;
  z-index: 100;
  width: 440px;
  height: 100%;
  max-height: 540px;
}

/* 独立窗口全屏铺满 */
.control-center-panel.standalone-mode {
  width: 100vw;
  height: 100vh;
  max-height: 100vh;
  border-radius: 12px;
}

.drag-header {
  -webkit-app-region: drag;
  cursor: grab;
}

.no-drag {
  -webkit-app-region: no-drag;
}

/* 顶部标题栏 */
.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 14px;
  background: rgba(18, 26, 44, 0.95);
  border-bottom: 1px solid rgba(0, 243, 255, 0.25);
  user-select: none;
}

.header-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: bold;
  color: #00f3ff;
  letter-spacing: 1px;
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.pos-badge {
  font-size: 10px;
  color: #94a3b8;
  background: rgba(255, 255, 255, 0.08);
  padding: 2px 6px;
  border-radius: 4px;
}

.cyber-icon {
  color: #ff007f;
  text-shadow: 0 0 8px #ff007f;
}

.close-card-btn {
  background: transparent;
  border: none;
  color: #94a3b8;
  font-size: 14px;
  cursor: pointer;
  padding: 2px 7px;
  border-radius: 4px;
  transition: all 0.2s;
}

.close-card-btn:hover {
  background: #ff007f;
  color: #ffffff;
  box-shadow: 0 0 8px #ff007f;
}

/* 顶部 Tab 导航栏 */
.tab-nav {
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  background: rgba(13, 20, 36, 0.95);
  border-bottom: 1px solid rgba(0, 243, 255, 0.15);
  padding: 4px;
  gap: 3px;
}

.tab-btn {
  background: transparent;
  border: 1px solid transparent;
  border-radius: 6px;
  color: #94a3b8;
  padding: 6px 2px;
  font-size: 11px;
  cursor: pointer;
  transition: all 0.2s;
  white-space: nowrap;
  text-align: center;
}

.tab-btn:hover {
  color: #00f3ff;
  background: rgba(0, 243, 255, 0.08);
}

.tab-btn.active {
  background: rgba(0, 243, 255, 0.18);
  border-color: #00f3ff;
  color: #ffffff;
  font-weight: bold;
  box-shadow: 0 0 10px rgba(0, 243, 255, 0.35);
}

/* 内容容器与滚动条 */
.card-body {
  flex: 1;
  overflow-y: auto;
  padding: 12px;
  box-sizing: border-box;
}

.custom-scrollbar::-webkit-scrollbar {
  width: 5px;
}
.custom-scrollbar::-webkit-scrollbar-track {
  background: rgba(0, 0, 0, 0.2);
}
.custom-scrollbar::-webkit-scrollbar-thumb {
  background: rgba(0, 243, 255, 0.4);
  border-radius: 3px;
}

.section-title-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 12px;
  font-weight: bold;
  color: #00f3ff;
  margin-bottom: 10px;
  padding-left: 2px;
}

.sub-counter {
  font-size: 10px;
  color: #94a3b8;
}

/* 1. 模型卡片网格 */
.model-cards-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 8px;
}

.model-card {
  display: flex;
  gap: 8px;
  background: rgba(18, 26, 44, 0.75);
  border: 1px solid rgba(0, 243, 255, 0.25);
  border-radius: 8px;
  padding: 8px;
  cursor: pointer;
  transition: all 0.2s;
  position: relative;
}

.model-card:hover {
  background: rgba(22, 33, 56, 0.95);
  border-color: #00f3ff;
  transform: translateY(-2px);
  box-shadow: 0 4px 12px rgba(0, 243, 255, 0.2);
}

.model-card.active {
  background: rgba(0, 243, 255, 0.15);
  border-color: #00f3ff;
  box-shadow: 0 0 14px rgba(0, 243, 255, 0.4);
}

.model-poster-box {
  width: 52px;
  height: 58px;
  background: rgba(0, 0, 0, 0.35);
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  position: relative;
  overflow: hidden;
}

.model-poster-img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  image-rendering: pixelated;
}

.model-emoji-avatar {
  font-size: 28px;
}

.active-badge {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  background: #00f3ff;
  color: #000;
  font-size: 9px;
  font-weight: bold;
  text-align: center;
  padding: 1px 0;
}

.model-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
}

.model-name {
  font-size: 12px;
  font-weight: bold;
  color: #ffffff;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.model-desc {
  font-size: 10px;
  color: #94a3b8;
  margin-top: 2px;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.model-tags {
  display: flex;
  gap: 4px;
  margin-top: 4px;
}

.tag-pill {
  font-size: 9px;
  background: rgba(255, 255, 255, 0.08);
  color: #38bdf8;
  padding: 1px 4px;
  border-radius: 3px;
}

/* 配饰 */
.accessory-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
}

.acc-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  background: rgba(18, 26, 44, 0.8);
  border: 1px solid rgba(0, 243, 255, 0.2);
  border-radius: 6px;
  padding: 8px 6px;
  color: #e2e8f0;
  font-size: 11px;
  cursor: pointer;
  transition: all 0.2s;
}

.acc-btn:hover {
  border-color: #ff007f;
  background: rgba(255, 0, 127, 0.1);
}

.acc-btn.active {
  border-color: #ff007f;
  background: rgba(255, 0, 127, 0.25);
  color: #ffffff;
  font-weight: bold;
  box-shadow: 0 0 10px rgba(255, 0, 127, 0.4);
}

.acc-icon {
  font-size: 14px;
}

/* 3. 本地图片拖拽与上传区 */
.drag-drop-area {
  border: 2px dashed rgba(0, 243, 255, 0.4);
  background: rgba(18, 26, 44, 0.5);
  border-radius: 10px;
  padding: 20px 14px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  cursor: pointer;
  transition: all 0.25s;
}

.drag-drop-area:hover {
  border-color: #00f3ff;
  background: rgba(0, 243, 255, 0.08);
  box-shadow: 0 0 16px rgba(0, 243, 255, 0.25);
}

.upload-icon-large {
  font-size: 32px;
  margin-bottom: 6px;
}

.upload-title {
  font-size: 12px;
  font-weight: bold;
  color: #ffffff;
  margin-bottom: 4px;
}

.upload-sub {
  font-size: 10px;
  color: #94a3b8;
  margin-bottom: 12px;
}

.file-pick-btn {
  background: linear-gradient(135deg, #00f3ff 0%, #0077ff 100%);
  border: none;
  border-radius: 8px;
  color: #0b0f19;
  font-weight: bold;
  font-size: 12px;
  padding: 7px 16px;
  cursor: pointer;
  transition: all 0.2s;
  box-shadow: 0 0 12px rgba(0, 243, 255, 0.4);
}

.file-pick-btn:hover {
  transform: scale(1.03);
  box-shadow: 0 0 18px rgba(0, 243, 255, 0.6);
}

.custom-preview-box {
  margin-top: 12px;
  background: rgba(18, 26, 44, 0.8);
  border: 1px solid rgba(0, 243, 255, 0.3);
  border-radius: 8px;
  padding: 10px;
  display: flex;
  align-items: center;
  gap: 12px;
}

.preview-img-wrapper {
  width: 50px;
  height: 60px;
  background: rgba(0, 0, 0, 0.4);
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  flex-shrink: 0;
}

.preview-thumb {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
}

.preview-ops {
  flex: 1;
}

.preview-label {
  font-size: 11px;
  color: #38bdf8;
  margin-bottom: 6px;
}

.reset-avatar-btn {
  background: rgba(239, 68, 68, 0.15);
  border: 1px solid #ef4444;
  color: #fca5a5;
  border-radius: 6px;
  padding: 4px 10px;
  font-size: 10px;
  cursor: pointer;
  transition: all 0.2s;
}

.reset-avatar-btn:hover {
  background: #ef4444;
  color: #ffffff;
}

/* 缩放按钮 */
.scale-buttons {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
}

.scale-btn {
  background: rgba(18, 26, 44, 0.8);
  border: 1px solid rgba(0, 243, 255, 0.25);
  color: #94a3b8;
  border-radius: 6px;
  padding: 6px 0;
  font-size: 11px;
  cursor: pointer;
  transition: all 0.2s;
}

.scale-btn:hover {
  border-color: #00f3ff;
  color: #00f3ff;
}

.scale-btn.active {
  background: #00f3ff;
  border-color: #00f3ff;
  color: #0b0f19;
  font-weight: bold;
  box-shadow: 0 0 10px rgba(0, 243, 255, 0.5);
}

/* 4. 动作演练网格 */
.action-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 8px;
}

.state-card-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  background: rgba(18, 26, 44, 0.8);
  border: 1px solid rgba(0, 243, 255, 0.25);
  border-radius: 8px;
  padding: 10px 12px;
  cursor: pointer;
  transition: all 0.2s;
  color: #ffffff;
}

.state-card-btn:hover {
  background: rgba(22, 33, 56, 0.95);
  border-color: #00f3ff;
}

.state-card-btn.current {
  background: rgba(0, 243, 255, 0.2);
  border-color: #00f3ff;
  box-shadow: 0 0 12px rgba(0, 243, 255, 0.4);
}

.state-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #94a3b8;
}

.state-dot.idle { background: #00f3ff; box-shadow: 0 0 6px #00f3ff; }
.state-dot.happy { background: #ff007f; box-shadow: 0 0 6px #ff007f; }
.state-dot.walk { background: #10b981; box-shadow: 0 0 6px #10b981; }
.state-dot.bored { background: #f59e0b; box-shadow: 0 0 6px #f59e0b; }
.state-dot.sleep { background: #8b5cf6; box-shadow: 0 0 6px #8b5cf6; }
.state-dot.speak { background: #38bdf8; box-shadow: 0 0 6px #38bdf8; }
.state-dot.drag { background: #ef4444; box-shadow: 0 0 6px #ef4444; }
.state-dot.sick { background: #ff0055; box-shadow: 0 0 8px #ff0055; }

.state-title {
  font-size: 11px;
  font-weight: bold;
}

/* 5. 机体动力状态与监控 */
.stats-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 8px;
}

.stat-card {
  background: rgba(18, 26, 44, 0.8);
  border: 1px solid rgba(0, 243, 255, 0.2);
  border-radius: 8px;
  padding: 8px 10px;
}

.stat-title {
  display: flex;
  justify-content: space-between;
  font-size: 10px;
  color: #94a3b8;
}

.stat-tier {
  color: #00f3ff;
}

.stat-val-row {
  display: flex;
  align-items: baseline;
  gap: 3px;
  margin: 4px 0;
}

.stat-num {
  font-size: 16px;
  font-weight: bold;
  color: #ffffff;
}

.stat-unit {
  font-size: 9px;
  color: #64748b;
}

.stat-progress-track {
  height: 4px;
  background: rgba(255, 255, 255, 0.1);
  border-radius: 2px;
  overflow: hidden;
}

.stat-progress-fill {
  height: 100%;
  border-radius: 2px;
  transition: width 0.3s;
}

.favor-fill { background: linear-gradient(90deg, #ff007f, #ff758c); }
.energy-fill { background: linear-gradient(90deg, #00f3ff, #38bdf8); }
.hunger-fill { background: linear-gradient(90deg, #10b981, #34d399); }
.cleanliness-fill { background: linear-gradient(90deg, #06b6d4, #22d3ee); }
.health-fill { background: linear-gradient(90deg, #10b981, #4ade80); }
.health-fill.is-danger { background: linear-gradient(90deg, #ef4444, #f87171); }
.mood-fill { background: linear-gradient(90deg, #f59e0b, #fbbf24); }

.stat-card.card-warn {
  border-color: rgba(245, 158, 11, 0.4);
}
.stat-card.card-danger {
  border-color: rgba(239, 68, 68, 0.5);
  background: rgba(36, 15, 25, 0.85);
  box-shadow: 0 0 10px rgba(239, 68, 68, 0.2);
}
.tier-warn { color: #f59e0b !important; }
.tier-danger { color: #ef4444 !important; font-weight: bold; }
.text-danger { color: #ff4d4f !important; }

/* 生病警告 Banner */
.sick-alert-banner {
  display: flex;
  align-items: center;
  gap: 10px;
  background: linear-gradient(90deg, rgba(239, 68, 68, 0.22), rgba(185, 28, 28, 0.12));
  border: 1px solid #ef4444;
  border-radius: 8px;
  padding: 8px 12px;
  margin-bottom: 10px;
  animation: pulse-border 1.8s infinite alternate;
}
.sick-alert-banner.critical-banner {
  background: linear-gradient(90deg, rgba(220, 38, 38, 0.4), rgba(153, 27, 27, 0.25));
  border: 1px solid #ff1a1a;
  box-shadow: 0 0 15px rgba(255, 0, 0, 0.5);
}

@keyframes pulse-border {
  from { box-shadow: 0 0 4px rgba(239, 68, 68, 0.3); }
  to { box-shadow: 0 0 14px rgba(239, 68, 68, 0.7); }
}

.alert-pulse-icon {
  font-size: 20px;
  animation: shake-head 0.8s infinite;
}

@keyframes shake-head {
  0%, 100% { transform: rotate(0); }
  25% { transform: rotate(-8deg); }
  75% { transform: rotate(8deg); }
}

.alert-info {
  display: flex;
  flex-direction: column;
}

.alert-title {
  font-size: 11px;
  font-weight: bold;
  color: #ff6b6b;
}

.alert-desc {
  font-size: 9px;
  color: #fca5a5;
  margin-top: 2px;
  line-height: 1.3;
}

.quick-interact-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin-top: 10px;
}

.interact-action-btn {
  background: rgba(18, 26, 44, 0.9);
  border: 1px solid rgba(0, 243, 255, 0.3);
  color: #ffffff;
  border-radius: 8px;
  padding: 8px 0;
  font-size: 11px;
  font-weight: bold;
  cursor: pointer;
  transition: all 0.2s;
}

.interact-action-btn.bath-btn {
  border-color: rgba(6, 182, 212, 0.4);
}
.interact-action-btn.bath-btn:hover:not(:disabled) {
  background: rgba(6, 182, 212, 0.2);
  border-color: #22d3ee;
  box-shadow: 0 0 10px rgba(34, 211, 238, 0.4);
}

.interact-action-btn.treat-btn {
  border-color: rgba(239, 68, 68, 0.4);
}
.interact-action-btn.treat-btn.is-urgent {
  animation: pulse-urgent 1.2s infinite;
}
@keyframes pulse-urgent {
  0%, 100% { border-color: #ef4444; box-shadow: 0 0 4px #ef4444; }
  50% { border-color: #ff8888; box-shadow: 0 0 14px rgba(239, 68, 68, 0.7); }
}
.interact-action-btn.treat-btn:hover:not(:disabled) {
  background: rgba(239, 68, 68, 0.2);
  border-color: #ef4444;
  box-shadow: 0 0 10px rgba(239, 68, 68, 0.4);
}

.interact-action-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
  filter: grayscale(0.5);
}

.interact-action-btn:hover {
  background: rgba(0, 243, 255, 0.15);
  border-color: #00f3ff;
  box-shadow: 0 0 10px rgba(0, 243, 255, 0.3);
}

.system-monitor-section {
  margin-top: 12px;
  background: rgba(18, 26, 44, 0.7);
  border: 1px solid rgba(0, 243, 255, 0.2);
  border-radius: 8px;
  padding: 10px;
}

.section-badge-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 11px;
  margin-bottom: 8px;
}

.sys-title {
  color: #00f3ff;
  font-weight: bold;
}

.thermal-status-tag {
  font-size: 9px;
  padding: 1px 6px;
  border-radius: 4px;
}

.status-cool { background: rgba(16, 185, 129, 0.2); color: #34d399; }
.status-hot { background: rgba(245, 158, 11, 0.2); color: #fbbf24; }
.status-overload { background: rgba(239, 68, 68, 0.25); color: #f87171; }

.sys-meter-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.sys-meter-box {
  background: rgba(11, 17, 30, 0.6);
  border-radius: 6px;
  padding: 6px 8px;
}

.sys-meter-label {
  display: flex;
  justify-content: space-between;
  font-size: 10px;
  color: #94a3b8;
  margin-bottom: 4px;
}

.sys-val { font-weight: bold; color: #ffffff; }
.val-red { color: #ef4444; }
.val-orange { color: #f59e0b; }

.sys-track {
  height: 4px;
  background: rgba(255, 255, 255, 0.1);
  border-radius: 2px;
  overflow: hidden;
}

.sys-bar {
  height: 100%;
  border-radius: 2px;
  transition: width 0.3s;
}

.bar-cyan { background: #00f3ff; }
.bar-orange { background: #f59e0b; }
.bar-red { background: #ef4444; }
.bar-magenta { background: #ff007f; }

/* 6. 系统设置 */
.setting-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 0;
}

.setting-label {
  display: flex;
  flex-direction: column;
}

.sub-tip {
  font-size: 10px;
  color: #64748b;
  margin-top: 2px;
}

.setting-title-line {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: bold;
  color: #f1f5f9;
}

.toggle-sync-btn {
  background: rgba(0, 243, 255, 0.15);
  border: 1px solid #00f3ff;
  color: #00f3ff;
  border-radius: 6px;
  padding: 6px 12px;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
  box-shadow: 0 0 8px rgba(0, 243, 255, 0.2);
  white-space: nowrap;
}

.toggle-sync-btn.active:hover {
  background: rgba(0, 243, 255, 0.28);
  box-shadow: 0 0 14px rgba(0, 243, 255, 0.45);
}

.toggle-sync-btn.paused {
  background: rgba(148, 163, 184, 0.15);
  border-color: #64748b;
  color: #94a3b8;
  box-shadow: none;
}

.gaze-sens-group {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px;
  border-radius: 7px;
  background: rgba(15, 23, 42, 0.75);
  border: 1px solid rgba(100, 116, 139, 0.45);
}

.gaze-sens-btn {
  background: transparent;
  border: 1px solid transparent;
  color: #94a3b8;
  border-radius: 5px;
  padding: 4px 9px;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.18s;
  white-space: nowrap;
}

.gaze-sens-btn:hover {
  color: #e2e8f0;
  background: rgba(148, 163, 184, 0.15);
}

.gaze-sens-btn.active {
  background: rgba(0, 243, 255, 0.18);
  border-color: #00f3ff;
  color: #00f3ff;
  box-shadow: 0 0 8px rgba(0, 243, 255, 0.25);
}

.gaze-sens-btn.active.off {
  background: rgba(148, 163, 184, 0.2);
  border-color: #64748b;
  color: #cbd5e1;
  box-shadow: none;
}

.toggle-mute-btn {
  background: rgba(0, 243, 255, 0.15);
  border: 1px solid #00f3ff;
  color: #00f3ff;
  border-radius: 6px;
  padding: 6px 12px;
  font-size: 11px;
  cursor: pointer;
  transition: all 0.2s;
}

.toggle-mute-btn.muted {
  background: rgba(239, 68, 68, 0.15);
  border-color: #ef4444;
  color: #fca5a5;
}

.setting-divider {
  height: 1px;
  background: rgba(0, 243, 255, 0.15);
  margin: 12px 0;
}

.window-op-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.sys-btn {
  border: none;
  border-radius: 6px;
  padding: 8px 0;
  font-size: 11px;
  font-weight: bold;
  cursor: pointer;
  transition: all 0.2s;
}

.min-btn {
  background: rgba(255, 255, 255, 0.08);
  color: #e2e8f0;
}

.min-btn:hover {
  background: rgba(255, 255, 255, 0.15);
}

.quit-btn {
  background: rgba(239, 68, 68, 0.2);
  color: #f87171;
  border: 1px solid rgba(239, 68, 68, 0.4);
}

.quit-btn:hover {
  background: #ef4444;
  color: #ffffff;
}

.pane-hint {
  font-size: 10px;
  color: #64748b;
  text-align: center;
  margin-top: 10px;
}

/* ==================== 赛博背包专用样式 ==================== */
.backpack-pane {
  display: flex;
  flex-direction: column;
  gap: 10px;
  animation: fadeIn 0.25s ease-out;
}

.backpack-toolbar {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  background: rgba(15, 23, 42, 0.7);
  border: 1px solid rgba(0, 243, 255, 0.2);
  border-radius: 8px;
  padding: 6px 8px;
}

.category-filter-chips {
  display: flex;
  gap: 4px;
}

.filter-chip {
  background: rgba(30, 41, 59, 0.6);
  border: 1px solid rgba(148, 163, 184, 0.2);
  color: #94a3b8;
  font-size: 10px;
  padding: 3px 8px;
  border-radius: 12px;
  cursor: pointer;
  transition: all 0.2s;
}

.filter-chip:hover {
  background: rgba(0, 243, 255, 0.15);
  color: #e2e8f0;
  border-color: rgba(0, 243, 255, 0.4);
}

.filter-chip.active {
  background: rgba(0, 243, 255, 0.25);
  color: #00f3ff;
  border-color: #00f3ff;
  box-shadow: 0 0 8px rgba(0, 243, 255, 0.3);
  font-weight: bold;
}

.backpack-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}

.capacity-pill {
  display: flex;
  align-items: center;
  gap: 4px;
  background: rgba(0, 0, 0, 0.4);
  border: 1px solid rgba(0, 243, 255, 0.25);
  border-radius: 10px;
  padding: 2px 7px;
  font-size: 10px;
  color: #94a3b8;
}

.capacity-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: #00f3ff;
  box-shadow: 0 0 4px #00f3ff;
}

.capacity-pill.is-full {
  border-color: #ef4444;
  color: #fca5a5;
}

.capacity-pill.is-full .capacity-dot {
  background: #ef4444;
  box-shadow: 0 0 4px #ef4444;
}

.tool-btn {
  background: rgba(30, 41, 59, 0.8);
  border: 1px solid rgba(0, 243, 255, 0.3);
  color: #00f3ff;
  font-size: 10px;
  padding: 3px 7px;
  border-radius: 5px;
  cursor: pointer;
  transition: all 0.15s;
}

.tool-btn:hover {
  background: rgba(0, 243, 255, 0.2);
  transform: translateY(-1px);
  box-shadow: 0 0 6px rgba(0, 243, 255, 0.35);
}

.airdrop-btn {
  background: rgba(245, 158, 11, 0.15);
  border-color: rgba(245, 158, 11, 0.4);
  color: #fbbf24;
}

.airdrop-btn:hover {
  background: rgba(245, 158, 11, 0.3);
  box-shadow: 0 0 6px rgba(245, 158, 11, 0.4);
}

/* 20 格背包网格 */
.inventory-grid-wrap {
  background: rgba(10, 16, 26, 0.85);
  border: 1px solid rgba(0, 243, 255, 0.2);
  border-radius: 10px;
  padding: 8px;
  box-shadow: inset 0 0 15px rgba(0, 0, 0, 0.5);
}

.inventory-grid {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 7px;
}

.inventory-slot {
  position: relative;
  aspect-ratio: 1 / 1;
  background: rgba(20, 30, 48, 0.6);
  border: 1px solid rgba(148, 163, 184, 0.2);
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.18s cubic-bezier(0.16, 1, 0.3, 1);
  overflow: hidden;
  user-select: none;
}

.inventory-slot:hover {
  border-color: rgba(0, 243, 255, 0.5);
  background: rgba(30, 45, 70, 0.75);
  transform: translateY(-1px);
  box-shadow: 0 0 8px rgba(0, 243, 255, 0.25);
}

.inventory-slot.is-selected {
  border-color: #00f3ff !important;
  background: rgba(0, 243, 255, 0.18) !important;
  box-shadow: 0 0 12px rgba(0, 243, 255, 0.6), inset 0 0 6px rgba(0, 243, 255, 0.3) !important;
  transform: scale(1.04);
  z-index: 2;
}

.inventory-slot.is-empty {
  background: rgba(15, 23, 42, 0.4);
  border-style: dashed;
  border-color: rgba(148, 163, 184, 0.15);
}

.inventory-slot.is-empty:hover {
  border-style: solid;
  border-color: rgba(0, 243, 255, 0.3);
}

.inventory-slot.is-dimmed {
  opacity: 0.35;
  filter: grayscale(0.5);
}

/* 空格十字瞄准准星 */
.slot-empty-crosshair {
  position: absolute;
  width: 12px;
  height: 12px;
  pointer-events: none;
}

.slot-empty-crosshair::before,
.slot-empty-crosshair::after {
  content: '';
  position: absolute;
  background: rgba(148, 163, 184, 0.18);
}

.slot-empty-crosshair::before {
  top: 5px;
  left: 0;
  width: 12px;
  height: 2px;
}

.slot-empty-crosshair::after {
  top: 0;
  left: 5px;
  width: 2px;
  height: 12px;
}

.slot-index-hint {
  position: absolute;
  top: 2px;
  left: 4px;
  font-size: 8px;
  color: rgba(148, 163, 184, 0.35);
  font-family: monospace;
}

/* 道具图标 */
.slot-item-icon {
  font-size: 26px;
  filter: drop-shadow(0 2px 4px rgba(0, 0, 0, 0.5));
  transition: transform 0.15s;
}

.inventory-slot:hover .slot-item-icon {
  transform: scale(1.1);
}

/* 稀有度指示光条 */
.slot-rarity-strip {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  height: 2px;
}

.slot-rarity-strip.common { background: #10b981; box-shadow: 0 0 4px #10b981; }
.slot-rarity-strip.rare { background: #00f3ff; box-shadow: 0 0 5px #00f3ff; }
.slot-rarity-strip.epic { background: #c040fd; box-shadow: 0 0 6px #c040fd; }
.slot-rarity-strip.legendary { background: #f59e0b; box-shadow: 0 0 8px #f59e0b; }

.inventory-slot.rarity-common { border-color: rgba(16, 185, 129, 0.35); }
.inventory-slot.rarity-rare { border-color: rgba(0, 243, 255, 0.45); }
.inventory-slot.rarity-epic { border-color: rgba(192, 64, 253, 0.5); }
.inventory-slot.rarity-legendary { border-color: rgba(245, 158, 11, 0.6); }

/* 堆叠角标 */
.slot-count-badge {
  position: absolute;
  bottom: 3px;
  right: 4px;
  background: rgba(0, 0, 0, 0.75);
  border: 1px solid rgba(255, 255, 255, 0.15);
  color: #f1f5f9;
  font-size: 9px;
  font-weight: bold;
  padding: 1px 4px;
  border-radius: 4px;
  font-family: monospace;
}

/* 冷却遮罩 */
.slot-cd-overlay {
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, 0.7);
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 7px;
  backdrop-filter: blur(1px);
}

.slot-cd-text {
  font-size: 11px;
  color: #ffaa00;
  font-weight: bold;
  font-family: monospace;
  animation: pulse 1s infinite alternate;
}

/* 道具详情卡片 */
.item-detail-card {
  background: rgba(15, 23, 42, 0.85);
  border: 1px solid rgba(0, 243, 255, 0.25);
  border-radius: 10px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.4);
}

.item-detail-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.item-identity {
  display: flex;
  align-items: center;
  gap: 10px;
}

.detail-icon {
  font-size: 30px;
  background: rgba(0, 0, 0, 0.4);
  border: 1px solid rgba(0, 243, 255, 0.25);
  border-radius: 8px;
  padding: 4px 6px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.detail-name-wrap {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.detail-name-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.detail-name {
  font-size: 13px;
  font-weight: bold;
  color: #f8fafc;
}

.rarity-badge {
  font-size: 9px;
  padding: 1px 5px;
  border-radius: 4px;
  font-weight: bold;
}

.rarity-badge.common { background: rgba(16, 185, 129, 0.2); color: #34d399; border: 1px solid rgba(16, 185, 129, 0.4); }
.rarity-badge.rare { background: rgba(0, 243, 255, 0.2); color: #00f3ff; border: 1px solid rgba(0, 243, 255, 0.4); }
.rarity-badge.epic { background: rgba(192, 64, 253, 0.2); color: #d8b4fe; border: 1px solid rgba(192, 64, 253, 0.4); }
.rarity-badge.legendary { background: rgba(245, 158, 11, 0.2); color: #fbbf24; border: 1px solid rgba(245, 158, 11, 0.4); }

.category-badge {
  font-size: 9px;
  background: rgba(255, 255, 255, 0.08);
  color: #94a3b8;
  padding: 1px 5px;
  border-radius: 4px;
}

.detail-stock {
  font-size: 10px;
  color: #64748b;
}

.detail-stock strong {
  color: #00f3ff;
}

/* 立即使用按钮 */
.use-item-btn {
  background: linear-gradient(135deg, #00f3ff 0%, #0077ff 100%);
  border: none;
  color: #020617;
  font-size: 11px;
  font-weight: bold;
  padding: 7px 14px;
  border-radius: 6px;
  cursor: pointer;
  transition: all 0.2s;
  box-shadow: 0 0 10px rgba(0, 243, 255, 0.4);
  flex-shrink: 0;
}

.use-item-btn:hover:not(:disabled) {
  transform: translateY(-1px);
  box-shadow: 0 0 15px rgba(0, 243, 255, 0.7);
  background: linear-gradient(135deg, #33f6ff 0%, #1e88ff 100%);
}

.use-item-btn.btn-cooling,
.use-item-btn:disabled {
  background: rgba(51, 65, 85, 0.6) !important;
  color: #94a3b8 !important;
  box-shadow: none !important;
  cursor: not-allowed;
}

/* 属性效果标签组 */
.effect-pills-row {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.effect-pill {
  font-size: 10px;
  padding: 2px 7px;
  border-radius: 4px;
  font-weight: 500;
  display: inline-flex;
  align-items: center;
}

.pill-hunger { background: rgba(249, 115, 22, 0.15); color: #fb923c; border: 1px solid rgba(249, 115, 22, 0.3); }
.pill-energy { background: rgba(234, 179, 8, 0.15); color: #fde047; border: 1px solid rgba(234, 179, 8, 0.3); }
.pill-clean { background: rgba(56, 189, 248, 0.15); color: #38bdf8; border: 1px solid rgba(56, 189, 248, 0.3); }
.pill-clean.pill-negative { background: rgba(239, 68, 68, 0.15); color: #f87171; border-color: rgba(239, 68, 68, 0.3); }
.pill-health { background: rgba(239, 68, 68, 0.15); color: #f87171; border: 1px solid rgba(239, 68, 68, 0.3); }
.pill-cure { background: rgba(168, 85, 247, 0.2); color: #e9d5ff; border: 1px solid rgba(168, 85, 247, 0.4); font-weight: bold; }
.pill-mood { background: rgba(236, 72, 153, 0.15); color: #f472b6; border: 1px solid rgba(236, 72, 153, 0.3); }
.pill-favor { background: rgba(0, 243, 255, 0.15); color: #67e8f9; border: 1px solid rgba(0, 243, 255, 0.3); }

.item-flavor-text {
  font-size: 10px;
  color: #64748b;
  font-style: italic;
  line-height: 1.4;
  border-left: 2px solid rgba(0, 243, 255, 0.3);
  padding-left: 6px;
}

.card-empty-hint {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  gap: 8px;
  color: #64748b;
  font-size: 11px;
  padding: 16px;
}

/* 飘字 Toast 动画 */
.cyber-feedback-toast {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  background: rgba(15, 23, 42, 0.95);
  border: 1px solid #00f3ff;
  border-radius: 8px;
  padding: 10px 18px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  box-shadow: 0 0 20px rgba(0, 243, 255, 0.5);
  pointer-events: none;
  z-index: 50;
  text-align: center;
}

.toast-title {
  color: #00f3ff;
  font-size: 12px;
  font-weight: bold;
}

.toast-sub {
  color: #4ade80;
  font-size: 11px;
  font-weight: 500;
}

.toast-pop-enter-active,
.toast-pop-leave-active {
  transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1);
}

.toast-pop-enter-from {
  opacity: 0;
  transform: translate(-50%, -40%) scale(0.9);
}

.toast-pop-leave-to {
  opacity: 0;
  transform: translate(-50%, -60%) scale(0.9);
}

/* 动力面板中的快捷背包按钮 */
.bag-shortcut-btn {
  background: rgba(0, 243, 255, 0.15) !important;
  border-color: rgba(0, 243, 255, 0.4) !important;
  color: #00f3ff !important;
}

.bag-shortcut-btn:hover {
  background: rgba(0, 243, 255, 0.3) !important;
  box-shadow: 0 0 8px rgba(0, 243, 255, 0.4) !important;
}
</style>
