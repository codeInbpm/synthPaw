import { reactive } from 'vue';
import type { PetStats, FavorTier } from './types';
import { petStateMachine } from '../state-machine/petStateMachine';

const DEFAULT_STATS: PetStats = {
  favor: 60,
  hunger: 85,
  energy: 90,
  cleanliness: 85,
  health: 90,
  isSick: false,
  lowCleanDuration: 0,
  lastBathTime: 0,
  lastTreatTime: 0,
  nanoRepairCount: 5,
  moodScore: 80,
  lastSavedTime: Date.now(),
};

export const BATH_COOLDOWN_MS = 8 * 60 * 1000;   // 8 分钟洗澡冷却
export const TREAT_COOLDOWN_MS = 12 * 60 * 1000; // 12 分钟吃药治疗冷却

export class MoodSystem {
  public stats = reactive<PetStats>({ ...DEFAULT_STATS });
  private saveDebounceTimer: number | null = null;
  private tickIntervalTimer: number | null = null;

  constructor() {
    // 注入状态机外部生病检查器，解决状态机判断生病优先级
    petStateMachine.isSickChecker = () => this.stats.isSick;

    this.initFromStore();
    this.startLivingClock();
  }

  // 计算好感度所属阶梯
  public get favorTier(): FavorTier {
    if (this.stats.favor < 30) return 'cold';
    if (this.stats.favor < 70) return 'normal';
    if (this.stats.favor < 90) return 'warm';
    return 'clingy';
  }

  // 统一好感度增加方法：生病时获取效率降低 70%（仅获得 30%）
  public addFavor(delta: number): number {
    const actualGain = this.stats.isSick ? delta * 0.3 : delta;
    this.stats.favor = Math.min(100, Math.max(0, +(this.stats.favor + actualGain).toFixed(2)));
    return actualGain;
  }

  // 综合心情动态计算（融合好感、饱食、精力、清洁、健康及生病减益）
  public updateMoodScore() {
    const raw = (this.stats.favor * 0.25) + 
                (this.stats.hunger * 0.2) + 
                (this.stats.energy * 0.2) + 
                (this.stats.cleanliness * 0.15) + 
                (this.stats.health * 0.2) - 
                (this.stats.isSick ? 15 : 0);
    this.stats.moodScore = Math.round(Math.max(0, Math.min(100, raw)));
  }

  // 生病状态触发与自愈检查
  public checkSickness(): boolean {
    const cond1 = this.stats.health <= 28;
    const cond2 = this.stats.cleanliness <= 18 && this.stats.lowCleanDuration >= 2 * 60 * 60 * 1000;
    const cond3 = this.stats.health <= 40 && this.stats.cleanliness <= 30;

    if (!this.stats.isSick && (cond1 || cond2 || cond3)) {
      this.stats.isSick = true;
      petStateMachine.setState('sick');
      console.warn('[MoodSystem] 触发机体生病异常！', {
        health: this.stats.health,
        cleanliness: this.stats.cleanliness,
        lowCleanHours: (this.stats.lowCleanDuration / 3600000).toFixed(2)
      });
      return true;
    }
    return this.stats.isSick;
  }

