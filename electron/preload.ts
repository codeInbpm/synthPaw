import { contextBridge, ipcRenderer } from 'electron';

export interface SystemMetrics {
  cpuUsage: number;      // 0 ~ 100%
  memUsage: number;      // 0 ~ 100%
  isOverload: boolean;   // 高负载/算力过载标志 (CPU >= 80% 或 内存 >= 85%)
  isHot: boolean;        // 发热预警标志 (CPU >= 60% 或 内存 >= 70%)
  freeMemMb: number;     // 剩余内存 MB
  totalMemMb: number;    // 总内存 MB
}

export interface KeyInputPayload {
  key: string;
  keyCode: number;
  time: number;
}

export interface MouseMovePayload {
  x: number;
  y: number;
  dx?: number;
  dy?: number;
  time: number;
}

export interface MouseClickPayload {
  button: 'left' | 'right' | 'middle' | 'other';
  action: 'down' | 'up';
  x: number;
  y: number;
  time: number;
}

// 向渲染进程（Vue 前端）暴露安全的系统 API
contextBridge.exposeInMainWorld('electronAPI', {
  minimizeWindow: () => ipcRenderer.send('window-minimize'),
  closeWindow: () => ipcRenderer.send('window-close'),
  setWindowPosition: (x: number, y: number) => ipcRenderer.send('window-set-position', x, y),
  setWindowSize: (w: number, h: number) => ipcRenderer.send('window-set-size', w, h),
  setWindowExpanded: (expand: boolean) => ipcRenderer.send('window-set-expanded', expand),
  openControlWindow: () => ipcRenderer.send('open-control-window'),
  closeControlWindow: () => ipcRenderer.send('close-control-window'),
  onControlWindowClosed: (callback: () => void) => {
    ipcRenderer.on('control-window-closed', () => callback());
  },
  onDragState: (callback: (state: 'dragging' | 'landed') => void) => {
    ipcRenderer.on('window-drag-state', (_event, state) => callback(state));
  },
  selectLocalImage: () => ipcRenderer.invoke('dialog-select-image'),
  getStore: (key: string) => ipcRenderer.invoke('store-get', key),
  setStore: (key: string, value: any) => ipcRenderer.invoke('store-set', key, value),
  // 实时系统资源监听与手动获取
  onSystemMetricsUpdate: (callback: (metrics: SystemMetrics) => void) => {
    ipcRenderer.on('system-metrics-update', (_event, metrics) => callback(metrics));
  },
  getSystemMetrics: (): Promise<SystemMetrics> => ipcRenderer.invoke('system-get-metrics'),

  // 全局键鼠事件监听与控制
  onKeyInput: (callback: (payload: KeyInputPayload) => void) => {
    const handler = (_event: any, payload: KeyInputPayload) => callback(payload);
    ipcRenderer.on('input-key-event', handler);
    return () => ipcRenderer.removeListener('input-key-event', handler);
  },
  onMouseMove: (callback: (payload: MouseMovePayload) => void) => {
    const handler = (_event: any, payload: MouseMovePayload) => callback(payload);
    ipcRenderer.on('input-mouse-move', handler);
    return () => ipcRenderer.removeListener('input-mouse-move', handler);
  },
  onMouseClick: (callback: (payload: MouseClickPayload) => void) => {
    const handler = (_event: any, payload: MouseClickPayload) => callback(payload);
    ipcRenderer.on('input-mouse-click', handler);
    return () => ipcRenderer.removeListener('input-mouse-click', handler);
  },
  setKeyMouseSyncEnabled: (enabled: boolean): Promise<boolean> => {
    return ipcRenderer.invoke('input-sync-set-enabled', enabled);
  },
  getKeyMouseSyncStatus: (): Promise<boolean> => {
    return ipcRenderer.invoke('input-sync-get-status');
  },

  // 视线追踪与动态模型清单 IPC
  updatePetCenterOffset: (offset: { x: number; y: number }) => {
    ipcRenderer.send('pet-update-center-offset', offset);
  },
  getModels: (): Promise<any[]> => {
    return ipcRenderer.invoke('models-get-list');
  },
});
