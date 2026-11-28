import { app, BrowserWindow, ipcMain, screen, dialog } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import Store from 'electron-store';
import { globalInputListener } from './inputListener';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let mainWindow: BrowserWindow | null = null;
let controlWindow: BrowserWindow | null = null;
let metricsTimer: NodeJS.Timeout | null = null;

// 宠物中心相对于窗口左上角的逻辑像素偏移（由渲染进程实测上报，默认回退 110/120）
const PET_CENTER_CALIBRATION = { x: 0, y: 0 };
let petCenterOffset = { x: 110, y: 120 };

function resolveModelsDir(): string {
  const isDev = !!process.env.VITE_DEV_SERVER_URL;
  const candidates = isDev
    ? [path.join(__dirname, '../public/models'), path.join(__dirname, '../dist/models')]
    : [path.join(__dirname, '../dist/models'), path.join(__dirname, '../public/models')];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'index.json'))) {
      return dir;
    }
  }
  return candidates[0];
}

function resolveModelAssetUrl(modelsDir: string, assetPath?: string): string | undefined {
  if (!assetPath) return undefined;
  if (process.env.VITE_DEV_SERVER_URL) {
    return assetPath;
  }
  const rel = assetPath.replace(/^\/?models\//, '');
  return pathToFileURL(path.join(modelsDir, rel)).toString();
}

// 头层轴心：优先取 index.json 的 headPivot；缺省时回落读 build_head_layer.py 写出的 head-pivot.txt。
// 重新生成头层后轴心会变，若只靠手工同步 index.json，忘了就会绕错点旋转且没有任何报错。
const PIVOT_PATTERN = /^\d+(\.\d+)?%\s+\d+(\.\d+)?%$/;

function resolveHeadPivot(modelsDir: string, id: string, declared?: unknown): string | undefined {
  if (typeof declared === 'string' && PIVOT_PATTERN.test(declared.trim())) {
    return declared.trim();
  }
  try {
    const pivotFile = path.join(modelsDir, id, 'head-pivot.txt');
    if (fs.existsSync(pivotFile)) {
      const raw = fs.readFileSync(pivotFile, 'utf-8').trim();
      if (PIVOT_PATTERN.test(raw)) {
        return raw;
      }
      console.warn('[Main] head-pivot.txt 格式不合法，已忽略:', pivotFile, raw);
    }
  } catch (e) {
    console.warn('[Main] 读取 head-pivot.txt 失败:', e);
  }
  return undefined;
}

// 获取可靠加载的 Preload 脚本路径（优先使用 CJS 构建产物，彻底规避 ESM 模块化报错）
function getPreloadPath(): string {
  const cjsPath = path.join(__dirname, 'preload.cjs');
  if (fs.existsSync(cjsPath)) {
    return cjsPath;
  }
  return path.join(__dirname, 'preload.js');
}

// 系统监控指标类型
export interface SystemMetrics {
  cpuUsage: number;      // 0 ~ 100%
  memUsage: number;      // 0 ~ 100%
  isOverload: boolean;   // 高负载/算力过载标志 (CPU >= 80% 或 内存 >= 85%)
  isHot: boolean;        // 发热预警标志 (CPU >= 60% 或 内存 >= 70%)
  freeMemMb: number;     // 剩余内存 MB
  totalMemMb: number;    // 总内存 MB
}

// 缓存上一次采样 CPU 时钟以便计算差值百分比
interface CpuTimes {
  idle: number;
  total: number;
}

function getCpuAverages(): CpuTimes {
  const cpus = os.cpus();
  let idleMs = 0;
  let totalMs = 0;

  for (const cpu of cpus) {
    const { user, nice, sys, idle, irq } = cpu.times;
    idleMs += idle;
    totalMs += (user + nice + sys + idle + irq);
  }

  const count = cpus.length || 1;
  return {
    idle: idleMs / count,
    total: totalMs / count,
  };
}

let lastCpuTimes = getCpuAverages();

function calculateSystemMetrics(): SystemMetrics {
  // 1. 计算 CPU 使用率 (基于前后采样周期间各个 CPU 核心的 Tick 增量)
  const currentTimes = getCpuAverages();
  const idleDiff = currentTimes.idle - lastCpuTimes.idle;
  const totalDiff = currentTimes.total - lastCpuTimes.total;
  lastCpuTimes = currentTimes;

  let cpuUsage = 0;
  if (totalDiff > 0) {
    const rawUsage = 100 - (idleDiff / totalDiff) * 100;
    cpuUsage = Math.max(0, Math.min(100, Math.round(rawUsage)));
  }

  // 2. 计算系统内存占用率
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = totalMem - freeMem;
  const memUsage = Math.max(0, Math.min(100, Math.round((usedMem / totalMem) * 100)));

  const freeMemMb = Math.round(freeMem / (1024 * 1024));
  const totalMemMb = Math.round(totalMem / (1024 * 1024));

  // 3. 判定状态阈值
  const isOverload = cpuUsage >= 80 || memUsage >= 85;
  const isHot = cpuUsage >= 60 || memUsage >= 70;

  latestMetrics = {
    cpuUsage,
    memUsage,
    isOverload,
    isHot,
    freeMemMb,
    totalMemMb,
  };
  return latestMetrics;
}

// 内存指标最新缓存，保证首次调用或高频读取时稳定返回有效快照
let latestMetrics: SystemMetrics = calculateSystemMetrics();

// 初始化本地数据持久化仓库
const store = new Store({
  name: 'synthpaw_data',
  defaults: {
    pet: {
      favor: 60,
      energy: 90,
      hunger: 85,
      cleanliness: 85,
      health: 90,
      isSick: false,
      lowCleanDuration: 0,
      lastBathTime: 0,
      lastTreatTime: 0,
      nanoRepairCount: 5,
      mood: 'idle',
      lastSavedTime: Date.now(),
      customAvatarUrl: '', // 自定义角色贴图路径
      scale: 1.0,          // 角色尺寸缩放 0.8 ~ 1.5
    },
    settings: {
      volume: 0.5,
      apiKey: '',
      apiBaseUrl: 'https://api.openai.com/v1',
      modelName: 'gpt-4o-mini',
      keyMouseSync: true,
    },
    inventory: {
      capacity: 20,
      slots: [
        { slotIndex: 0, itemId: 'fusion_bar', count: 5 },
        { slotIndex: 1, itemId: 'cyber_can', count: 3 },
        { slotIndex: 2, itemId: 'nano_nutrient', count: 2 },
        { slotIndex: 3, itemId: 'sweet_data_cake', count: 2 },
        { slotIndex: 4, itemId: 'clean_spray', count: 2 },
        { slotIndex: 5, itemId: 'nano_repair_needle', count: 2 },
        { slotIndex: 6, itemId: 'mood_stabilizer', count: 1 },
        { slotIndex: 7, itemId: null, count: 0 },
        { slotIndex: 8, itemId: null, count: 0 },
        { slotIndex: 9, itemId: null, count: 0 },
        { slotIndex: 10, itemId: null, count: 0 },
        { slotIndex: 11, itemId: null, count: 0 },
        { slotIndex: 12, itemId: null, count: 0 },
        { slotIndex: 13, itemId: null, count: 0 },
        { slotIndex: 14, itemId: null, count: 0 },
        { slotIndex: 15, itemId: null, count: 0 },
        { slotIndex: 16, itemId: null, count: 0 },
        { slotIndex: 17, itemId: null, count: 0 },
        { slotIndex: 18, itemId: null, count: 0 },
        { slotIndex: 19, itemId: null, count: 0 },
      ],
      itemLastUsedTime: {},
    },
  },
});

const NORMAL_WIDTH = 700;
const NORMAL_HEIGHT = 480;

function createWindow() {
  const primaryDisplay = screen.getPrimaryDisplay();
  const { width: screenW, height: screenH } = primaryDisplay.workAreaSize;
  const initialX = Math.round(screenW - NORMAL_WIDTH - 25);
  const initialY = Math.round(screenH - NORMAL_HEIGHT - 20);

  mainWindow = new BrowserWindow({
    width: NORMAL_WIDTH,
    height: NORMAL_HEIGHT,
    x: initialX,
    y: initialY,
    transparent: true,
    frame: false,
    backgroundColor: '#00000000',
    alwaysOnTop: true,
    hasShadow: false,
    resizable: true,
    skipTaskbar: false,
    webPreferences: {
      preload: getPreloadPath(),
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  mainWindow.setMenuBarVisibility(false);
  mainWindow.setAlwaysOnTop(true, 'screen-saver');

  // 页面加载完成后立即推送一次最新监控数据
  mainWindow.webContents.on('did-finish-load', () => {
    mainWindow?.webContents.send('system-metrics-update', latestMetrics);
  });

  // 原生移动监听
  mainWindow.on('will-move', () => {
    mainWindow?.webContents.send('window-drag-state', 'dragging');
  });

  mainWindow.on('moved', () => {
    mainWindow?.webContents.send('window-drag-state', 'landed');
  });

  // 启动系统指标定时轮询（每 1000ms 刷新一次，灵敏同步任务管理器）
  if (metricsTimer) clearInterval(metricsTimer);
  metricsTimer = setInterval(() => {
    const metrics = calculateSystemMetrics();
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('system-metrics-update', metrics);
    }
    if (controlWindow && !controlWindow.isDestroyed()) {
      controlWindow.webContents.send('system-metrics-update', metrics);
    }
  }, 1000);

  // 解析并加载页面（GAZE_DEBUG=1 开视线调试浮层；MODEL_AUDIT=1 开全模型回归自检）
  const flag = (name: string) => Boolean(process.env[name] && process.env[name] !== '0');
  const debugQuery: Record<string, string> = {};
  if (flag('GAZE_DEBUG')) debugQuery.gazeDebug = '1';
  if (flag('MODEL_AUDIT')) debugQuery.modelAudit = '1';
  const hasDebugQuery = Object.keys(debugQuery).length > 0;
  const debugSearch = new URLSearchParams(debugQuery).toString();

  const rawDevUrl = process.env.VITE_DEV_SERVER_URL;
  if (rawDevUrl) {
    let cleanUrl = rawDevUrl.trim().split(/\s+/)[0];
    cleanUrl = cleanUrl.replace('localhost', '127.0.0.1');
    if (hasDebugQuery) {
      cleanUrl += (cleanUrl.includes('?') ? '&' : '?') + debugSearch;
    }

    const tryLoad = (retries = 5) => {
      mainWindow?.loadURL(cleanUrl).catch(() => {
        if (retries > 0) {
          setTimeout(() => tryLoad(retries - 1), 500);
        } else {
          const distIndex = path.join(__dirname, '../dist/index.html');
          mainWindow?.loadFile(distIndex, hasDebugQuery ? { query: debugQuery } : undefined);
        }
      });
    };
    tryLoad();
  } else {
    const distIndex = path.join(__dirname, '../dist/index.html');
    mainWindow.loadFile(distIndex, hasDebugQuery ? { query: debugQuery } : undefined);
  }
}

// 窗口定位 IPC
ipcMain.on('window-set-position', (_event, arg1: any, arg2?: any) => {
  if (!mainWindow) return;
  let targetX: number | undefined;
  let targetY: number | undefined;

  if (typeof arg1 === 'number' && typeof arg2 === 'number') {
    targetX = arg1;
    targetY = arg2;
  } else if (arg1 && typeof arg1.x === 'number' && typeof arg1.y === 'number') {
    targetX = arg1.x;
    targetY = arg1.y;
  }

  if (targetX !== undefined && targetY !== undefined && !isNaN(targetX) && !isNaN(targetY)) {
    mainWindow.setPosition(Math.round(targetX), Math.round(targetY));
  }
});

// 窗口尺寸设置 IPC
ipcMain.on('window-set-size', (_event, width: number, height: number) => {
  if (mainWindow && typeof width === 'number' && typeof height === 'number') {
    mainWindow.setSize(Math.round(width), Math.round(height));
  }
});

// 系统控制 IPC
ipcMain.on('window-minimize', () => {
  if (mainWindow) mainWindow.minimize();
});

ipcMain.on('window-close', () => {
  if (controlWindow && !controlWindow.isDestroyed()) {
    controlWindow.close();
  }
  if (mainWindow) mainWindow.close();
});

function openControlWindow() {
  if (controlWindow && !controlWindow.isDestroyed()) {
    controlWindow.show();
    controlWindow.focus();
    return;
  }

  const [petX, petY] = mainWindow ? mainWindow.getPosition() : [100, 100];
  const [petW] = mainWindow ? mainWindow.getSize() : [NORMAL_WIDTH, NORMAL_HEIGHT];
  const primaryDisplay = screen.getDisplayNearestPoint({ x: petX, y: petY });
  const workArea = primaryDisplay.workArea;

  const ctrlW = 460;
  const ctrlH = 560;

  // 默认定位在宠物正右侧 15px，绝不遮挡宠物！
  let ctrlX = petX + petW + 15;
  let ctrlY = Math.max(workArea.y + 10, petY - 50);

  // 如果右侧超出屏幕边缘，则智能定位在宠物左侧
  if (ctrlX + ctrlW > workArea.x + workArea.width) {
    ctrlX = Math.max(workArea.x + 10, petX - ctrlW - 15);
  }

  controlWindow = new BrowserWindow({
    width: ctrlW,
    height: ctrlH,
    x: ctrlX,
    y: ctrlY,
    transparent: true,
    frame: false,
    backgroundColor: '#00000000',
    alwaysOnTop: true,
    resizable: true,
    skipTaskbar: false,
    webPreferences: {
      preload: getPreloadPath(),
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  controlWindow.setMenuBarVisibility(false);
  controlWindow.setAlwaysOnTop(true, 'screen-saver');

  controlWindow.webContents.on('did-finish-load', () => {
    controlWindow?.webContents.send('system-metrics-update', latestMetrics);
  });

  const rawDevUrl = process.env.VITE_DEV_SERVER_URL;
  if (rawDevUrl) {
    let cleanUrl = rawDevUrl.trim().split(/\s+/)[0].replace('localhost', '127.0.0.1');
    controlWindow.loadURL(`${cleanUrl}#control-center`);
  } else {
    const distIndex = path.join(__dirname, '../dist/index.html');
    controlWindow.loadFile(distIndex, { hash: 'control-center' });
  }

  controlWindow.on('closed', () => {
    controlWindow = null;
    mainWindow?.webContents.send('control-window-closed');
  });
}

function closeControlWindow() {
  if (controlWindow && !controlWindow.isDestroyed()) {
    controlWindow.close();
    controlWindow = null;
  }
}

ipcMain.on('open-control-window', () => {
  openControlWindow();
});

ipcMain.on('close-control-window', () => {
  closeControlWindow();
});

ipcMain.on('window-set-expanded', (_event, expand: boolean) => {
  if (!mainWindow) return;
  const [currentX, currentY] = mainWindow.getPosition();
  const primaryDisplay = screen.getDisplayNearestPoint({ x: currentX, y: currentY });
  const workArea = primaryDisplay.workArea;

  if (expand && !isExpanded) {
    isExpanded = true;
    let targetX = currentX;
    // 如果向右展开超出屏幕边缘，则往左平移，确保左侧宠物与右侧面板都在视野内
    if (targetX + EXPANDED_WIDTH > workArea.x + workArea.width) {
      shiftedOffset = (targetX + EXPANDED_WIDTH) - (workArea.x + workArea.width - 20);
      targetX = Math.max(workArea.x + 10, currentX - shiftedOffset);
    } else {
      shiftedOffset = 0;
    }
    mainWindow.setBounds({
      x: Math.round(targetX),
      y: Math.round(currentY),
      width: EXPANDED_WIDTH,
      height: EXPANDED_HEIGHT,
    });
  } else if (!expand && isExpanded) {
    isExpanded = false;
    let targetX = currentX + shiftedOffset;
    shiftedOffset = 0;
    if (targetX + NORMAL_WIDTH > workArea.x + workArea.width) {
      targetX = workArea.x + workArea.width - NORMAL_WIDTH - 20;
    }
    mainWindow.setBounds({
      x: Math.round(targetX),
      y: Math.round(currentY),
      width: NORMAL_WIDTH,
      height: NORMAL_HEIGHT,
    });
  }
});

// 选择本地图片换装 IPC
ipcMain.handle('dialog-select-image', async () => {
  if (!mainWindow) return null;
  // 临时关闭最前置，避免弹窗在某些 Windows 桌面环境被遮挡
  mainWindow.setAlwaysOnTop(false);
  try {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '选择 SynthPaw 自定义角色立绘或贴图',
      properties: ['openFile'],
      filters: [
        { name: '图片素材 (*.png, *.jpg, *.jpeg, *.gif, *.webp)', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp'] },
      ],
    });

    if (!result.canceled && result.filePaths.length > 0) {
      const filePath = result.filePaths[0];
      const ext = path.extname(filePath).slice(1) || 'png';
      const data = fs.readFileSync(filePath);
      const mime = ext === 'jpg' ? 'jpeg' : ext;
      return `data:image/${mime};base64,${data.toString('base64')}`;
    }
  } catch (e) {
    console.error('Read selected image error', e);
  } finally {
    mainWindow.setAlwaysOnTop(true, 'screen-saver');
  }
  return null;
});

// 数据存储 IPC
ipcMain.handle('store-get', (_event, key: string) => {
  return store.get(key);
});

ipcMain.handle('store-set', (_event, key: string, value: any) => {
  store.set(key, value);
  return true;
});

// 系统资源指标采集 IPC（直接返回最新快照，避免瞬时并发采样破坏 tick 周期）
ipcMain.handle('system-get-metrics', () => {
  return latestMetrics;
});

// 宠物中心点本地偏移上报 IPC（由渲染进程实测 .cyber-anime-pet 相对窗口左上角位置）
ipcMain.on('pet-update-center-offset', (_event, offset: { x?: number; y?: number }) => {
  if (
    offset &&
    typeof offset.x === 'number' &&
    typeof offset.y === 'number' &&
    Number.isFinite(offset.x) &&
    Number.isFinite(offset.y)
  ) {
    petCenterOffset = { x: offset.x, y: offset.y };
  }
});

// 从磁盘读取模型清单（开发态读 public/models，生产态读 dist/models，避免 file:// fetch 限制）
ipcMain.handle('models-get-list', () => {
  try {
    const modelsDir = resolveModelsDir();
    const indexPath = path.join(modelsDir, 'index.json');
    if (!fs.existsSync(indexPath)) {
      return [];
    }
    const raw = fs.readFileSync(indexPath, 'utf-8');
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return [];

    return list.map((item: any) => {
      const id = String(item.id || '');
      // 头层与眼层按文件探测：head+body 启用转头；eyes 配合 head 或 body-no-eyes 启用动态眼球
      const headPath = id ? path.join(modelsDir, id, 'head.webp') : '';
      const bodyPath = id ? path.join(modelsDir, id, 'body.webp') : '';
      const eyesPath = id ? path.join(modelsDir, id, 'eyes.webp') : '';
      const noEyesBasePath = id ? path.join(modelsDir, id, 'body-no-eyes.webp') : '';
      const hasHeadLayer = Boolean(headPath && bodyPath && fs.existsSync(headPath) && fs.existsSync(bodyPath));
      const hasNoEyesBase = Boolean(noEyesBasePath && fs.existsSync(noEyesBasePath));
      const hasEyesLayer = Boolean(eyesPath && fs.existsSync(eyesPath) && (hasHeadLayer || hasNoEyesBase));
      return {
        ...item,
        id,
        renderer: 'spritesheet',
        facing: item.facing === 'left' || item.facing === 'right' ? item.facing : 'front',
        spritesheet: resolveModelAssetUrl(modelsDir, item.spritesheet),
        poster: resolveModelAssetUrl(modelsDir, item.poster),
        preview: resolveModelAssetUrl(modelsDir, item.preview),
        headLayer: resolveModelAssetUrl(modelsDir, hasHeadLayer ? (item.headLayer || `/models/${id}/head.webp`) : undefined),
        bodyLayer: resolveModelAssetUrl(modelsDir, hasHeadLayer ? (item.bodyLayer || `/models/${id}/body.webp`) : undefined),
        noEyesBaseLayer: resolveModelAssetUrl(modelsDir, hasNoEyesBase ? `/models/${id}/body-no-eyes.webp` : undefined),
        eyesLayer: resolveModelAssetUrl(modelsDir, hasEyesLayer ? (item.eyesLayer || `/models/${id}/eyes.webp`) : undefined),
        headPivot: hasHeadLayer ? resolveHeadPivot(modelsDir, id, item.headPivot) : undefined,
        cellWidth: Number(item.cellWidth) || 192,
        cellHeight: Number(item.cellHeight) || 208,
      };
    });
  } catch (e) {
    console.error('[Main] Failed to read models/index.json:', e);
    return [];
  }
});

// 键鼠同步状态控制 IPC
ipcMain.handle('input-sync-set-enabled', (_event, enabled: boolean) => {
  globalInputListener.setEnabled(!!enabled);
  const currentSettings = (store.get('settings') as any) || {};
  store.set('settings', { ...currentSettings, keyMouseSync: !!enabled });
  return true;
});

ipcMain.handle('input-sync-get-status', () => {
  return globalInputListener.getEnabled();
});

// 生命周期
app.whenReady().then(() => {
  createWindow();

  // 配置全局键鼠事件分发到主渲染窗口
  globalInputListener.setCallbacks({
    onKeyDown: (payload) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('input-key-event', payload);
      }
    },
    onMouseMove: (payload) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        try {
          const [winX, winY] = mainWindow.getPosition();
          const petCenterX = winX + petCenterOffset.x + PET_CENTER_CALIBRATION.x;
          const petCenterY = winY + petCenterOffset.y + PET_CENTER_CALIBRATION.y;
          const cursor = screen.getCursorScreenPoint();
          const curX = cursor ? cursor.x : payload.x;
          const curY = cursor ? cursor.y : payload.y;

          const dx = curX - petCenterX;
          const dy = curY - petCenterY;

          mainWindow.webContents.send('input-mouse-move', {
            ...payload,
            x: curX,
            y: curY,
            dx,
            dy,
          });
        } catch (e) {
          mainWindow.webContents.send('input-mouse-move', payload);
        }
      }
    },
    onMouseDown: (payload) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('input-mouse-click', payload);
      }
    },
    onMouseUp: (payload) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('input-mouse-click', payload);
      }
    },
  });

  // 读取设置初始化键鼠同步监听状态
  const userSettings = (store.get('settings') as any) || {};
  const isSyncEnabled = userSettings.keyMouseSync !== false;
  globalInputListener.setEnabled(isSyncEnabled);
  globalInputListener.start();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  globalInputListener.stop();
  if (metricsTimer) {
    clearInterval(metricsTimer);
    metricsTimer = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('will-quit', () => {
  globalInputListener.stop();
});
