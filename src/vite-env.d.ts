/// <reference types="vite/client" />

export interface SystemMetrics {
  cpuUsage: number;
  memUsage: number;
  isOverload: boolean;
  isHot: boolean;
  freeMemMb: number;
  totalMemMb: number;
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
