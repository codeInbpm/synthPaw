import { ref } from 'vue';
import type { PetState } from '../state-machine/types';

export const DEFAULT_MODEL_ID = 'shinchan';

// 清单为空时的占位（index.json 读取失败时不会渲染出任何东西，但也不会抛错）
const EMPTY_MODEL: PetModelMeta = {
  id: '',
  name: '模型未加载',
  description: '未找到 public/models/index.json',
  renderer: 'spritesheet',
};

export interface PetModelMeta {
  id: string;
  name: string;
  description: string;
  /** 头层图片：存在时该模型会做真正的转头（只转头部图层） */
  headLayer?: string;
  /** 挖空头部的身体图，仅在有 headLayer 时使用 */
  bodyLayer?: string;
  /** 颈部轴心，形如 "49.7% 49.5%" */
  headPivot?: string;
  renderer: 'spritesheet';
  kind?: string;
  spritesheet?: string;
  poster?: string;
  preview?: string;
  eyesSheet?: string;
  hasEyes?: boolean;
  cellWidth?: number;
  cellHeight?: number;
  avatarIcon?: string;
  tags?: string[];
}

export interface AccessoryMeta {
  id: string;
  name: string;
  icon: string;
  description: string;
}

export const PRESET_ACCESSORIES: AccessoryMeta[] = [
  {
    id: 'none',
    name: '无配饰',
    icon: '❌',
    description: '保持原汁原味',
  },
  {
    id: 'halo',
    name: '天使光环',
    icon: '😇',
    description: '头顶悬浮的金色霓虹天使光环',
  },
  {
    id: 'glasses',
    name: '极客墨镜',
    icon: '🕶️',
    description: '炫酷像素特工黑墨镜',
  },
  {
    id: 'cat-ears',
    name: '猫耳耳机',
    icon: '🎧',
    description: '电竞粉光猫耳头戴式耳机',
  },
  {
    id: 'basketball',
    name: '随身篮球',
    icon: '🏀',
    description: '随身携带小篮球，坤坤专属绝配',
  },
  {
    id: 'ribbon',
    name: '甜心蝴蝶结',
    icon: '🎀',
    description: '可爱的红色丝绸大蝴蝶结',
  },
];

// Codex Spritesheet 行与帧映射
export const CODEX_ANIMATION_MAP: Record<PetState, { row: number; frames: number; frameDurationMs: number }> = {
  idle: { row: 0, frames: 6, frameDurationMs: 180 },
  walk: { row: 1, frames: 8, frameDurationMs: 130 },
  happy: { row: 4, frames: 5, frameDurationMs: 140 }, // jumping
  bored: { row: 6, frames: 6, frameDurationMs: 220 }, // waiting
  sleep: { row: 5, frames: 8, frameDurationMs: 250 }, // failed/lying
  speak: { row: 8, frames: 6, frameDurationMs: 160 }, // review
  drag: { row: 4, frames: 5, frameDurationMs: 120 }, // jumping in air
  sick: { row: 5, frames: 8, frameDurationMs: 280 }, // failed/sick 虚弱低迷
  typing: { row: 1, frames: 8, frameDurationMs: 100 }, // 敲键盘：快速敏捷踏步/敲打占位
  mouseMove: { row: 8, frames: 6, frameDurationMs: 130 }, // 鼠标移动：专注交互/手部探出占位
  mouseClick: { row: 4, frames: 5, frameDurationMs: 110 }, // 鼠标点击：敏捷下压动作占位
};

function normalizeExternalModel(raw: any): PetModelMeta {
  return {
    id: String(raw.id || ''),
    name: String(raw.name || raw.id || '未命名模型'),
    description: String(raw.description || ''),
    renderer: 'spritesheet',
    kind: raw.kind ? String(raw.kind) : undefined,
    spritesheet: raw.spritesheet ? String(raw.spritesheet) : undefined,
    poster: raw.poster ? String(raw.poster) : undefined,
    preview: raw.preview ? String(raw.preview) : undefined,
    eyesSheet: raw.eyesSheet ? String(raw.eyesSheet) : undefined,
    hasEyes: Boolean(raw.hasEyes),
    headLayer: raw.headLayer ? String(raw.headLayer) : undefined,
    bodyLayer: raw.bodyLayer ? String(raw.bodyLayer) : undefined,
    headPivot: raw.headPivot ? String(raw.headPivot) : undefined,
    cellWidth: Number(raw.cellWidth) || 192,
    cellHeight: Number(raw.cellHeight) || 208,
    avatarIcon: raw.avatarIcon ? String(raw.avatarIcon) : undefined,
    tags: Array.isArray(raw.tags) ? raw.tags.map(String) : undefined,
  };
}