  // 从本地持久化仓库读取数据，并计算离线时间跨度的物理衰减
  public async initFromStore() {
    try {
      if ((window as any).electronAPI?.getStore) {
        const saved = await (window as any).electronAPI.getStore('pet');
        if (saved) {
          this.stats.favor = saved.favor ?? DEFAULT_STATS.favor;
          this.stats.hunger = saved.hunger ?? DEFAULT_STATS.hunger;
          this.stats.energy = saved.energy ?? DEFAULT_STATS.energy;
          this.stats.cleanliness = saved.cleanliness ?? DEFAULT_STATS.cleanliness;
          this.stats.health = saved.health ?? DEFAULT_STATS.health;
          this.stats.isSick = saved.isSick ?? DEFAULT_STATS.isSick;
          this.stats.lowCleanDuration = saved.lowCleanDuration ?? 0;
          this.stats.lastBathTime = saved.lastBathTime ?? 0;
          this.stats.lastTreatTime = saved.lastTreatTime ?? 0;
          this.stats.nanoRepairCount = saved.nanoRepairCount ?? DEFAULT_STATS.nanoRepairCount;
          this.stats.lastSavedTime = saved.lastSavedTime ?? Date.now();

          // 计算离线时间（以小时为单位）
          const offlineHours = (Date.now() - this.stats.lastSavedTime) / (1000 * 60 * 60);
          if (offlineHours > 0.05) {
            // 1. 饱食度离线衰减：每小时消耗 4 点，最低衰减至 15
            const hungerLoss = Math.round(offlineHours * 4);
            this.stats.hunger = Math.max(15, this.stats.hunger - hungerLoss);

            // 2. 清洁度离线衰减：每小时 -4；饱食度 < 30 或 精力 < 20 时，衰减速度额外 +50% (-6/h)
            const cleanRate = (this.stats.hunger < 30 || this.stats.energy < 20) ? 6 : 4;
            const cleanLoss = Math.round(offlineHours * cleanRate);
            this.stats.cleanliness = Math.max(0, this.stats.cleanliness - cleanLoss);

            // 清洁度持续 <= 18 持续时间累积
            if (this.stats.cleanliness <= 18) {
              this.stats.lowCleanDuration += Math.round(offlineHours * 3600 * 1000);
            } else {
              this.stats.lowCleanDuration = 0;
            }

            // 3. 健康值离线衰减：自然衰减 -1.5/h
            let healthPenaltyRate = 1.5;
            if (this.stats.cleanliness < 40) healthPenaltyRate += 2.0;
            if (this.stats.hunger < 25) healthPenaltyRate += 1.5;
            if (this.stats.energy < 15) healthPenaltyRate += 1.0;
            if (this.stats.isSick) healthPenaltyRate += 1.2;
            const healthLoss = Math.round(offlineHours * healthPenaltyRate * 10) / 10;
            this.stats.health = Math.max(0, Math.round(this.stats.health - healthLoss));

            // 4. 生病判定
            this.checkSickness();

            // 5. 离线休息对精力的恢复（若生病则恢复打折到 60，健康恢复至 100）
            this.stats.energy = this.stats.isSick ? 60 : 100;

            console.log(`[MoodSystem] 宠物离线了 ${offlineHours.toFixed(1)} 小时：饱食-${hungerLoss}, 清洁-${cleanLoss}, 健康-${healthLoss}`);
          }
        }
      }
    } catch (e) {
      console.warn('Load pet stats failed, using defaults', e);
    }

    if (this.stats.isSick) {
      petStateMachine.setState('sick');
    }

    this.updateMoodScore();
    this.saveToStore();
  }

  // 防抖持久化保存到本地硬盘
  public saveToStore() {
    this.stats.lastSavedTime = Date.now();
    if (this.saveDebounceTimer) {
      clearTimeout(this.saveDebounceTimer);
    }
    this.saveDebounceTimer = window.setTimeout(async () => {
      try {
        if ((window as any).electronAPI?.setStore) {
          await (window as any).electronAPI.setStore('pet', { ...this.stats });
        }
      } catch (e) {
        console.warn('Save pet stats error', e);
      }
    }, 1200);
  }

  // 1. 投喂赛博能量零食/充能块
  public feed(): { success: boolean; message: string } {
    if (this.stats.hunger >= 98) {
      return { success: false, message: "本喵已经彻底充满电了！再塞电容要过载短路啦！" };
    }

    this.stats.hunger = Math.min(100, this.stats.hunger + 22);
    this.addFavor(3);
    this.stats.energy = Math.min(100, this.stats.energy + 5);
    this.updateMoodScore();
    this.saveToStore();

    return { 
      success: true, 
      message: "（小口吃能量块，嘴角挂着电光屑）...唔！这批冷聚变能量棒口感挺纯正的嘛！" 
    };
  }

  // 2. 摸头抚摸奖励
  public petHead() {
    this.addFavor(1.5);
    this.stats.energy = Math.min(100, this.stats.energy + 1);
    this.updateMoodScore();
    this.saveToStore();
  }

