import { contextBridge, ipcRenderer } from 'electron';

export interface SystemMetrics {
  cpuUsage: number;      // 0 ~ 100%
  memUsage: number;      // 0 ~ 100%
  isOverload: boolean;   // 高负载/算力过载标志 (CPU >= 80% 或 内存 >= 85%)
  isHot: boolean;        // 发热预警标志 (CPU >= 60% 或 内存 >= 70%)
  freeMemMb: number;     // 剩余内存 MB
  totalMemMb: number;    // 总内存 MB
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
});
