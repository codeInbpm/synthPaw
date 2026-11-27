// 道具分类：食物类、清洁与治疗类、特殊类
export type ItemCategory = 'food' | 'clean_heal' | 'special';

// 道具稀有度/品质：普通(绿色)、稀有(蓝色)、史诗(紫色)、传奇(金色)
export type ItemRarity = 'common' | 'rare' | 'epic' | 'legendary';

// 道具使用带来的属性增益或影响
export interface ItemEffect {
  hunger?: number;        // 饱食度变化（正数为增加，负数为减少）
  energy?: number;        // 精力值变化
  cleanliness?: number;   // 清洁度变化
  health?: number;        // 健康值变化
  favor?: number;         // 好感度变化
  mood?: number;          // 综合心情变化
  cureSick?: boolean;     // 是否清除生病状态
}

// 道具基础配置定义
export interface ItemDefinition {
  id: string;               // 唯一道具ID
  name: string;             // 道具显示名称
  category: ItemCategory;   // 道具所属分类
  rarity: ItemRarity;       // 稀有度
  icon: string;             // 图标或 Emoji
  description: string;      // 简明功能描述
  flavorText?: string;      // 赛博朋克风趣背景文本
  effect: ItemEffect;       // 属性效果
  cooldownSeconds?: number; // 道具单独冷却时间（秒，默认0）
  maxStack?: number;        // 单格最大堆叠数（默认 99）
  useDialog?: string;       // 宠物使用道具后的专属台词反馈
  soundType?: 'eat' | 'spray' | 'heal' | 'power'; // 音效类型
}

// 背包单格数据结构
export interface InventorySlot {
  slotIndex: number;        // 格子索引 0 ~ (capacity - 1)
  itemId: string | null;    // 道具ID，null 表示本格为空
  count: number;            // 当前堆叠数量
}

// 背包系统整体持久化状态
export interface InventoryState {
  capacity: number;         // 初始容量 20 格
  slots: InventorySlot[];   // 格子列表
  itemLastUsedTime: Record<string, number>; // 道具上次使用时间戳 (用于CD计算)
}

// 道具使用执行结果
export interface ItemUseResult {
  success: boolean;
  message: string;          // 弹窗或飘字提示
  dialog?: string;          // 宠物专属反应台词
  changes?: {
    hunger?: number;
    energy?: number;
    cleanliness?: number;
    health?: number;
    favor?: number;
    mood?: number;
    cured?: boolean;
  };
}
