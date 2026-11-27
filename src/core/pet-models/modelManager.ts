import { ref } from 'vue';
import type { PetState } from '../state-machine/types';

export interface PetModelMeta {
  id: string;
  name: string;
  description: string;
  kind: 'original' | 'codex';
  spritesheet?: string;
  poster?: string;
  preview?: string;
  avatarIcon?: string;
  tags?: string[];
}

export interface OutfitMeta {
  id: string;
  name: string;
  description: string;
  themeColor: string;
  suitClass: string;
}

export interface AccessoryMeta {
  id: string;
  name: string;
  icon: string;
  description: string;
}

// 预置模型库（默认原创猫娘 + codex-pets 精选模型，尤其是用户指定的 Bocchi、Dimo、Ikkun、Rem、耿鬼、Atri、Denia 等）
export const PRESET_MODELS: PetModelMeta[] = [
  {
    id: 'default-cyber-cat',
    name: '经典赛博猫娘',
    description: '原创二次元赛博猫耳少女，搭载神经脉冲与动态算力过载指示',
    kind: 'original',
    avatarIcon: '🐱',
    tags: ['原创', '二次元', '交互式SVG'],
  },
  {
    id: 'bocchi-chibi',
    name: '波奇酱 (Bocchi)',
    description: 'A chibi Bocchi companion for Codex.',
    kind: 'codex',
    spritesheet: '/models/bocchi-chibi/spritesheet.webp',
    poster: '/models/bocchi-chibi/poster.webp',
    preview: '/models/bocchi-chibi/preview.webp',
    avatarIcon: '🎸',
    tags: ['动漫', '孤独摇滚', '粉毛'],
  },
  {
    id: 'dimo-stand',
    name: 'Dimo 幻兽',
    description: '蓝白色萌系龙猫小幻兽，勇敢且元气满满。',
    kind: 'codex',
    spritesheet: '/models/dimo-stand/spritesheet.webp',
    poster: '/models/dimo-stand/poster.webp',
    preview: '/models/dimo-stand/preview.webp',
    avatarIcon: '🐾',
    tags: ['幻兽', '龙猫', '元气'],
  },
  {
    id: 'ikkun',
    name: '坤坤 (ikkun)',
    description: '经典中分发型、背带裤圆眼团雀风宠物。',
    kind: 'codex',
    spritesheet: '/models/ikkun/spritesheet.webp',
    poster: '/models/ikkun/poster.webp',
    preview: '/models/ikkun/preview.webp',
    avatarIcon: '🏀',
    tags: ['团雀', '背带裤', '篮球'],
  },
  {
    id: 'chibi-rem',
    name: '雷姆 (Rem)',
    description: '从零开始的异世界生活，温柔而坚定的蓝发女仆蕾姆。',
    kind: 'codex',
    spritesheet: '/models/chibi-rem/spritesheet.webp',
    poster: '/models/chibi-rem/poster.webp',
    preview: '/models/chibi-rem/preview.webp',
    avatarIcon: '💙',
    tags: ['Re0', '女仆', '二次元'],
  },
  {
    id: 'alpha-gengar',
    name: '耿鬼 (Gengar)',
    description: '幽灵系宝可梦耿鬼，红眼坏笑紫胖子。',
    kind: 'codex',
    spritesheet: '/models/alpha-gengar/spritesheet.webp',
    poster: '/models/alpha-gengar/poster.webp',
    preview: '/models/alpha-gengar/preview.webp',
    avatarIcon: '👻',
    tags: ['宝可梦', '幽灵', '恶作剧'],
  },
  {
    id: 'atri',
    name: '亚托莉 (Atri)',
    description: '高性能萝莉机娘伴侣，陪伴你写代码与桌边互动。',
    kind: 'codex',
    spritesheet: '/models/atri/spritesheet.webp',
    poster: '/models/atri/poster.webp',
    preview: '/models/atri/preview.webp',
    avatarIcon: '🎀',
    tags: ['机娘', '萌系', '二次元'],
  },
  {
    id: 'denia',
    name: '德妮娅 (Denia)',
    description: '粉紫发二次元偶像风萌宠少女。',
    kind: 'codex',
    spritesheet: '/models/denia/spritesheet.webp',
    poster: '/models/denia/poster.webp',
    preview: '/models/denia/preview.webp',
    avatarIcon: '🌸',
    tags: ['二次元', '偶像', '萌妹'],
  },
  {
    id: 'hu-tao-1-pet',
    name: '小胡桃 (Hu Tao)',
    description: '古灵精怪的往生堂堂主小胡桃。',
    kind: 'codex',
    spritesheet: '/models/hu-tao-1-pet/spritesheet.webp',
    poster: '/models/hu-tao-1-pet/poster.webp',
    preview: '/models/hu-tao-1-pet/preview.webp',
    avatarIcon: '🦋',
    tags: ['原神', '胡桃', '元气'],
  },
  {
    id: 'tabbit',
    name: '哆啦A梦 (Doraemon)',
    description: '可爱的蓝胖子机器猫，口袋里装满惊喜。',
    kind: 'codex',
    spritesheet: '/models/tabbit/spritesheet.webp',
    poster: '/models/tabbit/poster.webp',
    preview: '/models/tabbit/preview.webp',
    avatarIcon: '🔔',
    tags: ['童年回忆', '机器猫', '经典'],
  },
  {
    id: 'the-knight',
    name: '小骑士 (The Knight)',
    description: '空洞骑士，手持骨钉的小小英雄。',
    kind: 'codex',
    spritesheet: '/models/the-knight/spritesheet.webp',
    poster: '/models/the-knight/poster.webp',
    preview: '/models/the-knight/preview.webp',
    avatarIcon: '🗡️',
    tags: ['空洞骑士', '探险', '骨钉'],
  },
];

