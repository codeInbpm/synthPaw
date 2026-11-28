<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed, watch, nextTick } from "vue";
import CyberAnimePet from "./components/Pet/CyberAnimePet.vue";
import CyberDeskProps from "./components/Pet/CyberDeskProps.vue";
import GazeDebugOverlay from "./components/Pet/GazeDebugOverlay.vue";
import ModelAuditOverlay from "./components/Pet/ModelAuditOverlay.vue";
import CyberControlCenter from "./components/Menu/CyberControlCenter.vue";
import { petStateMachine, STATE_METAS } from "./core/state-machine/petStateMachine";
import type { PetState } from "./core/state-machine/types";
import { cyberSound } from "./core/sound/cyberSound";
import { moodSystem } from "./core/mood-system/moodSystem";
import { modelManager, resolveKeycapOrigin, type PetModelMeta, type AccessoryMeta } from "./core/pet-models/modelManager";
import { windowSync } from "./core/sync/windowSync";
import { globalHeadTracker, type GazeSensitivity } from "./core/motion/headTracker";

// 状态机与情绪系统响应式引用
const currentState = petStateMachine.currentState;
const currentFrame = petStateMachine.currentFrame;
const stats = moodSystem.stats;

// 交互与显示状态
const isHovered = ref(false);
const isDragging = ref(false);
const isLanding = ref(false);
const isMuted = ref(cyberSound.isMuted);
const bubbleText = ref("哼，神经连接已上线...你在盯着我看什么？");
const showBubble = ref(true);

// 控制中心是否打开（展示在宠物右侧，不再遮盖宠物）
const showControlCenter = ref(false);

// 缩放尺寸与自定义贴图
const petScale = ref<number>(1.0);
const customAvatarUrl = computed(() => modelManager.customAvatarUrl.value);

// 系统资源监控状态 (CPU / 内存占用率)
const systemMetrics = ref<{
  cpuUsage: number;
  memUsage: number;
  isOverload: boolean;
  isHot: boolean;
  freeMemMb: number;
  totalMemMb: number;
}>({
  cpuUsage: 0,
  memUsage: 0,
  isOverload: false,
  isHot: false,
  freeMemMb: 0,
  totalMemMb: 0,
});

let lastOverloadState = false;
let lastHotState = false;
let bubbleTimer: number | null = null;

// 键鼠同步开关与道具展示状态
const isKeyMouseSyncEnabled = ref(true);

// ?gazeDebug=1 调试浮层开关（支持 URL 参数 / GAZE_DEBUG=1 / Ctrl+Shift+G 热切换）
const isGazeDebug = ref(new URLSearchParams(window.location.search).get('gazeDebug') === '1');

// 全模型回归自检（?modelAudit=1 或 Ctrl+Shift+M）。审计期间切换模型不写存储，
// 退出时恢复进入前的模型，避免把临时切换变成用户的默认模型。
const isModelAudit = ref(new URLSearchParams(window.location.search).get('modelAudit') === '1');

const openModelAudit = () => {
  isModelAudit.value = true;
};

const closeModelAudit = () => {
  isModelAudit.value = false;
  // 审计期间一律 setModel(id, false) 不写存储，所以这里直接按存储回读即可。
  // 比记录「进入时的 id」可靠：不依赖入口时机（启动参数 / 快捷键都一样）。
  void modelManager.loadFromStorage();
};

// 宠物舞台引用与本地中心偏移上报（优先测实际角色画布，避免配件/蒸汽层撑大包围盒）
const petStageRef = ref<HTMLElement | null>(null);
let stageResizeObserver: ResizeObserver | null = null;

const reportPetCenterOffset = () => {
  const stageEl = petStageRef.value;
  if (!stageEl) return;
  const targetEl =
    (stageEl.querySelector('.codex-model-view') as HTMLElement | null) ||
    (stageEl.querySelector('.custom-sprite-img') as HTMLElement | null) ||
    (stageEl.querySelector('.cyber-anime-pet') as HTMLElement | null) ||
    stageEl;
  const rect = targetEl.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;

  const offset = {
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2,
  };
  if ((window as any).electronAPI?.updatePetCenterOffset) {
    (window as any).electronAPI.updatePetCenterOffset(offset);
  }
};

const scheduleCenterOffsetReport = () => {
  nextTick(() => {
    reportPetCenterOffset();
  });
};

watch(petScale, () => {
  scheduleCenterOffsetReport();
});

watch(() => modelManager.currentModelId.value, () => {
  scheduleCenterOffsetReport();
});

// 键鼠同步实体键帽浮显列表（参考 Bongo Cat / Clack-Clack 风格，从键盘正上方飞出）
export interface FloatingKeyItem {
  id: number;
  label: string;
  type: 'key' | 'click' | 'move';
  count: number;
  lastUpdateTime: number;
  icon?: string;
  // 百分比坐标：相对宠物舞台，随 petScale 一起缩放，不再写死 px
  xPct: number;
  yPct: number;
  rotation: number;
}

const floatingKeys = ref<FloatingKeyItem[]>([]);
let floatingKeyIdSeq = 0;
let unsubKeyInput: (() => void) | null = null;
let unsubMouseMove: (() => void) | null = null;
let unsubMouseClick: (() => void) | null = null;

const pushFloatingBadge = (label: string, type: 'key' | 'click' | 'move', icon?: string) => {
  const now = Date.now();
  // 检查是否为同键快速连续敲击（合并连击并刷新存活时间，防止无意义 DOM 膨胀）
  if (floatingKeys.value.length > 0) {
    const lastItem = floatingKeys.value[floatingKeys.value.length - 1];
    if (lastItem.label === label && lastItem.type === type && now - lastItem.lastUpdateTime < 350) {
      lastItem.count++;
      lastItem.lastUpdateTime = now;
      return;
    }
  }

  const id = ++floatingKeyIdSeq;

  // 发射点全部按舞台百分比算，和键盘/鼠标共用同一套几何（resolveKeycapOrigin），
  // 换模型、改缩放都不会让键帽飞离道具。
  const origin = resolveKeycapOrigin(modelManager.currentModel, type);

  const newItem: FloatingKeyItem = {
    id,
    label,
    type,
    count: 1,
    lastUpdateTime: now,
    icon,
    xPct: origin.xPct,
    yPct: origin.yPct,
    rotation: origin.rot,
  };

  floatingKeys.value.push(newItem);
  if (floatingKeys.value.length > 6) {
    floatingKeys.value.shift();
  }

  window.setTimeout(() => {
    const idx = floatingKeys.value.findIndex(k => k.id === id);
    if (idx !== -1) {
      floatingKeys.value.splice(idx, 1);
    }
  }, 850);
};

