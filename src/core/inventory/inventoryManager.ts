import { reactive } from 'vue';
import type { InventorySlot, InventoryState, ItemUseResult } from './types';
import { getItemDefinition } from './itemRegistry';
import { moodSystem } from '../mood-system/moodSystem';
import { petStateMachine } from '../state-machine/petStateMachine';
import { cyberSound } from '../sound/cyberSound';
import { windowSync } from '../sync/windowSync';

export const INVENTORY_CAPACITY = 20;

// 默认初始赠送的新手道具清单
export const INITIAL_GIFT_ITEMS = [
  { itemId: 'fusion_bar', count: 5 },          // 冷聚变能量棒 x5
  { itemId: 'cyber_can', count: 3 },           // 赛博罐头 x3
  { itemId: 'nano_nutrient', count: 2 },       // 纳米营养液 x2
  { itemId: 'sweet_data_cake', count: 2 },     // 甜蜜数据蛋糕 x2
  { itemId: 'clean_spray', count: 2 },         // 高能清洁喷雾 x2
  { itemId: 'nano_repair_needle', count: 2 },  // 纳米修复针 x2
  { itemId: 'mood_stabilizer', count: 1 },     // 心情稳定剂 x1
];

// 生成默认空的或新手赠送的20格背包插槽
export function createDefaultSlots(): InventorySlot[] {
  const slots: InventorySlot[] = [];
  for (let i = 0; i < INVENTORY_CAPACITY; i++) {
    if (i < INITIAL_GIFT_ITEMS.length) {
      slots.push({
        slotIndex: i,
        itemId: INITIAL_GIFT_ITEMS[i].itemId,
        count: INITIAL_GIFT_ITEMS[i].count,
      });
    } else {
      slots.push({
        slotIndex: i,
        itemId: null,
        count: 0,
      });
    }
  }
  return slots;
}

export class InventoryManager {
  public state = reactive<InventoryState>({
    capacity: INVENTORY_CAPACITY,
    slots: createDefaultSlots(),
    itemLastUsedTime: {},
  });

  private saveDebounceTimer: number | null = null;
  private globalLastUseTime: number = 0; // 全局通用防抖冷却 (800ms)

  constructor() {
    this.initFromStore();
    this.listenSyncMessages();
  }

  // 跨窗口同步监听
  private listenSyncMessages() {
    windowSync.on((msg) => {
      if (msg.type === 'sync-stats' && msg.payload?.inventory) {
        this.applyExternalState(msg.payload.inventory);
      }
    });
  }

  private applyExternalState(external: InventoryState) {
    if (!external || !Array.isArray(external.slots)) return;
    this.state.capacity = external.capacity || INVENTORY_CAPACITY;
    for (let i = 0; i < this.state.capacity; i++) {
      const extSlot = external.slots[i];
      if (extSlot && this.state.slots[i]) {
        this.state.slots[i].itemId = extSlot.itemId;
        this.state.slots[i].count = extSlot.count;
      }
    }
    this.state.itemLastUsedTime = { ...(external.itemLastUsedTime || {}) };
  }

  // 从本地持久化仓库读取
  public async initFromStore() {
    try {
      if ((window as any).electronAPI?.getStore) {
        const saved = await (window as any).electronAPI.getStore('inventory');
        if (saved && Array.isArray(saved.slots) && saved.slots.length > 0) {
          this.state.capacity = saved.capacity || INVENTORY_CAPACITY;
          // 确保 slots 数量严格补齐至 capacity
          const loadedSlots: InventorySlot[] = [];
          for (let i = 0; i < this.state.capacity; i++) {
            const item = saved.slots[i];
            loadedSlots.push({
              slotIndex: i,
              itemId: item?.itemId ?? null,
              count: item?.count ?? 0,
            });
          }
          this.state.slots = loadedSlots;
          this.state.itemLastUsedTime = saved.itemLastUsedTime || {};
          return;
        }
      }
    } catch (e) {
      console.warn('[InventoryManager] Load inventory failed, using initial gift slots', e);
    }

    // 若无存档或存档异常，初始化默认槽位并持久化
    this.state.slots = createDefaultSlots();
    this.saveToStore();
  }

  // 防抖持久化保存到本地硬盘
  public saveToStore() {
    if (this.saveDebounceTimer) {
      clearTimeout(this.saveDebounceTimer);
    }
    this.saveDebounceTimer = window.setTimeout(async () => {
      try {
        const snapshot: InventoryState = {
          capacity: this.state.capacity,
          slots: this.state.slots.map(s => ({ ...s })),
          itemLastUsedTime: { ...this.state.itemLastUsedTime },
        };

        if ((window as any).electronAPI?.setStore) {
          await (window as any).electronAPI.setStore('inventory', snapshot);
        }

        // 广播给其他窗口
        windowSync.send('sync-stats', { inventory: snapshot });
      } catch (e) {
        console.warn('[InventoryManager] Save inventory error', e);
      }
    }, 600);
  }