// 默认赛博猫娘换衣服预设
export const PRESET_OUTFITS: OutfitMeta[] = [
  {
    id: 'cyber-default',
    name: '机能电光战衣',
    description: '经典天蓝色二次元渐变发色与电光青赛博机动战衣',
    themeColor: '#00f3ff',
    suitClass: 'suit-cyber-default',
  },
  {
    id: 'cyber-maid',
    name: '赛博甜心女仆',
    description: '粉黑霓虹配色、可爱女仆领带与发带装扮',
    themeColor: '#ff4081',
    suitClass: 'suit-cyber-maid',
  },
  {
    id: 'cyber-hacker',
    name: '极客暗影风衣',
    description: '深黑紫矩阵流光、特工墨镜与酷飒机体风衣',
    themeColor: '#a855f7',
    suitClass: 'suit-cyber-hacker',
  },
  {
    id: 'cyber-summer',
    name: '薄荷夏日水手',
    description: '薄荷绿水手领、清凉日光配饰与活力泳装',
    themeColor: '#10b981',
    suitClass: 'suit-cyber-summer',
  },
];

// 全模型通用的趣味挂件 / 配饰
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
};

class ModelManager {
  // 当前模型
  public currentModelId = ref<string>('default-cyber-cat');
  // 当前服装（猫娘）
  public currentOutfitId = ref<string>('cyber-default');
  // 当前挂件/配饰
  public currentAccessoryId = ref<string>('none');
  // 自定义本地图片立绘
  public customAvatarUrl = ref<string | null>(null);

  constructor() {
    this.loadFromStorage();
  }

  public get currentModel(): PetModelMeta {
    return PRESET_MODELS.find(m => m.id === this.currentModelId.value) || PRESET_MODELS[0];
  }

  public get currentOutfit(): OutfitMeta {
    return PRESET_OUTFITS.find(o => o.id === this.currentOutfitId.value) || PRESET_OUTFITS[0];
  }

  public get currentAccessory(): AccessoryMeta {
    return PRESET_ACCESSORIES.find(a => a.id === this.currentAccessoryId.value) || PRESET_ACCESSORIES[0];
  }

  // 切换模型
  public setModel(modelId: string) {
    this.currentModelId.value = modelId;
    this.saveToStorage();
  }

  // 切换衣服
  public setOutfit(outfitId: string) {
    this.currentOutfitId.value = outfitId;
    this.saveToStorage();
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
      outfitId: this.currentOutfitId.value,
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
    // 优先从 Electron store 读取
    if ((window as any).electronAPI?.getStore) {
      try {
        const stored = await (window as any).electronAPI.getStore('pet.modelState');
        if (stored) {
          if (stored.modelId) this.currentModelId.value = stored.modelId;
          if (stored.outfitId) this.currentOutfitId.value = stored.outfitId;
          if (stored.accessoryId) this.currentAccessoryId.value = stored.accessoryId;
          if (stored.customAvatarUrl) this.customAvatarUrl.value = stored.customAvatarUrl;
          loaded = true;
        }
      } catch (e) {
        console.warn('Load electron store modelState failed', e);
      }
    }

    // fallback 到 localStorage
    if (!loaded) {
      try {
        const local = localStorage.getItem('synthpaw_model_state');
        if (local) {
          const parsed = JSON.parse(local);
          if (parsed.modelId) this.currentModelId.value = parsed.modelId;
          if (parsed.outfitId) this.currentOutfitId.value = parsed.outfitId;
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