// JS 拖动辅助变量
let isMouseDown = false;
let hasMovedWindow = false;
let mouseOffsetX = 0;
let mouseOffsetY = 0;
let pressStartTime = 0;

// 摸头抚摸判定
let petMoveDistance = 0;
let lastMouseX = 0;
let lastMouseY = 0;
let lastStrokeTime = 0;

// 好感度阶段称号
const tierLabel = computed(() => {
  if (stats.isSick) return '机体病弱';
  const tier = moodSystem.favorTier;
  if (tier === 'cold') return '冷淡警戒';
  if (tier === 'normal') return '傲娇毒舌';
  if (tier === 'warm') return '傲娇微甜';
  return '粘人依恋';
});

// 动态语录生成
const getDialogForState = (state: PetState): string => {
  // 1. 最高优先级：核心健康归零时发出致命故障预警
  if (stats.health <= 0) {
    return "【CRITICAL ALERT】核心健康已归零！主板微电路熔毁预警...快...快进行紧急纳米修复...";
  }

  // 2. 生病状态：强制使用虚弱、抱怨语气，好感度语气被压制为病弱模式
  if (stats.isSick || state === 'sick') {
    const sickDialogs = [
      "咳咳...（微弱的电流杂音）机壳好冷，感觉电路在漏电...",
      "指挥官...我好像生病了...全身关节好沉，连尾巴都抬不起来了...",
      "呜...视野传感器变得一闪一闪的...快给我打一针纳米修复剂吧...",
      "核心发热又伴随断电感...病怏怏的我是不是给指挥官添麻烦了...",
      "（额头冒着冷汗虚弱地靠着屏幕边缘）...动不了了...好难受..."
    ];
    return sickDialogs[Math.floor(Math.random() * sickDialogs.length)];
  }

  const tier = moodSystem.favorTier;

  if (state === 'happy') {
    if (tier === 'clingy') {
      return "（整只贴过来蹭蹭）...最喜欢指挥官的摸头频率了！今天也要一直陪着我！";
    }
    if (tier === 'warm') {
      return "摸得挺舒服的嘛...好感度日志偷偷给你加分了哦！";
    }
    return "（轻微抖动）...只是神经元电荷微弱共振而已，你别想多了！";
  }

  if (state === 'idle') {
    if (systemMetrics.value.isOverload) {
      return `（呼哧呼哧抹汗）CPU 占用 ${systemMetrics.value.cpuUsage}%...机体核心过载，散热风扇拉满啦！`;
    }
    if (systemMetrics.value.isHot) {
      return `微处理器正在高频运转中（CPU ${systemMetrics.value.cpuUsage}%），额头有点发烫呢...`;
    }
    if (stats.hunger < 25) {
      return "机体充能低于 25% 了...快给本喵投喂冷聚变能量棒！";
    }
    if (stats.cleanliness < 40) {
      return "机体表面落了好多灰尘杂质...电路都变涩了，快带我洗个纳米澡吧！";
    }
    if (tier === 'clingy') {
      return "指挥官，你在忙什么代码？在屏幕右下角乖乖看着你呢。";
    }
    return "哼，神经连接良好在线...桌面散热效率 99.8%。";
  }

  const defaultList: Record<PetState, string[]> = {
    idle: ["哼，神经连接良好在线..."],
    happy: ["呼噜噜...电路都在发热了..."],
    walk: ["巡视内存地址中...这里怎么堆了这么多垃圾数据？", "活动一下机体关节，免得齿轮生锈。"],
    bored: ["哈啊...（打哈欠）你再不理我，我就要去挖矿消耗算力了！", "终端空闲率过高，觉得好无聊哦..."],
    sleep: ["进入低功耗待机模式...Zzz...不要拔我电源...", "休眠中...紧急事件请使用高优先级中断信号唤醒..."],
    speak: ["数据包解密完成：'其实有一点点想你，只有一点点！'"],
    drag: ["呀！重力感应器报警了！快放我下来！", "悬空异常！姿态控制算法正在疯狂纠偏！"],
    sick: [
      "咳咳...主板电容好痛...",
      "动不了了...机体运转效率降到 30% 了...",
      "指挥官...不要丢下生病的我不管呜..."
    ],
    typing: [
      "（噼里啪啦快速敲键）指挥官输入手速好快！数据流超频写入中！",
      "键轴敲击的声音真好听...哒哒哒！",
      "指令吞吐量暴涨！神经元网络共鸣中！"
    ],
    mouseMove: [
      "（小爪悄悄跟着光标晃动）瞄准光标...捕捉中！",
      "指针移动轨迹已捕捉，动作非常丝滑！"
    ],
    mouseClick: [
      "（啪嗒一下按下去）捕获到一次高频点击指令！",
      "精准命中目标地址！爪子已就绪！"
    ],
  };

  const list = defaultList[state] || defaultList.idle;
  return list[Math.floor(Math.random() * list.length)];
};

// 触发气泡展示
const triggerBubble = (text: string) => {
  bubbleText.value = text;
  showBubble.value = true;
  if (bubbleTimer) clearTimeout(bubbleTimer);
  bubbleTimer = window.setTimeout(() => {
    showBubble.value = false;
  }, 4200);
};

// 打开控制中心
const openControlCenter = () => {
  cyberSound.playBip();
  showControlCenter.value = true;
  if ((window as any).electronAPI?.setWindowSize) {
    (window as any).electronAPI.setWindowSize(700, 480);
  }
};

// 关闭控制中心
const closeControlCenter = () => {
  cyberSound.playClick();
  showControlCenter.value = false;
};

// 切换控制中心开关
const toggleControlCenter = () => {
  if (showControlCenter.value) {
    closeControlCenter();
  } else {
    openControlCenter();
  }
};

