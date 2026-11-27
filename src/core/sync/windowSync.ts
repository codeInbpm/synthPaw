// 基于浏览器原生 BroadcastChannel 实现多窗口间状态毫秒级实时同步
export interface WindowSyncMessage {
  type: 
    | 'change-model' 
    | 'change-outfit' 
    | 'change-accessory' 
    | 'set-custom-avatar' 
    | 'change-state' 
    | 'feed' 
    | 'cool-down' 
    | 'bath'
    | 'treat'
    | 'change-scale' 
    | 'toggle-mute'
    | 'key-mouse-sync-changed'
    | 'head-track-enabled-changed'
    | 'gaze-sensitivity-changed'
    | 'use-item'
    | 'inventory-updated'
    | 'sync-stats'
    | 'sync-metrics';
  payload?: any;
}

class WindowSync {
  private channel: BroadcastChannel | null = null;
  private listeners: ((msg: WindowSyncMessage) => void)[] = [];

  constructor() {
    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel('synthpaw_multiverse_sync');
      this.channel.onmessage = (event) => {
        const msg = event.data as WindowSyncMessage;
        this.listeners.forEach((listener) => listener(msg));
      };
    }
  }

  public send(type: WindowSyncMessage['type'], payload?: any) {
    if (this.channel) {
      try {
        this.channel.postMessage({ type, payload });
      } catch (e) {
        console.warn('BroadcastChannel postMessage error', e);
      }
    }
  }

  public on(listener: (msg: WindowSyncMessage) => void) {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }
}

export const windowSync = new WindowSync();