  // 3. 点击或对话交互
  public interact() {
    this.addFavor(0.5);
    this.updateMoodScore();
    this.saveToStore();
  }

  // 4. 洗澡 / 纳米清洁 (Bath)
  // 恢复 Cleanliness +45 ~ +55（随机）
  // 恢复 心情 +8
  // 恢复 好感度 +3
  // 若当前处于生病状态，有 30% 概率小幅缓解（Health +5）
  // 冷却时间：8 分钟（防止刷）
  public bath(): { success: boolean; message: string; healBonus?: boolean; cleanGain?: number } {
    const now = Date.now();
    const elapsed = now - (this.stats.lastBathTime || 0);
    if (elapsed < BATH_COOLDOWN_MS) {
      const remainingSec = Math.ceil((BATH_COOLDOWN_MS - elapsed) / 1000);
      const minutes = Math.floor(remainingSec / 60);
      const seconds = remainingSec % 60;
      return {
        success: false,
        message: `机壳刚清洗过还烘干着呢！纳米清洁喷淋冷却中（还需 ${minutes}分${seconds}秒）`
      };
    }

    // 随机增加 45 ~ 55
    const cleanGain = Math.floor(Math.random() * 11) + 45;
    this.stats.cleanliness = Math.min(100, this.stats.cleanliness + cleanGain);
    this.stats.lowCleanDuration = 0; // 重置过脏持续时间

    this.addFavor(3);
    this.stats.moodScore = Math.min(100, this.stats.moodScore + 8);
    this.stats.lastBathTime = now;

    let healBonus = false;
    if (this.stats.isSick) {
      // 30% 概率缓解生病，健康值 +5
      if (Math.random() < 0.3) {
        this.stats.health = Math.min(100, this.stats.health + 5);
        healBonus = true;
      }
    }

    this.updateMoodScore();
    this.saveToStore();

    // 触发临时 happy 动画或清洁反应
    petStateMachine.setState('happy', 3500);

    const extraMsg = healBonus ? " ✨ 清洁冲刷带走了部分故障代码，健康值小幅回升 +5！" : "";
    return {
      success: true,
      cleanGain,
      healBonus,
      message: `🚿 纳米温水泡泡浴完成！清洁度 +${cleanGain}，浑身散发薄荷电光香气~${extraMsg}`
    };
  }

  // 5. 治疗 / 注射吃药 (Treat / Medicine)
  // 恢复 Health +40 ~ +50
  // 清除生病状态
  // 恢复 心情 +6
  // 恢复 好感度 +4
  // 若 Cleanliness < 50，额外恢复 Cleanliness +10
  // 冷却时间：12 分钟
  // 消耗：1 个“纳米修复针”
  public treat(): { success: boolean; message: string; healthGain?: number } {
    const now = Date.now();
    const elapsed = now - (this.stats.lastTreatTime || 0);
    if (elapsed < TREAT_COOLDOWN_MS) {
      const remainingSec = Math.ceil((TREAT_COOLDOWN_MS - elapsed) / 1000);
      const minutes = Math.floor(remainingSec / 60);
      const seconds = remainingSec % 60;
      return {
        success: false,
        message: `医疗纳米针剂还在缓冲合成中！（冷却剩余 ${minutes}分${seconds}秒）`
      };
    }

    if (this.stats.nanoRepairCount <= 0) {
      // 若无针剂，自动紧急制造并提示
      this.stats.nanoRepairCount = 1;
    }

    this.stats.nanoRepairCount = Math.max(0, this.stats.nanoRepairCount - 1);

    const healthGain = Math.floor(Math.random() * 11) + 40;
    this.stats.health = Math.min(100, this.stats.health + healthGain);

    const wasSick = this.stats.isSick;
    this.stats.isSick = false; // 清除生病状态

    if (this.stats.cleanliness < 50) {
      this.stats.cleanliness = Math.min(100, this.stats.cleanliness + 10);
    }

    this.addFavor(4);
    this.stats.moodScore = Math.min(100, this.stats.moodScore + 6);
    this.stats.lastTreatTime = now;

    this.updateMoodScore();
    this.saveToStore();

    // 状态机脱离生病状态，切换到开心
    petStateMachine.setState('happy', 4000);

    const sickRecoverMsg = wasSick ? " 🧬 故障代码已清除，机体已成功康复！" : "";
    return {
      success: true,
      healthGain,
      message: `💊 纳米修复针注射完成！健康值 +${healthGain}，核心电位恢复平稳！${sickRecoverMsg}`
    };
  }

