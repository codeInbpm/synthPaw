import type { ItemDefinition } from './types';

// 初期预设道具配置表
export const PRESET_ITEMS: ItemDefinition[] = [
  // 1. 冷聚变能量棒（食物类）
  {
    id: 'fusion_bar',
    name: '冷聚变能量棒',
    category: 'food',
    rarity: 'common',
    icon: '🍫',
    description: '恢复饱食度 +22，精力 +8，好感度 +2。',
    flavorText: '纯度极高的等离子冷凝胶能量条，咬下去带有微电流在舌尖跳动的噼啪酥麻感。',
    effect: {
      hunger: 22,
      energy: 8,
      favor: 2,
    },
    cooldownSeconds: 2,
    maxStack: 99,
    useDialog: '（小口啃着能量棒，嘴角闪着电光屑）...唔！这批冷聚变能量棒口感挺纯正的嘛！',
    soundType: 'eat',
  },

  // 2. 赛博罐头（食物类）
  {
    id: 'cyber_can',
    name: '赛博罐头',
    category: 'food',
    rarity: 'rare',
    icon: '🥫',
    description: '恢复饱食度 +35，心情 +6，好感度 +3。',
    flavorText: '精炼深海合成金枪鱼肉块，采用军规电容密封包装，香气四溢且富含纳米微量元素。',
    effect: {
      hunger: 35,
      mood: 6,
      favor: 3,
    },
    cooldownSeconds: 3,
    maxStack: 99,
    useDialog: '（用力拉开拉环大口朵颐）哇！是超稀有的深海金枪鱼赛博罐头！好感动，指挥官万岁！',
    soundType: 'eat',
  },

  // 3. 纳米营养液（食物类）
  {
    id: 'nano_nutrient',
    name: '纳米营养液',
    category: 'food',
    rarity: 'rare',
    icon: '🧪',
    description: '恢复饱食度 +18，健康 +10，精力 +12。',
    flavorText: '微晶分子级别电解质饮料，可快速渗入机械管路修复磨损晶体管并充填动力。',
    effect: {
      hunger: 18,
      health: 10,
      energy: 12,
    },
    cooldownSeconds: 3,
    maxStack: 99,
    useDialog: '（吨吨吨仰头一饮而尽）呼~ 纳米流体在机体回路里欢快流淌，健康和精力全都充满啦！',
    soundType: 'eat',
  },

  // 4. 甜蜜数据蛋糕（食物类）
  {
    id: 'sweet_data_cake',
    name: '甜蜜数据蛋糕',
    category: 'food',
    rarity: 'epic',
    icon: '🍰',
    description: '恢复饱食度 +15，心情 +18，好感度 +8，清洁值 -5。',
    flavorText: '以极高糖度编码的庆典蛋糕，顶部点缀着草莓荧光像素点。吃完爪爪和嘴边难免会沾上奶油。',
    effect: {
      hunger: 15,
      mood: 18,
      favor: 8,
      cleanliness: -5,
    },
    cooldownSeconds: 4,
    maxStack: 99,
    useDialog: '（嘴巴糊了一圈奶油碎屑，满足地眯眼）...好甜好幸福！欸？脸上蹭脏了吗？不许笑我！',
    soundType: 'eat',
  },

  // 5. 高能清洁喷雾（清洁与治疗类）
  {
    id: 'clean_spray',
    name: '高能清洁喷雾',
    category: 'clean_heal',
    rarity: 'rare',
    icon: '🧴',
    description: '恢复清洁值 +50，心情 +5。',
    flavorText: '带负电荷的纳米除尘喷雾，只需一喷即可瞬间气化机壳表面油污、灰尘并消除静电吸附。',
    effect: {
      cleanliness: 50,
      mood: 5,
    },
    cooldownSeconds: 5,
    maxStack: 99,
    useDialog: '（嘶嘶喷雾声中轻快地抖抖耳朵）哇！浑身的浮尘和油污全蒸发了，散发着好闻的薄荷清香~',
    soundType: 'spray',
  },

  // 6. 纳米修复针（清洁与治疗类）
  {
    id: 'nano_repair_needle',
    name: '纳米修复针',
    category: 'clean_heal',
    rarity: 'epic',
    icon: '💉',
    description: '恢复健康 +45，清除生病状态，心情 +6，好感度 +4。',
    flavorText: '医疗级高精密微晶修复注射针，瞬时重构损毁的硬件逻辑门，彻底歼灭引发机体生病的异常故障代码。',
    effect: {
      health: 45,
      cureSick: true,
      mood: 6,
      favor: 4,
    },
    cooldownSeconds: 8,
    maxStack: 99,
    useDialog: '（深吸一口气，指示灯由红转绿）修复液注入完成！主板报错彻底清退，机体重新恢复平稳运转！',
    soundType: 'heal',
  },

  // 7. 心情稳定剂（特殊类）
  {
    id: 'mood_stabilizer',
    name: '心情稳定剂',
    category: 'special',
    rarity: 'legendary',
    icon: '💊',
    description: '恢复心情 +25，好感度 +5，精力 +5。',
    flavorText: '神经元正相电位调谐胶囊，能够瞬间平息处理器的狂躁与低沉波动，唤醒深层多巴胺矩阵。',
    effect: {
      mood: 25,
      favor: 5,
      energy: 5,
    },
    cooldownSeconds: 10,
    maxStack: 99,
    useDialog: '（眼神亮起柔和的极光粉晕）...核心好温暖，之前的烦恼和疲劳一瞬间全被抚平啦~',
    soundType: 'power',
  },
];

// 建立 ID 字典便于 O(1) 索引查询
export const ITEM_MAP: Record<string, ItemDefinition> = PRESET_ITEMS.reduce((acc, item) => {
  acc[item.id] = item;
  return acc;
}, {} as Record<string, ItemDefinition>);

export function getItemDefinition(itemId: string | null): ItemDefinition | undefined {
  if (!itemId) return undefined;
  return ITEM_MAP[itemId];
}