// 换模型事件响应
const handleModelChanged = (model: PetModelMeta) => {
  const modelDialogs: Record<string, string> = {
    'bocchi-chibi': '（抱紧吉他箱小声自语）那个...我也能当好指挥官的桌面宠物吗...呜...',
    'dimo-stand': '嗷呜！我是 Dimo 幻兽！今天也要元气满满地探索整个屏幕！',
    'ikkun': '露出了...咳咳！练习时长两年半的团雀数字宠物 ikkun 前来报到！',
    'chibi-rem': '雷姆会一直在指挥官身边，不管面对多困难的代码都会支持您！',
    'alpha-gengar': '桀桀桀...暗影幽灵耿鬼出现！小心不要被我恶作剧吓到哦~',
    'atri': '高性能机娘亚托莉启动！指挥官，今天也要和我一起拯救世界吗？',
    'denia': '德妮娅登台！今天的桌面舞台光芒四射呢~',
    'hu-tao-1-pet': '大丘丘病了二丘丘瞧，往生堂小胡桃来给你加油打气啦！',
    'tabbit': '叮当当~ 机器猫在此！需要从四次元口袋里拿什么道具吗？',
    'the-knight': '（静默拔出骨钉，眼神坚毅地注视着代码）...',
    'shinchan': '我是野原新之助，五岁！今天也要元气满满地捣乱哦~',
  };
  triggerBubble(modelDialogs[model.id] || `已成功切换为【${model.name}】形态！`);
};

// 换配饰事件响应
const handleAccessoryChanged = (acc: AccessoryMeta) => {
  if (acc.id === 'none') {
    triggerBubble('已取下身上的所有装饰挂件。');
  } else if (acc.id === 'basketball') {
    triggerBubble('获得专属小篮球！指挥官要看一段运球技术吗？');
  } else {
    triggerBubble(`佩戴上了【${acc.name}】！`);
  }
};

// 摸头抚摸判定
const handlePetHeadMove = (e: MouseEvent) => {
  if (isDragging.value || isMouseDown) return;

  const now = Date.now();
  if (lastMouseX !== 0 && lastMouseY !== 0) {
    const delta = Math.hypot(e.clientX - lastMouseX, e.clientY - lastMouseY);
    if (delta > 1.5 && delta < 50) {
      petMoveDistance += delta;
    }
  }
  lastMouseX = e.clientX;
  lastMouseY = e.clientY;

  if (petMoveDistance > 70 && now - lastStrokeTime > 1000) {
    petMoveDistance = 0;
    lastStrokeTime = now;

    moodSystem.petHead();
    cyberSound.playPurr();
    petStateMachine.setState('happy', 4000);
    if (stats.isSick) {
      triggerBubble("（虚弱地用头顶蹭蹭你的手心）...是指挥官吗...摸摸头感觉稍微舒服了一点点...");
    } else {
      triggerBubble(getDialogForState('happy'));
    }
  }
};

const handlePetHeadLeave = () => {
  petMoveDistance = 0;
  lastMouseX = 0;
  lastMouseY = 0;
};

// 投喂赛博能量零食
const handleFeed = () => {
  const res = moodSystem.feed();
  if (res.success) {
    cyberSound.playEat();
    petStateMachine.setState('happy', 3500);
  } else {
    cyberSound.playBip();
  }
  triggerBubble(res.message);
};

// 纳米清洁洗澡
const handleBath = () => {
  const res = moodSystem.bath();
  if (res.success) {
    cyberSound.playHappy();
    if (res.healBonus) {
      cyberSound.playPurr();
    }
  } else {
    cyberSound.playBip();
  }
  triggerBubble(res.message);
};

// 纳米吃药治疗
const handleTreat = () => {
  const res = moodSystem.treat();
  if (res.success) {
    cyberSound.playHappy();
    cyberSound.playPurr();
  } else {
    cyberSound.playBip();
  }
  triggerBubble(res.message);
};

// 背包道具使用响应
const handleItemUsed = (res: any) => {
  if (!res) return;
  if (res.success) {
    // 若不是严重故障状态，触发开启动作
    if (!stats.isSick) {
      petStateMachine.setState('happy', 3500);
    }
    // 优先呈现道具配置的趣味赛博台词
    triggerBubble(res.dialog || res.message);
  } else {
    cyberSound.playBip();
    triggerBubble(res.message);
  }
};

// 换装：通过系统对话框选取本地图片
const handleSelectCustomImage = async () => {
  try {
    if ((window as any).electronAPI?.selectLocalImage) {
      const imgUrl = await (window as any).electronAPI.selectLocalImage();
      if (imgUrl) {
        modelManager.setCustomAvatar(imgUrl);
        cyberSound.playHappy();
        triggerBubble("哇！新立绘装扮换好啦，指挥官快看看好看吗？");
      }
    }
  } catch (e) {
    console.warn('Select image failed', e);
  }
};

// 拖拽图片直接丢到宠物身上一键换装
const handlePetDrop = (e: DragEvent) => {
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
      triggerBubble("拖拽换装成功！新形象已经装载进机体啦！");
    }
  };
  reader.readAsDataURL(file);
};

// 还原默认角色形态
const handleResetDefaultAvatar = () => {
  modelManager.setCustomAvatar(null);
  cyberSound.playClick();
  triggerBubble("已卸下自定义立绘，恢复预置角色形态！");
};

// 调整缩放尺寸
const handleChangeScale = (newScale: number) => {
  petScale.value = newScale;
  cyberSound.playBip();
  if ((window as any).electronAPI?.setStore) {
    (window as any).electronAPI.setStore('pet.scale', newScale);
  }
};

// 鼠标按下拖拽窗口
const handleMouseDown = (e: MouseEvent) => {
  if (e.button !== 0) return;

  isMouseDown = true;
  hasMovedWindow = false;
  pressStartTime = Date.now();

  mouseOffsetX = e.clientX;
  mouseOffsetY = e.clientY;
};

// 全局鼠标移动
const handleGlobalMouseMove = (e: MouseEvent) => {
  if (!isMouseDown) return;

  const newWinX = Math.round(e.screenX - mouseOffsetX);
  const newWinY = Math.round(e.screenY - mouseOffsetY);

  if (!hasMovedWindow) {
    hasMovedWindow = true;
    isDragging.value = true;
    petStateMachine.setState('drag');
    triggerBubble("呀！不要抓着我乱晃呀！");
  }

  if ((window as any).electronAPI?.setWindowPosition) {
    (window as any).electronAPI.setWindowPosition(newWinX, newWinY);
  }
};

