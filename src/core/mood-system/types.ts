// 宠物核心情绪与机体属性定义
export interface PetStats {
  favor: number;           // 好感度 0~100（决定台词毒舌或撒娇程度）
  hunger: number;          // 充能/饱食度 0~100（机体能量，过低会抱怨催促喂食）
  energy: number;          // 精力值 0~100（过低时会自动犯困打瞌睡进入睡眠态）
  cleanliness: number;     // 清洁度 0~100（机体外壳与回路清洁状况）
  health: number;          // 健康值 0~100（机体核心硬件稳定度）
  isSick: boolean;         // 是否处于生病/故障状态
  lowCleanDuration: number;// 清洁度 <= 18 持续时间(毫秒)
  lastBathTime: number;    // 上次洗澡清洁时间戳 (CD 8 分钟)
  lastTreatTime: number;   // 上次治疗吃药时间戳 (CD 12 分钟)
  nanoRepairCount: number; // 纳米修复针库存
  moodScore: number;       // 综合心情指数 0~100（动态计算出的综合幸福度）
  lastSavedTime: number;   // 上次持久化时间戳（用于计算离线时间衰减）
}

// 好感度阶段判定
export type FavorTier = 'cold' | 'normal' | 'warm' | 'clingy';
// cold: 高冷警惕 (< 30)
// normal: 傲娇毒舌 (30 ~ 69)
// warm: 傲娇微甜 (70 ~ 89)
// clingy: 极度粘人且偶尔撒娇 (>= 90)
