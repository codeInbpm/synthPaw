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
  /** 无头层模型去眼珠后的底图，仅在无 headLayer 且有 eyesLayer 时使用 */
  noEyesBaseLayer?: string;
  /** 动态眼球层，随鼠标移动实现眼神专注 */
  eyesLayer?: string;
  /** 颈部轴心，形如 "49.7% 49.5%" */
  headPivot?: string;
  /** 原图默认朝向：left / right 支持水平翻面，front 不翻面 */
  facing?: 'left' | 'right' | 'front';
  renderer: 'spritesheet';
  kind?: string;
  spritesheet?: string;
  poster?: string;
  preview?: string;
  cellWidth?: number;
  cellHeight?: number;
  avatarIcon?: string;
  tags?: string[];
  /**
   * 键鼠道具怎么演。
   * desk  身前摆键盘与鼠标（能让人读出「它在跟你一起干活」）
   * float 只让键帽从身上飘出（无手角色，别硬塞键盘）
   * off   完全不出道具
   * 不填按 desk 处理。
   */
  inputRig?: 'desk' | 'float' | 'off';
  /** 打字 / 点击各播哪一行。不填回落到 idle 行，绝不借用 walk / jump 行。 */
  inputPose?: { typing?: number; click?: number };
  /**
   * 转头增益（默认 1）。给「头层以大面积白色/浅色为主」的模型调小：
   * 这类切片转到 15° 以上时，脖颈色块会与身体糊成一片，看着像被拧坏。
   */
  yawGain?: number;
  /**
   * 手沿高度占 cell 高度的比例（0-1）—— 角色自己的手停在哪条横线上。
   * 键盘顶边压在这条线上：手被键盘后沿切掉一截，看起来就是「手搭在键盘上」。
   */
  handLine?: number;
  /**
   * 上身最宽处（含手臂）占 cell 宽度的比例。
   * 键盘宽度按它算，保证键盘左右两端正好垫在角色两只手下，
   * 而不是画一块比角色还窄、谁也不挨着的板子。
   */
  bodyWidth?: number;
  /** 无道具档：键帽从身体哪个高度飘出（占 cell 高度的比例，默认 0.58 约胸口） */
  floatLine?: number;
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

/**
 * Codex 标准图集每行的真实帧数（8 列布局，所有模型一致）。
 * 拼图时按行取帧数，否则借用别的行会多播几格空白，循环里会闪一下。
 */
export const CODEX_ROW_FRAMES = [6, 8, 8, 4, 5, 8, 6, 6, 6];

/** 舞台高度：CyberAnimePet 容器固定 220×250，模型在中间垂直居中 */
export const STAGE_HEIGHT = 250;

/**
 * 手沿（手停住的那条横线）在舞台里的位置，0 为舞台顶部、1 为底部。
 * 键盘、键帽发射点、点击气泡全都从这里算，换模型只改 handLine 一个数。
 */
export function resolveHandRatio(model: PetModelMeta): number {
  const cellH = model.cellHeight || 208;
  const top = (STAGE_HEIGHT - cellH) / 2;
  const line = typeof model.handLine === 'number' ? model.handLine : 0.8;
  return Math.min(1, Math.max(0, (top + line * cellH) / STAGE_HEIGHT));
}

/** 舞台宽度：CyberAnimePet 容器固定 220×250 */
export const STAGE_WIDTH = 220;

/** 键盘/鼠标躺平的角度（度），越大越像俯视桌面 */
export const KB_TILT = 46;

export interface DeskMetrics {
  /** 手沿距舞台顶部，0-1 */
  handY: number;
  /** 键盘像素尺寸 */
  kbW: number;
  kbH: number;
  /** 键盘 bottom（占舞台高度的百分比，字符串带 %） */
  kbBottom: string;
  /** 鼠标像素尺寸 */
  mouseW: number;
  mouseH: number;
  /** 鼠标 left / bottom（百分比字符串） */
  mouseLeft: string;
  mouseBottom: string;
}