// 全局鼠标松开
const handleGlobalMouseUp = () => {
  if (!isMouseDown) return;
  isMouseDown = false;

  if (hasMovedWindow) {
    triggerLanding();
  } else {
    const duration = Date.now() - pressStartTime;
    if (duration < 350) {
      handlePetClick();
    }
  }
};

// 落地触发
const triggerLanding = () => {
  isDragging.value = false;
  hasMovedWindow = false;
  petStateMachine.setState('idle');

  cyberSound.playDrop();

  isLanding.value = true;
  setTimeout(() => {
    isLanding.value = false;
    reportPetCenterOffset();
  }, 600);

  triggerBubble("呼...终于回到安全基底了。");
};

// 单击身体
const handlePetClick = () => {
  moodSystem.interact();
  petStateMachine.recordInteraction();
  cyberSound.playClick();
  
  petStateMachine.setState('happy', 3500);
  cyberSound.playHappy();

  triggerBubble(getDialogForState('happy'));
};

// 静音切换
const toggleMute = () => {
  isMuted.value = cyberSound.toggleMute();
  if (!isMuted.value) {
    cyberSound.playClick();
  }
};

// 处理系统监控数据更新
const handleMetricsUpdate = (metrics: typeof systemMetrics.value) => {
  systemMetrics.value = metrics;

  if (metrics.isOverload && !lastOverloadState) {
    cyberSound.playOverloadAlert();
    const overloadDialogs = [
      `呜哇！CPU 占用率飙到 ${metrics.cpuUsage}% 了！散热风扇拉满，核心要融化啦！`,
      `算力严重过载！后台是在编译大型项目还是在跑本地大模型呀？！`,
      `头顶冒烟了...呜...（大汗淋漓）快帮我扇扇风，散热片好烫好烫！`,
      `系统内存已占用 ${metrics.memUsage}%！进程太多，机能散热管开始狂转了！`,
    ];
    triggerBubble(overloadDialogs[Math.floor(Math.random() * overloadDialogs.length)]);
  } else if (!metrics.isHot && lastHotState) {
    cyberSound.playCoolDown();
    triggerBubble("呼...CPU 降温了，机体核心散热完成，回到舒适低功耗状态~");
  } else if (metrics.isHot && !metrics.isOverload && !lastHotState) {
    triggerBubble(`检测到算力升高，CPU 负荷 ${metrics.cpuUsage}%...机体散热片微微升温。`);
  }

  lastOverloadState = metrics.isOverload;
  lastHotState = metrics.isHot;
};

// 交互：手动扇风降温
const handleCoolDown = () => {
  cyberSound.playBreezeFan();
  moodSystem.stats.favor = Math.min(100, moodSystem.stats.favor + 1);
  triggerBubble("（呼~ 一阵阵凉风吹过）...好舒服~ 散热排热效率瞬时提升 300%！");
};

// 退出应用
const closeApp = async () => {
  moodSystem.saveToStore();
  if ((window as any).electronAPI) {
    (window as any).electronAPI.closeWindow();
  }
};

// 最小化到任务栏
const minimizeApp = async () => {
  if ((window as any).electronAPI) {
    (window as any).electronAPI.minimizeWindow();
  }
};

// 动作切换
const handleStateChangeFromCard = (state: PetState) => {
  cyberSound.playBip();
  petStateMachine.setState(state);
  triggerBubble(getDialogForState(state));
};