  // 获取道具冷却剩余秒数
  public getItemCooldownRemaining(itemId: string): number {
    const item = getItemDefinition(itemId);
    if (!item || !item.cooldownSeconds || item.cooldownSeconds <= 0) return 0;
    const lastUsed = this.state.itemLastUsedTime[itemId] || 0;
    const elapsed = Date.now() - lastUsed;
    const totalMs = item.cooldownSeconds * 1000;
    return Math.max(0, Math.ceil((totalMs - elapsed) / 1000));
  }

  // 当前已占用格子数
  public get occupiedSlotsCount(): number {
    return this.state.slots.filter(s => s.itemId && s.count > 0).length;
  }

  // 背包是否已完全装满
  public get isFull(): boolean {
    return this.occupiedSlotsCount >= this.state.capacity;
  }

  // 使用指定格子的道具
  public useItem(slotIndex: number): ItemUseResult {
    const slot = this.state.slots[slotIndex];
    if (!slot || !slot.itemId || slot.count <= 0) {
      return { success: false, message: '该背包格子为空或道具数量不足！' };
    }

    const item = getItemDefinition(slot.itemId);
    if (!item) {
      return { success: false, message: '未知异常道具数据，无法使用！' };
    }

    const now = Date.now();

    // 1. 全局防手抖手速限制 (800ms)
    if (now - this.globalLastUseTime < 800) {
      return { success: false, message: '操作太快啦，请慢点使用哦~' };
    }

    // 2. 道具独立冷却判断
    const cdRemaining = this.getItemCooldownRemaining(item.id);
    if (cdRemaining > 0) {
      return { 
        success: false, 
        message: `【${item.name}】正在冷却缓冲中（还需 ${cdRemaining} 秒）！` 
      };
    }

    const stats = moodSystem.stats;

    // 3. 使用条件及对标QQ宠物的合理拦截
    // 食物类判断：若饱食度已达到 100% 且该道具主要是充饥，给出可爱提示
    if (item.category === 'food' && item.effect.hunger && item.effect.hunger > 0 && stats.hunger >= 100) {
      return {
        success: false,
        message: '机体充能已彻底充满（饱食度 100%），本喵肚皮已经圆滚滚吃不下啦！'
      };
    }

    // 清洁类判断：若清洁度已经是满分 100%
    if (item.id === 'clean_spray' && stats.cleanliness >= 100) {
      return {
        success: false,
        message: '机体表面一尘不染，亮得反光，暂时不需要喷雾清洁哦~'
      };
    }

    // 4. 属性生效与计算记录
    const changes: ItemUseResult['changes'] = {};

    // 饱食度
    if (item.effect.hunger !== undefined) {
      const prev = stats.hunger;
      stats.hunger = Math.max(0, Math.min(100, stats.hunger + item.effect.hunger));
      changes.hunger = +(stats.hunger - prev).toFixed(1);
    }

    // 精力
    if (item.effect.energy !== undefined) {
      const prev = stats.energy;
      stats.energy = Math.max(0, Math.min(100, stats.energy + item.effect.energy));
      changes.energy = +(stats.energy - prev).toFixed(1);
    }

    // 清洁度
    if (item.effect.cleanliness !== undefined) {
      const prev = stats.cleanliness;
      stats.cleanliness = Math.max(0, Math.min(100, stats.cleanliness + item.effect.cleanliness));
      changes.cleanliness = +(stats.cleanliness - prev).toFixed(1);
      if (stats.cleanliness > 18) {
        stats.lowCleanDuration = 0;
      }
    }

    // 健康度
    if (item.effect.health !== undefined) {
      const prev = stats.health;
      stats.health = Math.max(0, Math.min(100, stats.health + item.effect.health));
      changes.health = +(stats.health - prev).toFixed(1);
    }

    // 好感度（生病惩罚机制自动在 moodSystem.addFavor 内处理）
    if (item.effect.favor !== undefined && item.effect.favor > 0) {
      const gained = moodSystem.addFavor(item.effect.favor);
      changes.favor = +gained.toFixed(1);
    }

    // 清除生病状态
    if (item.effect.cureSick && stats.isSick) {
      stats.isSick = false;
      changes.cured = true;
    }

    // 心情值增量
    if (item.effect.mood !== undefined) {
      const prev = stats.moodScore;
      stats.moodScore = Math.max(0, Math.min(100, stats.moodScore + item.effect.mood));
      changes.mood = +(stats.moodScore - prev).toFixed(1);
    }

    // 更新综合幸福度与状态机
    moodSystem.updateMoodScore();
    moodSystem.saveToStore();

    // 5. 扣减背包数量
    slot.count -= 1;
    if (slot.count <= 0) {
      slot.itemId = null;
      slot.count = 0;
    }

    // 6. 记录使用时间
    this.globalLastUseTime = now;
    this.state.itemLastUsedTime[item.id] = now;
    this.saveToStore();

    // 7. 触发对应音效与动画状态
    cyberSound.playUseItem(item.soundType);

    // 切换宠物为开心状态，播放庆祝反馈动画
    petStateMachine.setState('happy', 3500);

    // 8. 构造台词反馈文本
    const dialog = item.useDialog || `使用了【${item.name}】，属性得到提升！`;
    const message = `✨ 成功使用【${item.name}】！剩余: ${slot.count}`;

    // 广播道具使用事件（让主窗口或宠物气泡实时更新）
    windowSync.send('use-item', {
      item,
      slotIndex,
      changes,
      dialog,
      message,
    });

    return {
      success: true,
      message,
      dialog,
      changes,
    };
  }