class ModelManager {
  // 动态模型清单（全部来自 public/models/index.json，加模型不需要改代码）
  public models = ref<PetModelMeta[]>([]);
  public isModelsLoaded = ref<boolean>(false);

  // 当前模型
  public currentModelId = ref<string>(DEFAULT_MODEL_ID);
  // 当前挂件/配饰
  public currentAccessoryId = ref<string>('none');
  // 自定义本地图片立绘
  public customAvatarUrl = ref<string | null>(null);

  constructor() {
    this.loadModels();
    this.loadFromStorage();
  }

  public async loadModels(): Promise<void> {
    let rawList: any[] = [];
    try {
      if ((window as any).electronAPI?.getModels) {
        const res = await (window as any).electronAPI.getModels();
        if (Array.isArray(res)) {
          rawList = res;
        }
      } else {
        const resp = await fetch('/models/index.json');
        if (resp.ok) {
          const json = await resp.json();
          if (Array.isArray(json)) {
            rawList = json;
          }
        }
      }
    } catch (e) {
      console.warn('[ModelManager] Failed to load models index:', e);
    }

    this.models.value = rawList.map(normalizeExternalModel).filter((m) => m.id);
    if (!this.models.value.length) {
      console.warn('[ModelManager] 模型清单为空，检查 public/models/index.json');
    } else if (!this.models.value.some((m) => m.id === this.currentModelId.value)) {
      // 存的是已被删掉的模型（如旧版猫娘）→ 回落到清单第一个
      this.currentModelId.value = this.models.value[0].id;
    }
    this.isModelsLoaded.value = true;
  }

  public get currentModel(): PetModelMeta {
    const list = this.models.value;
    return list.find((m) => m.id === this.currentModelId.value) || list[0] || EMPTY_MODEL;
  }

  public get currentAccessory(): AccessoryMeta {
    return PRESET_ACCESSORIES.find((a) => a.id === this.currentAccessoryId.value) || PRESET_ACCESSORIES[0];
  }

  // 切换模型（persist=false 用于自检/审计，避免把临时切换写进用户配置）
  public setModel(modelId: string, persist = true) {
    this.currentModelId.value = modelId;
    if (persist) this.saveToStorage();
  }

  // 切换配饰
  public setAccessory(accId: string) {
    this.currentAccessoryId.value = accId;
    this.saveToStorage();
  }

  // 设置本地自定义立绘图片
  public setCustomAvatar(url: string | null) {
    this.customAvatarUrl.value = url;
    this.saveToStorage();
  }

  // 持久化存储
  public async saveToStorage() {
    const data = {
      modelId: this.currentModelId.value,
      accessoryId: this.currentAccessoryId.value,
      customAvatarUrl: this.customAvatarUrl.value || '',
    };

    try {
      localStorage.setItem('synthpaw_model_state', JSON.stringify(data));
    } catch (e) {
      console.warn('localStorage error', e);
    }

    if ((window as any).electronAPI?.setStore) {
      try {
        await (window as any).electronAPI.setStore('pet.modelState', data);
      } catch (e) {
        console.warn('electron store error', e);
      }
    }
  }

  // 加载持久化数据
  public async loadFromStorage() {
    let loaded = false;
    if ((window as any).electronAPI?.getStore) {
      try {
        const stored = await (window as any).electronAPI.getStore('pet.modelState');
        if (stored) {
          if (stored.modelId) this.currentModelId.value = stored.modelId;
          if (stored.accessoryId) this.currentAccessoryId.value = stored.accessoryId;
          if (stored.customAvatarUrl) this.customAvatarUrl.value = stored.customAvatarUrl;
          loaded = true;
        }
      } catch (e) {
        console.warn('Load electron store modelState failed', e);
      }
    }

    if (!loaded) {
      try {
        const local = localStorage.getItem('synthpaw_model_state');
        if (local) {
          const parsed = JSON.parse(local);
          if (parsed.modelId) this.currentModelId.value = parsed.modelId;
          if (parsed.accessoryId) this.currentAccessoryId.value = parsed.accessoryId;
          if (parsed.customAvatarUrl) this.customAvatarUrl.value = parsed.customAvatarUrl;
        }
      } catch (e) {
        console.warn('Load localStorage modelState failed', e);
      }
    }
  }
}

export const modelManager = new ModelManager();