onMounted(async () => {
  // 截图/回归用的调试口：只在 ?capture=1 时挂载，正常运行完全不存在。
  // 由 scripts/capture_preview.cjs 驱动，用来逐模型截「待机 / 打字 / 点击」。
  if (new URLSearchParams(window.location.search).has('capture')) {
    (window as any).__pet = {
      models: () => modelManager.models.value.map((m) => m.id),
      setModel: (id: string) => modelManager.setModel(id, false),
      setState: (state: PetState) => petStateMachine.setState(state),
      type: (label = 'A') => pushFloatingBadge(label, 'key', '⌨️'),
      click: () => pushFloatingBadge('L-Click', 'click', '🖱️'),
      hideBubble: () => { showBubble.value = false; },
      // 截图用：直接喂一个「鼠标相对宠物中心的位移」，绕过真实光标
      gaze: (dx: number, dy = 0) => globalHeadTracker.updateRelativePosition(dx, dy),
      gazeDebug: () => ({ ...globalHeadTracker.getState() }),
      // 截图用：把状态按住不放，避免 800ms 后自动回 idle 导致拍到的不是想要的状态
      pin: (state: PetState) => {
        clearInterval((window as any).__pinTimer);
        petStateMachine.setState(state);
        (window as any).__pinTimer = window.setInterval(() => petStateMachine.setState(state), 120);
      },
      unpin: () => clearInterval((window as any).__pinTimer),
      info: () => {
        const m = modelManager.currentModel;
        return { id: m.id, rig: m.inputRig ?? 'desk', handLine: m.handLine ?? 0.8, state: currentState.value };
      },
    };
  }

  // 确保窗口尺寸能容纳宠物 + 右侧控制面板
  if ((window as any).electronAPI?.setWindowSize) {
    (window as any).electronAPI.setWindowSize(700, 480);
  }

  bubbleTimer = window.setTimeout(() => {
    showBubble.value = false;
  }, 4500);

  // 从本地加载缩放与键鼠同步状态
  try {
    if ((window as any).electronAPI?.getStore) {
      const savedScale = await (window as any).electronAPI.getStore('pet.scale');
      if (savedScale) petScale.value = savedScale;
      const savedSync = await (window as any).electronAPI.getStore('settings.keyMouseSync');
      if (typeof savedSync === 'boolean') isKeyMouseSyncEnabled.value = savedSync;
      const savedSens = await (window as any).electronAPI.getStore('settings.gazeSensitivity');
      if (savedSens && ['off', 'low', 'medium', 'high'].includes(savedSens)) {
        globalHeadTracker.setSensitivity(savedSens as GazeSensitivity);
      } else {
        const savedHeadTrack = await (window as any).electronAPI.getStore('settings.headTrackEnabled');
        if (typeof savedHeadTrack === 'boolean') {
          globalHeadTracker.setEnabled(savedHeadTrack);
        }
      }
    }
  } catch (e) {
    console.warn(e);
  }

  // 监听来自 Electron 主进程的拖拽状态
  if ((window as any).electronAPI?.onDragState) {
    (window as any).electronAPI.onDragState((state: 'dragging' | 'landed') => {
      if (state === 'dragging') {
        petStateMachine.setState('drag');
        triggerBubble("呀！重力感应器报警了！快放我下来！");
      } else if (state === 'landed') {
        triggerLanding();
      }
    });
  }

  // 监听全局键鼠同步事件
  if ((window as any).electronAPI?.onKeyInput) {
    unsubKeyInput = (window as any).electronAPI.onKeyInput((payload: any) => {
      petStateMachine.recordInteraction();
      petStateMachine.setState('typing');
      pushFloatingBadge(payload.key, 'key', '⌨️');
    });
  }

  if ((window as any).electronAPI?.onMouseMove) {
    unsubMouseMove = (window as any).electronAPI.onMouseMove((payload: any) => {
      petStateMachine.recordInteraction();
      if (payload && typeof payload.dx === 'number' && typeof payload.dy === 'number') {
        globalHeadTracker.updateRelativePosition(payload.dx, payload.dy);
      }
    });
  }

  if ((window as any).electronAPI?.onMouseClick) {
    unsubMouseClick = (window as any).electronAPI.onMouseClick((payload: any) => {
      petStateMachine.recordInteraction();
      if (payload.action === 'down') {
        petStateMachine.setState('mouseClick');
        const btnLabel = payload.button === 'left' ? 'L-Click' : (payload.button === 'right' ? 'R-Click' : 'Click');
        pushFloatingBadge(btnLabel, 'click', '🖱️');
      }
    });
  }

  // 监听系统指标
  if ((window as any).electronAPI?.onSystemMetricsUpdate) {
    (window as any).electronAPI.onSystemMetricsUpdate(handleMetricsUpdate);
  }
  if ((window as any).electronAPI?.getSystemMetrics) {
    try {
      const initialMetrics = await (window as any).electronAPI.getSystemMetrics();
      if (initialMetrics) {
        systemMetrics.value = initialMetrics;
        lastOverloadState = initialMetrics.isOverload;
        lastHotState = initialMetrics.isHot;
      }
    } catch (e) {
      console.warn('Initial getSystemMetrics error', e);
    }
  }

  // 全局键盘监听
  window.addEventListener('mousemove', handleGlobalMouseMove);
  window.addEventListener('mouseup', handleGlobalMouseUp);
  window.addEventListener('resize', reportPetCenterOffset);
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && showControlCenter.value) {
      closeControlCenter();
    } else if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'g') {
      e.preventDefault();
      isGazeDebug.value = !isGazeDebug.value;
    } else if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'm') {
      e.preventDefault();
      if (isModelAudit.value) closeModelAudit();
      else openModelAudit();
    }
  });

  // 监听宠物舞台尺寸变化并实测上报中心偏移
  if (typeof ResizeObserver !== 'undefined' && petStageRef.value) {
    stageResizeObserver = new ResizeObserver(() => {
      reportPetCenterOffset();
    });
    stageResizeObserver.observe(petStageRef.value);
  }
  scheduleCenterOffsetReport();
  window.setTimeout(reportPetCenterOffset, 300);

  // 跨窗口广播同步响应
  windowSync.on((msg) => {
    if (msg.type === 'feed') handleFeed();
    if (msg.type === 'cool-down') handleCoolDown();
    if (msg.type === 'bath') handleBath();
    if (msg.type === 'treat') handleTreat();
    if (msg.type === 'use-item') handleItemUsed(msg.payload);
    if (msg.type === 'key-mouse-sync-changed') {
      if (!msg.payload) {
        floatingKeys.value = [];
        if (['typing', 'mouseMove', 'mouseClick'].includes(currentState.value)) {
          petStateMachine.setState(stats.isSick ? 'sick' : 'idle');
        }
      }
    }
    if (msg.type === 'gaze-sensitivity-changed' && typeof msg.payload === 'string') {
      globalHeadTracker.setSensitivity(msg.payload as GazeSensitivity);
    }
    if (msg.type === 'head-track-enabled-changed' && typeof msg.payload === 'boolean') {
      globalHeadTracker.setEnabled(msg.payload);
    }
  });
});

onUnmounted(() => {
  if (unsubKeyInput) unsubKeyInput();
  if (unsubMouseMove) unsubMouseMove();
  if (unsubMouseClick) unsubMouseClick();
  if (stageResizeObserver) {
    stageResizeObserver.disconnect();
    stageResizeObserver = null;
  }
  globalHeadTracker.destroy();
  moodSystem.destroy();
  petStateMachine.destroy();
  window.removeEventListener('mousemove', handleGlobalMouseMove);
  window.removeEventListener('mouseup', handleGlobalMouseUp);
  window.removeEventListener('resize', reportPetCenterOffset);
});
</script>