  // 冷却剩余秒数获取助手
  public getBathCooldown(): number {
    const elapsed = Date.now() - (this.stats.lastBathTime || 0);
    return Math.max(0, Math.ceil((BATH_COOLDOWN_MS - elapsed) / 1000));
  }

  public getTreatCooldown(): number {
    const elapsed = Date.now() - (this.stats.lastTreatTime || 0);
    return Math.max(0, Math.ceil((TREAT_COOLDOWN_MS - elapsed) / 1000));
  }

  // 启动生命周期微时钟（每 20 秒小幅自发变化）
  private startLivingClock() {
    const TICK_INTERVAL = 20000;
    const tickHours = 20 / 3600; // 每次 tick 对应的小时数 ~0.005556 小时

    this.tickIntervalTimer = window.setInterval(() => {
      const isSleeping = petStateMachine.currentState.value === 'sleep';

      // 1. 清洁度在线衰减：每小时 -4；饱食度 < 30 或 精力 < 20 时，衰减速度额外 +50% (-6/h)
      const cleanRate = (this.stats.hunger < 30 || this.stats.energy < 20) ? 6.0 : 4.0;
      const cleanLoss = cleanRate * tickHours;
      this.stats.cleanliness = Math.max(0, +(this.stats.cleanliness - cleanLoss).toFixed(3));

      if (this.stats.cleanliness <= 18) {
        this.stats.lowCleanDuration += TICK_INTERVAL;
      } else {
        this.stats.lowCleanDuration = 0;
      }

      // 2. 健康值在线衰减：基础 -1.5/h；多重惩罚累加；生病期间恶化 -1.2/h
      let healthPenalty = 1.5;
      if (this.stats.cleanliness < 40) healthPenalty += 2.0;
      if (this.stats.hunger < 25) healthPenalty += 1.5;
      if (this.stats.energy < 15) healthPenalty += 1.0;
      if (this.stats.isSick) healthPenalty += 1.2;
      const healthLoss = healthPenalty * tickHours;
      this.stats.health = Math.max(0, +(this.stats.health - healthLoss).toFixed(3));

      // 3. 生病检测与恶化处理
      this.checkSickness();

      // 生病期间综合心情每小时额外 -3
      if (this.stats.isSick) {
        this.stats.moodScore = Math.max(0, +(this.stats.moodScore - 3.0 * tickHours).toFixed(3));
      }

      // 4. 精力与饱食度日常结算
      if (isSleeping) {
        // 睡眠状态：慢慢恢复精力（生病时恢复速度降低 50%：+2 变为 +1）
        const energyGain = this.stats.isSick ? 1 : 2;
        this.stats.energy = Math.min(100, this.stats.energy + energyGain);
        this.stats.hunger = Math.max(0, this.stats.hunger - 0.2);

        // 如果睡饱了（精力达到 100），且原来不是用户强制指定的，可以自然醒来
        if (this.stats.energy >= 100 && Math.random() < 0.3) {
          petStateMachine.setState(this.stats.isSick ? 'sick' : 'idle');
        }
      } else {
        // 醒着状态：自然消耗精力与能量
        this.stats.energy = Math.max(0, this.stats.energy - 0.4);
        this.stats.hunger = Math.max(0, this.stats.hunger - 0.5);

        // 精力见底（< 15）时，强行犯困睡着
        if (this.stats.energy <= 15) {
          petStateMachine.setState('sleep');
        }
      }

      this.updateMoodScore();
      this.saveToStore();
    }, 20000);
  }

  public destroy() {
    if (this.saveDebounceTimer) clearTimeout(this.saveDebounceTimer);
    if (this.tickIntervalTimer) clearInterval(this.tickIntervalTimer);
  }
}

// 全局情绪动力学单例
export const moodSystem = new MoodSystem();