  // 获得/放入道具（自动寻找已堆叠槽位，或寻找首个空槽位）
  public addItem(itemId: string, count: number = 1): boolean {
    if (count <= 0) return true;
    const item = getItemDefinition(itemId);
    if (!item) return false;

    const maxStack = item.maxStack || 99;
    let remaining = count;

    // 1. 先合并到已有该道具且未达到堆叠上限的格子
    for (const slot of this.state.slots) {
      if (slot.itemId === itemId && slot.count < maxStack) {
        const canAdd = Math.min(remaining, maxStack - slot.count);
        slot.count += canAdd;
        remaining -= canAdd;
        if (remaining <= 0) break;
      }
    }

    // 2. 还有剩余，存入首个空槽位
    if (remaining > 0) {
      for (const slot of this.state.slots) {
        if (!slot.itemId || slot.count === 0) {
          const canAdd = Math.min(remaining, maxStack);
          slot.itemId = itemId;
          slot.count = canAdd;
          remaining -= canAdd;
          if (remaining <= 0) break;
        }
      }
    }

    this.saveToStore();
    return remaining === 0;
  }

  // 整理背包：同类道具自动满额堆叠合并，并按 分类 -> 稀有度 -> 数量 顺序整齐排布在前面
  public sortInventory() {
    // 统计每种道具的总数量
    const countsMap = new Map<string, number>();
    for (const slot of this.state.slots) {
      if (slot.itemId && slot.count > 0) {
        const current = countsMap.get(slot.itemId) || 0;
        countsMap.set(slot.itemId, current + slot.count);
      }
    }

    // 清空所有格子
    for (const slot of this.state.slots) {
      slot.itemId = null;
      slot.count = 0;
    }

    // 定义排序权重
    const categoryOrder: Record<string, number> = {
      food: 1,
      clean_heal: 2,
      special: 3,
    };
    const rarityOrder: Record<string, number> = {
      legendary: 1,
      epic: 2,
      rare: 3,
      common: 4,
    };

    const sortedItemIds = Array.from(countsMap.keys()).sort((a, b) => {
      const itemA = getItemDefinition(a);
      const itemB = getItemDefinition(b);
      if (!itemA || !itemB) return 0;
      const catDiff = (categoryOrder[itemA.category] || 99) - (categoryOrder[itemB.category] || 99);
      if (catDiff !== 0) return catDiff;
      const rarDiff = (rarityOrder[itemA.rarity] || 99) - (rarityOrder[itemB.rarity] || 99);
      if (rarDiff !== 0) return rarDiff;
      return (countsMap.get(b) || 0) - (countsMap.get(a) || 0);
    });

    let currentSlotIdx = 0;
    for (const itemId of sortedItemIds) {
      const item = getItemDefinition(itemId);
      const maxStack = item?.maxStack || 99;
      let qty = countsMap.get(itemId) || 0;

      while (qty > 0 && currentSlotIdx < this.state.capacity) {
        const fillAmount = Math.min(qty, maxStack);
        this.state.slots[currentSlotIdx].itemId = itemId;
        this.state.slots[currentSlotIdx].count = fillAmount;
        qty -= fillAmount;
        currentSlotIdx++;
      }
    }

    cyberSound.playClick();
    this.saveToStore();
  }

  // 领取算力空投补给（让用户随时可体验多种道具补充）
  public claimAirdrop(): { success: boolean; message: string; itemsReceived?: { name: string; count: number }[] } {
    if (this.isFull) {
      return { success: false, message: '背包已经全满啦，请先使用或清理部分道具！' };
    }

    const gifts = [
      { itemId: 'fusion_bar', count: 2 },
      { itemId: 'cyber_can', count: 2 },
      { itemId: 'nano_nutrient', count: 1 },
      { itemId: 'sweet_data_cake', count: 1 },
      { itemId: 'clean_spray', count: 1 },
      { itemId: 'nano_repair_needle', count: 1 },
      { itemId: 'mood_stabilizer', count: 1 },
    ];

    const received: { name: string; count: number }[] = [];
    for (const gift of gifts) {
      const added = this.addItem(gift.itemId, gift.count);
      const def = getItemDefinition(gift.itemId);
      if (added && def) {
        received.push({ name: def.name, count: gift.count });
      }
    }

    cyberSound.playHappy();
    return {
      success: true,
      message: '🎁 算力空投补给箱已成功送达！道具已自动放入背包！',
      itemsReceived: received,
    };
  }
}

// 全局单例
export const inventoryManager = new InventoryManager();