<template>
  <main 
    class="pet-main-window"
    @mouseenter="isHovered = true"
    @mouseleave="isHovered = false"
    @contextmenu.prevent="openControlCenter"
    @dragover.prevent
    @drop="handlePetDrop"
  >
    <!-- 1. 左侧宠物舞台区（固定 220px 宽度，永远独立清晰展现，绝不被遮盖） -->
    <div class="pet-left-stage">
      <!-- 顶部极简优雅悬浮胶囊 -->
      <div class="hover-controls" :class="{ visible: isHovered || showControlCenter }">
        <button 
          class="ctrl-pill-btn config-btn" 
          :class="{ active: showControlCenter }"
          :title="showControlCenter ? '收起右侧控制面板' : '右键或点击在右侧打开控制面板'" 
          @click.stop="toggleControlCenter"
        >
          <span class="pill-icon">⚙️</span>
          <span class="pill-text">{{ showControlCenter ? '收起面板' : '控制面板' }}</span>
        </button>
        <button class="ctrl-pill-btn icon-only" title="最小化" @click.stop="minimizeApp">─</button>
        <button class="ctrl-pill-btn icon-only close" title="关闭" @click.stop="closeApp">✕</button>
      </div>

      <!-- 赛博对话气泡 -->
      <transition name="pop">
        <div v-if="showBubble" class="speech-bubble">
          <div class="bubble-arrow"></div>
          <div class="bubble-content">
            <span class="cyber-prefix">[{{ modelManager.currentModel.name }}]:</span>
            {{ bubbleText }}
          </div>
        </div>
      </transition>

      <!-- 宠物舞台（支持整体尺寸缩放） -->
      <div 
        ref="petStageRef"
        class="pet-stage" 
        :class="{ 'landing-squash': isLanding }"
        :style="{ transform: `scale(${petScale})` }"
        @mousedown="handleMouseDown"
        @transitionend="reportPetCenterOffset"
      >
        <!-- 摸头交互响应区 -->
        <div 
          class="pet-head-hitbox"
          title="轻抚兽耳摸摸头（右键打开右侧控制中心，可拖拽本地图片到此一键换装）"
          @mousemove.stop="handlePetHeadMove"
          @mouseleave="handlePetHeadLeave"
        ></div>

        <!-- 宠物画布：严格 220×250，键盘/鼠标/键帽的百分比都以它为基准。
             以前直接挂在 .pet-stage 上，而 stage 还含状态胶囊，导致道具整体下沉到脚底以外。 -->
        <div class="pet-canvas">
          <!-- 宠物模型渲染组件（支持头部视角全屏鼠标转动追焦） -->
          <CyberAnimePet 
            :state="currentState" 
            :frame="currentFrame" 
            :custom-sprite-url="customAvatarUrl"
            :cpu-usage="systemMetrics.cpuUsage"
            :mem-usage="systemMetrics.memUsage"
            :is-overload="systemMetrics.isOverload"
            :is-hot="systemMetrics.isHot"
          />

          <!-- 3D 赛博机械键盘与鼠标交互桌面道具（宠物敲键盘、操作鼠标） -->
          <CyberDeskProps 
            :state="currentState" 
            :frame="currentFrame" 
            :enabled="isKeyMouseSyncEnabled" 
          />

          <!-- 实体按键立体键帽浮显层（参考 Bongo Cat / Clack-Clack 风格，从键盘正上方飞出） -->
          <div class="cyber-floating-keys-layer">
            <transition-group name="keycap-fly">
              <div 
                v-for="item in floatingKeys" 
                :key="item.id" 
                class="solid-keycap-item"
                :class="item.type"
                :style="{ 
                  left: `${item.xPct}%`, 
                  bottom: `${item.yPct}%`,
                  '--rot': `${item.rotation}deg`
                }"
              >
                <span class="keycap-text">{{ item.label }}</span>
                <span v-if="item.count > 1" class="keycap-combo">×{{ item.count }}</span>
              </div>
            </transition-group>
          </div>
        </div>

        <!-- 躯干下半部拖拽把手区 -->
        <div class="pet-body-drag" title="按住拖拽 SynthPaw（右键打开右侧控制中心，支持图片拖拽换装）"></div>

        <!-- 落地视觉特效 -->
        <div v-if="isLanding" class="landing-effect-container">
          <div class="shockwave wave-cyan"></div>
          <div class="shockwave wave-magenta"></div>
          <div class="ground-sparkles">
            <span class="sparkle sp1">✦</span>
            <span class="sparkle sp2">✦</span>
            <span class="sparkle sp3">✦</span>
          </div>
        </div>

        <!-- 底部状态指示胶囊 -->
        <div 
          class="state-pill" 
          :class="{ 
            'pill-sick': stats.isSick,
            'pill-overload': systemMetrics.isOverload && !stats.isSick, 
            'pill-hot': systemMetrics.isHot && !systemMetrics.isOverload && !stats.isSick 
          }"
          title="点击或右键在右侧打开控制面板"
          @click.stop="toggleControlCenter"
        >
          <span 
            class="pulse-indicator" 
            :class="[
              currentState, 
              { 
                'pulse-sick': stats.isSick,
                'pulse-red': systemMetrics.isOverload && !stats.isSick, 
                'pulse-orange': systemMetrics.isHot && !systemMetrics.isOverload && !stats.isSick 
              }
            ]"
          ></span>
          <span class="state-name">
            {{ stats.isSick ? '⚠️ 机体生病故障' : (systemMetrics.isOverload ? `算力过载 ${systemMetrics.cpuUsage}%` : (systemMetrics.isHot ? `核心发热 ${systemMetrics.cpuUsage}%` : STATE_METAS[currentState]?.label || '待机')) }}
          </span>
          <span class="mood-badge" :class="{ 'mood-sick': stats.isSick }">{{ Math.round(stats.moodScore) }}%</span>
        </div>
      </div>
    </div>

    <!-- 2. 右侧控制面板：纯 Flex 水平并排，在宠物右侧展开，绝对不遮盖宠物！ -->
    <transition name="panel-slide">
      <div v-if="showControlCenter" class="pet-right-panel-wrapper">
        <CyberControlCenter 
          :visible="true"
          :current-state="currentState"
          :stats="stats"
          :system-metrics="systemMetrics"
          :tier-label="tierLabel"
          :is-muted="isMuted"
          :scale="petScale"
          :has-custom-avatar="!!customAvatarUrl"
          @close="closeControlCenter"
          @change-state="handleStateChangeFromCard"
          @feed="handleFeed"
          @cool-down="handleCoolDown"
          @bath="handleBath"
          @treat="handleTreat"
          @toggle-mute="toggleMute"
          @change-scale="handleChangeScale"
          @select-custom-image="handleSelectCustomImage"
          @reset-default-avatar="handleResetDefaultAvatar"
          @model-changed="handleModelChanged"
          @accessory-changed="handleAccessoryChanged"
          @item-used="handleItemUsed"
          @minimize="minimizeApp"
          @close-app="closeApp"
        />
      </div>
    </transition>
    <!-- ?gazeDebug=1 调试浮层 -->
    <GazeDebugOverlay v-if="isGazeDebug" />
    <ModelAuditOverlay v-if="isModelAudit" @exit="closeModelAudit" />
  </main>
</template>

<style scoped>
/* 主窗口双栏布局：透明，未使用的空气区域穿透鼠标到桌面 */
.pet-main-window {
  position: relative;
  width: 100vw;
  height: 100vh;
  display: flex;
  flex-direction: row;
  align-items: flex-end;
  justify-content: flex-start;
  box-sizing: border-box;
  padding: 6px 10px;
  gap: 12px;
  overflow: visible;
  user-select: none;
  background: transparent;
  pointer-events: none; /* 穿透透明区域 */
}

