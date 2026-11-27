/// <reference types="vite/client" />

export interface SystemMetrics {
  cpuUsage: number;
  memUsage: number;
  isOverload: boolean;
  isHot: boolean;
  freeMemMb: number;
  totalMemMb: number;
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
  lookX?: number;
  lookY?: number;
  rot?: number;
  time: number;
}

export interface MouseClickPayload {
  button: 'left' | 'right' | 'middle' | 'other';
  action: 'down' | 'up';
  x: number;
  y: number;
  time: number;
}

export interface ElectronAPI {
  minimizeWindow: () => void;
  closeWindow: () => void;
  setWindowPosition: (x: number, y: number) => void;
  setWindowSize: (w: number, h: number) => void;
  setWindowExpanded: (expand: boolean) => void;
  openControlWindow: () => void;
  closeControlWindow: () => void;
  onControlWindowClosed: (callback: () => void) => void;
  onDragState: (callback: (state: 'dragging' | 'landed') => void) => void;
  selectLocalImage: () => Promise<string | null>;
  getStore: (key: string) => Promise<any>;
  setStore: (key: string, value: any) => Promise<boolean>;
  onSystemMetricsUpdate: (callback: (metrics: SystemMetrics) => void) => void;
  getSystemMetrics: () => Promise<SystemMetrics>;

  // 全局键鼠事件监听与控制
  onKeyInput: (callback: (payload: KeyInputPayload) => void) => () => void;
  onMouseMove: (callback: (payload: MouseMovePayload) => void) => () => void;
  onMouseClick: (callback: (payload: MouseClickPayload) => void) => () => void;
  setKeyMouseSyncEnabled: (enabled: boolean) => Promise<boolean>;
  getKeyMouseSyncStatus: () => Promise<boolean>;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}

declare module "*.vue" {
  import type { DefineComponent } from "vue";
  const component: DefineComponent<{}, {}, any>;
  export default component;
}