/**
 * 键鼠道具的几何全部在这里算，组件只负责摆。
 *
 * 核心约定：键盘顶边 = 手沿线，键盘宽度 ≈ 角色上身宽度。
 * 这样角色的两只手刚好落在键盘左右末端，键盘把前臂挡住一小截，
 * 视觉上就是「手在键盘上」——不再需要往键盘上贴两只假手。
 */
export function resolveDeskMetrics(model: PetModelMeta): DeskMetrics {
  const cellW = model.cellWidth || 192;
  const handY = resolveHandRatio(model);

  const bodyW = typeof model.bodyWidth === 'number' ? model.bodyWidth : 0.6;
  const kbW = Math.round(Math.min(154, Math.max(96, bodyW * cellW * 1.06)));
  const kbH = Math.round(kbW * 0.335);

  // 键盘不是贴在屏幕上的矩形，而是躺在「桌面」上：绕底边向后仰 TILT 度。
  // 仰起来之后视觉高度只有 h*cosθ，所以底边要按这个高度反推，
  // 才能让键盘的【后沿】正好压在手沿线上——手就落在键区里了。
  const visualH = kbH * Math.cos((KB_TILT * Math.PI) / 180);
  const kbBottomPct = (1 - handY) * 100 - (visualH / STAGE_HEIGHT) * 100;

  const mouseH = Math.round(kbH * 0.92);
  const mouseW = Math.round(mouseH * 0.68);
  // 鼠标摆在键盘左端外侧，和键盘落在同一条台面线上（再往下探一点点，形成前后关系）
  const mouseLeftPx = (STAGE_WIDTH - kbW) / 2 - mouseW - 6;

  return {
    handY,
    kbW,
    kbH,
    kbBottom: `${kbBottomPct.toFixed(2)}%`,
    mouseW,
    mouseH,
    mouseLeft: `${Math.max(2, (mouseLeftPx / STAGE_WIDTH) * 100).toFixed(2)}%`,
    mouseBottom: `${Math.max(1, kbBottomPct - 1.2).toFixed(2)}%`,
  };
}

/**
 * 键帽从哪冒出来：键盘台面上，左右两簇（对应两只手的位置）。
 * 返回的是相对舞台的左/底百分比，与 .solid-keycap-item 的定位方式一致。
 */
export function resolveKeycapOrigin(model: PetModelMeta, type: 'key' | 'click' | 'move') {
  const m = resolveDeskMetrics(model);
  const kbLeftPct = ((STAGE_WIDTH - m.kbW) / 2 / STAGE_WIDTH) * 100;
  const kbRightPct = 100 - kbLeftPct;
  const surfacePct = (1 - m.handY) * 100; // 键盘顶面距舞台底部
  const jitter = () => Math.random();

  const rig = model.inputRig ?? 'desk';

  if (rig !== 'desk') {
    // 无道具档（float / off）：不摆键盘也不摆鼠标，键帽直接贴着身体飘出来。
    // 这是唯一不会出现「手和键盘分离」的演法——因为画面里根本没有第二件东西。
    const cellH = model.cellHeight || 208;
    const line = typeof model.floatLine === 'number' ? model.floatLine : 0.66;
    const yPct = (1 - ((STAGE_HEIGHT - cellH) / 2 + line * cellH) / STAGE_HEIGHT) * 100;
    if (type === 'click') {
      // 点击徽章从左侧外缘冒出来，别压在脸上
      return { xPct: 2 + jitter() * 8, yPct: yPct + 2 + jitter() * 4, rot: -6 + jitter() * 6 };
    }
    // 走两侧，别从正中起飞：键帽是直着往上飘的，从中间起会一路盖住脸
    const side = Math.random() < 0.5;
    return {
      xPct: side ? 14 + jitter() * 8 : 78 + jitter() * 8,
      yPct: yPct + jitter() * 5,
      rot: Math.floor(Math.random() * 30) - 15,
    };
  }

  if (type === 'click') {
    // 鼠标在上方：从鼠标位置弹起
    return {
      xPct: parseFloat(m.mouseLeft) + (m.mouseW / STAGE_WIDTH) * 50,
      yPct: surfacePct - 2 + jitter() * 3,
      rot: Math.floor(Math.random() * 12) - 6,
    };
  }

  const left = Math.random() < 0.5;
  return {
    xPct: left ? kbLeftPct + 4 + jitter() * 10 : kbRightPct - 14 + jitter() * 10,
    yPct: surfacePct - 1 + jitter() * 3,
    rot: Math.floor(Math.random() * 24) - 12,
  };
}