/* 1. 左侧宠物舞台区：纯净小巧，固定 220px 宽度，接收点击/拖拽，永不被遮盖 */
.pet-left-stage {
  position: relative;
  width: 220px;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  padding-bottom: 8px;
  box-sizing: border-box;
  cursor: grab;
  flex-shrink: 0;
  pointer-events: auto; /* 宠物区接收交互事件 */
}

.pet-left-stage:active {
  cursor: grabbing;
}

/* 2. 右侧控制面板包装区：处于宠物右侧，相隔 12px，绝不与宠物重叠 */
.pet-right-panel-wrapper {
  width: 440px;
  height: calc(100% - 10px);
  max-height: 460px;
  flex-shrink: 0;
  pointer-events: auto; /* 控制面板接收交互事件 */
  display: flex;
}

/* 面板滑入滑出动效 */
.panel-slide-enter-active,
.panel-slide-leave-active {
  transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1);
}

.panel-slide-enter-from,
.panel-slide-leave-to {
  opacity: 0;
  transform: translateX(25px) scale(0.97);
}

/* 顶部悬浮胶囊 */
.hover-controls {
  position: absolute;
  top: 8px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 6px;
  opacity: 0;
  transition: all 0.25s ease;
  z-index: 60;
  -webkit-app-region: no-drag;
}

.hover-controls.visible {
  opacity: 1;
}

.ctrl-pill-btn {
  background: rgba(12, 18, 32, 0.92);
  border: 1px solid rgba(0, 243, 255, 0.5);
  color: #00f3ff;
  border-radius: 12px;
  padding: 3px 8px;
  font-size: 11px;
  display: flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;
  transition: all 0.2s ease;
  backdrop-filter: blur(8px);
  -webkit-app-region: no-drag;
}

.ctrl-pill-btn:hover {
  background: rgba(0, 243, 255, 0.25);
  border-color: #00f3ff;
  box-shadow: 0 0 10px rgba(0, 243, 255, 0.4);
}

.ctrl-pill-btn.config-btn:hover,
.ctrl-pill-btn.config-btn.active {
  background: #00f3ff;
  color: #0b0f19;
  font-weight: bold;
}

.ctrl-pill-btn.icon-only {
  width: 22px;
  height: 22px;
  padding: 0;
  justify-content: center;
  border-radius: 50%;
}

.ctrl-pill-btn.close:hover {
  border-color: #ff007f;
  background: #ff007f;
  color: #ffffff;
  box-shadow: 0 0 10px #ff007f;
}

.pill-text {
  font-size: 10px;
  letter-spacing: 0.5px;
}

/* 赛博对话气泡 */
.speech-bubble {
  position: absolute;
  top: 15px;
  max-width: 230px;
  background: rgba(10, 16, 26, 0.95);
  border: 1px solid #00f3ff;
  border-radius: 8px;
  padding: 8px 12px;
  box-shadow: 0 0 16px rgba(0, 243, 255, 0.4);
  backdrop-filter: blur(10px);
  z-index: 50;
  pointer-events: none;
}

.bubble-content {
  font-size: 12px;
  line-height: 1.45;
  color: #e0f7fa;
  text-shadow: 0 0 4px rgba(0, 243, 255, 0.5);
}

.cyber-prefix {
  color: #ff007f;
  font-weight: bold;
  margin-right: 4px;
  font-family: monospace;
}

.bubble-arrow {
  position: absolute;
  bottom: -6px;
  left: 50%;
  transform: translateX(-50%) rotate(45deg);
  width: 10px;
  height: 10px;
  background: #0a101a;
  border-right: 1px solid #00f3ff;
  border-bottom: 1px solid #00f3ff;
}

/* 宠物舞台 */
.pet-stage {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  cursor: grab;
  transition: transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1);
  transform-origin: center bottom;
}

.pet-stage:active {
  cursor: grabbing;
}

/* 宠物画布：定死 220×250，与 CyberAnimePet 容器一致。
   键盘、鼠标、键帽的百分比全部以它为基准，换成 stage 就会把道具挤到脚底以外。 */
.pet-canvas {
  position: relative;
  width: 220px;
  height: 250px;
  flex: 0 0 auto;
}

.pet-stage.landing-squash {
  animation: squashLanding 0.55s cubic-bezier(0.175, 0.885, 0.32, 1.275);
}

@keyframes squashLanding {
  0% { transform: scale(1, 1); }
  25% { transform: scale(1.18, 0.82) translateY(8px); }
  60% { transform: scale(0.94, 1.06) translateY(-4px); }
  100% { transform: scale(1, 1) translateY(0); }
}

/* 摸头判定热区 */
.pet-head-hitbox {
  position: absolute;
  top: 10px;
  width: 160px;
  height: 110px;
  z-index: 45;
  cursor: pointer;
  -webkit-app-region: no-drag;
}

/* 躯干下半部拖拽区 */
.pet-body-drag {
  position: absolute;
  bottom: 30px;
  width: 130px;
  height: 90px;
  z-index: 40;
  -webkit-app-region: drag;
  cursor: grab;
}

.pet-body-drag:active {
  cursor: grabbing;
}

/* 落地冲击波特效 */
.landing-effect-container {
  position: absolute;
  bottom: 24px;
  width: 220px;
  height: 40px;
  pointer-events: none;
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 30;
}

.shockwave {
  position: absolute;
  border-radius: 50%;
  animation: shockwaveExpand 0.55s ease-out forwards;
}

.wave-cyan {
  border: 2px solid #00f3ff;
  box-shadow: 0 0 12px #00f3ff;
}

.wave-magenta {
  border: 1.5px solid #ff007f;
  box-shadow: 0 0 12px #ff007f;
  animation-delay: 0.08s;
}

@keyframes shockwaveExpand {
  0% { width: 10px; height: 4px; opacity: 1; transform: scale(0.2); }
  60% { opacity: 0.8; }
  100% { width: 220px; height: 35px; opacity: 0; transform: scale(1); }
}

.ground-sparkles {
  position: absolute;
  width: 160px;
  display: flex;
  justify-content: space-around;
}

.sparkle {
  color: #00f3ff;
  font-size: 14px;
  opacity: 0;
  text-shadow: 0 0 8px #00f3ff;
  animation: sparklePop 0.5s ease-out forwards;
}