/**
 * 按模型配置解析当前状态该播哪一行。
 * 关键：打字不再借用 walk 行、点击不再借用 jump 行 —— 那正是「打字在跑步」的根因。
 */
export function resolveAnim(model: PetModelMeta, state: PetState) {
  const base = CODEX_ANIMATION_MAP[state] ?? CODEX_ANIMATION_MAP.idle;
  let row = base.row;

  if (state === 'typing') {
    row = model.inputPose?.typing ?? 0;
  } else if (state === 'mouseClick') {
    row = model.inputPose?.click ?? model.inputPose?.typing ?? 0;
  }

  const frames = row === base.row ? base.frames : (CODEX_ROW_FRAMES[row] ?? base.frames);
  return { row, frames, frameDurationMs: base.frameDurationMs };
}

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
    headLayer: raw.headLayer ? String(raw.headLayer) : undefined,
    bodyLayer: raw.bodyLayer ? String(raw.bodyLayer) : undefined,
    noEyesBaseLayer: raw.noEyesBaseLayer ? String(raw.noEyesBaseLayer) : undefined,
    eyesLayer: raw.eyesLayer ? String(raw.eyesLayer) : undefined,
    headPivot: raw.headPivot ? String(raw.headPivot) : undefined,
    yawGain: Number.isFinite(Number(raw.yawGain)) && Number(raw.yawGain) > 0
      ? Number(raw.yawGain)
      : undefined,
    facing: raw.facing === 'left' || raw.facing === 'right' ? raw.facing : 'front',
    cellWidth: Number(raw.cellWidth) || 192,
    cellHeight: Number(raw.cellHeight) || 208,
    avatarIcon: raw.avatarIcon ? String(raw.avatarIcon) : undefined,
    tags: Array.isArray(raw.tags) ? raw.tags.map(String) : undefined,
    inputRig: ['desk', 'float', 'off'].includes(raw.inputRig) ? raw.inputRig : undefined,
    inputPose: raw.inputPose && typeof raw.inputPose === 'object'
      ? {
          typing: Number.isFinite(raw.inputPose.typing) ? Number(raw.inputPose.typing) : undefined,
          click: Number.isFinite(raw.inputPose.click) ? Number(raw.inputPose.click) : undefined,
        }
      : undefined,
    handLine: Number.isFinite(raw.handLine) ? Number(raw.handLine) : undefined,
    bodyWidth: Number.isFinite(raw.bodyWidth) ? Number(raw.bodyWidth) : undefined,
    floatLine: Number.isFinite(raw.floatLine) ? Number(raw.floatLine) : undefined,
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
    }
    this.ensureValidModel();
    this.isModelsLoaded.value = true;
  }

  /**
   * 存储里可能还指着已经被删掉的模型（测试模型下线后必然发生）。
   * 清单为空时不动，避免异步加载把用户选择清掉。
   */
  private ensureValidModel() {
    if (!this.models.value.length) return;
    if (this.models.value.some((m) => m.id === this.currentModelId.value)) return;
    const fallback = this.models.value.some((m) => m.id === DEFAULT_MODEL_ID)
      ? DEFAULT_MODEL_ID
      : this.models.value[0].id;
    console.info(`[ModelManager] 模型 ${this.currentModelId.value} 已不在清单中，回落到 ${fallback}`);
    this.currentModelId.value = fallback;
    this.saveToStorage();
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

    // 存储回填后可能指向已删除的模型，这里再校验一次
    this.ensureValidModel();
  }
}

export const modelManager = new ModelManager();