.sp1 { animation-delay: 0.05s; }
.sp2 { animation-delay: 0.1s; color: #ff007f; text-shadow: 0 0 8px #ff007f; font-size: 18px; }
.sp3 { animation-delay: 0.15s; }

@keyframes sparklePop {
  0% { transform: translateY(0) scale(0); opacity: 0; }
  50% { opacity: 1; transform: translateY(-12px) scale(1.3); }
  100% { transform: translateY(-20px) scale(0); opacity: 0; }
}

/* 底部状态指示胶囊 */
.state-pill {
  margin-top: 6px;
  background: rgba(11, 17, 30, 0.9);
  border: 1px solid rgba(0, 243, 255, 0.4);
  border-radius: 20px;
  padding: 4px 10px;
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  color: #00f3ff;
  box-shadow: 0 0 10px rgba(0, 243, 255, 0.25);
  backdrop-filter: blur(8px);
  cursor: pointer;
  transition: all 0.25s ease;
  z-index: 50;
  -webkit-app-region: no-drag;
}

.state-pill:hover {
  background: rgba(0, 243, 255, 0.2);
  border-color: #00f3ff;
  box-shadow: 0 0 15px rgba(0, 243, 255, 0.5);
  transform: translateY(-2px);
}

.state-pill.pill-overload {
  border-color: #ff2200;
  background: rgba(40, 10, 10, 0.92);
  color: #ff3300;
  box-shadow: 0 0 14px rgba(255, 34, 0, 0.5);
  animation: pulsePillOverload 0.8s ease-in-out infinite alternate;
}

.state-pill.pill-hot {
  border-color: #ff8800;
  background: rgba(35, 20, 10, 0.92);
  color: #ffaa00;
  box-shadow: 0 0 12px rgba(255, 136, 0, 0.4);
}

.state-pill.pill-sick {
  border-color: #ff0055;
  background: rgba(45, 10, 20, 0.95);
  color: #ff3366;
  box-shadow: 0 0 14px rgba(255, 0, 85, 0.55);
  animation: pulsePillSick 1.2s ease-in-out infinite alternate;
}

@keyframes pulsePillSick {
  from { box-shadow: 0 0 4px rgba(255, 0, 85, 0.4); transform: scale(1); }
  to { box-shadow: 0 0 16px rgba(255, 0, 85, 0.85); transform: scale(1.03); }
}

@keyframes pulsePillOverload {
  from { transform: scale(1); }
  to { transform: scale(1.04); }
}

.pulse-indicator {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #00f3ff;
  box-shadow: 0 0 6px #00f3ff;
  animation: pulse 1.6s infinite;
}

.pulse-indicator.pulse-red {
  background: #ff2200 !important;
  box-shadow: 0 0 8px #ff2200 !important;
  animation: pulse 0.7s infinite;
}

.pulse-indicator.pulse-orange {
  background: #ff8800 !important;
  box-shadow: 0 0 8px #ff8800 !important;
  animation: pulse 1.0s infinite;
}

.pulse-indicator.happy { background: #ff007f; box-shadow: 0 0 6px #ff007f; }
.pulse-indicator.sleep { background: #7c4dff; box-shadow: 0 0 6px #7c4dff; }
.pulse-indicator.drag { background: #ff3d00; box-shadow: 0 0 6px #ff3d00; }
.pulse-indicator.walk { background: #00e676; box-shadow: 0 0 6px #00e676; }
.pulse-indicator.sick,
.pulse-indicator.pulse-sick { 
  background: #ff0055 !important; 
  box-shadow: 0 0 10px #ff0055 !important; 
  animation: pulse 0.8s infinite;
}

@keyframes pulse {
  0% { transform: scale(0.9); opacity: 0.8; }
  50% { transform: scale(1.2); opacity: 1; }
  100% { transform: scale(0.9); opacity: 0.8; }
}

.mood-badge {
  font-size: 9px;
  background: rgba(0, 243, 255, 0.15);
  color: #00f3ff;
  padding: 1px 5px;
  border-radius: 10px;
}

.mood-badge.mood-sick {
  color: #ff6b6b;
  background: rgba(255, 0, 85, 0.2);
  border: 1px solid rgba(255, 0, 85, 0.5);
}

.pop-enter-active,
.pop-leave-active {
  transition: all 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275);
}

.pop-enter-from,
.pop-leave-to {
  opacity: 0;
  transform: scale(0.8) translateY(10px);
}

/* 实体按键立体键帽浮显层（参考 Bongo Cat / Clack-Clack 风格，从键盘正上方飞出） */
.cyber-floating-keys-layer {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  z-index: 60;
}

.solid-keycap-item {
  position: absolute;
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 22px;
  height: 22px;
  padding: 0 4px;
  background: linear-gradient(180deg, #ffffff 0%, #f1f5f9 100%);
  border: 1.5px solid #cbd5e1;
  border-radius: 5px;
  box-shadow: 0 2px 0 #94a3b8, 0 3px 6px rgba(0, 0, 0, 0.25);
  color: #0f172a;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'JetBrains Mono', monospace;
  font-size: 11px;
  font-weight: 800;
  pointer-events: none;
  box-sizing: border-box;
  transform-origin: center bottom;
  animation: keycapFlyUp 0.85s cubic-bezier(0.2, 0.8, 0.3, 1) forwards;
}

.solid-keycap-item.click {
  background: linear-gradient(180deg, #fff1f2 0%, #ffe4e6 100%);
  border-color: #fda4af;
  box-shadow: 0 2px 0 #fb7185, 0 3px 6px rgba(244, 63, 94, 0.3);
  color: #e11d48;
}

.keycap-text {
  line-height: 1;
  letter-spacing: 0.5px;
}

.keycap-combo {
  margin-left: 1px;
  font-size: 8px;
  color: #ea580c;
  font-weight: 900;
}

@keyframes keycapFlyUp {
  0% {
    opacity: 0;
    transform: translateY(12px) scale(0.6) rotate(var(--rot, 0deg));
  }
  20% {
    opacity: 1;
    transform: translateY(0px) scale(1.08) rotate(var(--rot, 0deg));
  }
  65% {
    opacity: 0.95;
    transform: translateY(-40px) scale(1) rotate(var(--rot, 0deg));
  }
  100% {
    opacity: 0;
    transform: translateY(-75px) scale(0.82) rotate(var(--rot, 0deg));
  }
}

.keycap-fly-enter-active,
.keycap-fly-leave-active {
  transition: all 0.2s ease;
}

.keycap-fly-leave-to {
  opacity: 0;
  transform: scale(0.5);
}
</style>
