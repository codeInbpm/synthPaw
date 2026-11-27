import { createRequire } from 'node:module';
import { systemPreferences } from 'electron';

const require = createRequire(import.meta.url);
const { uIOhook, UiohookKey } = require('uiohook-napi');

// 键鼠事件负载接口
export interface KeyInputPayload {
  key: string;       // 友好的显示按键名（如 "A", "Space", "Ctrl", "Enter"）
  keyCode: number;
  time: number;
}

export interface MouseMovePayload {
  x: number;
  y: number;
  time: number;
}

export interface MouseClickPayload {
  button: 'left' | 'right' | 'middle' | 'other';
  action: 'down' | 'up';
  x: number;
  y: number;
  time: number;
}

export interface InputListenerCallbacks {
  onKeyDown?: (payload: KeyInputPayload) => void;
  onMouseMove?: (payload: MouseMovePayload) => void;
  onMouseDown?: (payload: MouseClickPayload) => void;
  onMouseUp?: (payload: MouseClickPayload) => void;
}

// 友好按键名称美化映射表
const SPECIAL_KEY_ALIASES: Record<string, string> = {
  BracketLeft: '[',
  BracketRight: ']',
  Backquote: '`',
  Minus: '-',
  Equal: '=',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backslash: '\\',
  CtrlRight: 'Ctrl',
  AltRight: 'Alt',
  ShiftRight: 'Shift',
  MetaRight: 'Win',
  Meta: 'Win',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Escape: 'Esc',
  Backspace: '⌫',
  Enter: '⏎',
  Space: 'Space',
  Tab: 'Tab',
};

// 根据 UiohookKey 初始化 KeyCode -> 键名 字典
const KEY_NAME_MAP = new Map<number, string>();
for (const [name, code] of Object.entries(UiohookKey)) {
  if (typeof code === 'number' && !KEY_NAME_MAP.has(code)) {
    const formattedName = SPECIAL_KEY_ALIASES[name] || name;
    KEY_NAME_MAP.set(code, formattedName);
  }
}

export class GlobalInputListener {
  private isRunning = false;
  private isEnabled = true;
  private callbacks: InputListenerCallbacks = {};

  // 节流控制：高频鼠标移动（限制在约 30ms 触发一次，即 ~33fps）
  private lastMouseMoveTime = 0;
  private readonly MOUSE_THROTTLE_MS = 30;
  private lastMouseX = -1;
  private lastMouseY = -1;
  private readonly MOUSE_MIN_DISTANCE_SQ = 16; // 最小位移 4px，有效滤除传感器细微底噪抖动

  constructor(callbacks?: InputListenerCallbacks) {
    if (callbacks) {
      this.callbacks = callbacks;
    }
    this.setupHooks();
  }

  // 注册或更新回调
  public setCallbacks(callbacks: InputListenerCallbacks) {
    this.callbacks = callbacks;
  }

  // 检查系统全局输入监听权限
  public checkPermission(): { granted: boolean; platform: string; message?: string } {
    const platform = process.platform;
    if (platform === 'darwin') {
      try {
        const isTrusted = systemPreferences.isTrustedAccessibilityClient(false);
        if (!isTrusted) {
          return {
            granted: false,
            platform: 'darwin',
            message: 'macOS 需要在「系统偏好设置 -> 隐私与安全性 -> 辅助功能」中允许 SynthPaw 监听输入。',
          };
        }
      } catch (err) {
        console.warn('[InputListener] 辅助功能权限检测异常:', err);
      }
    }
    // Windows 与 Linux 通常直接具备 Hook 权限（除非被特殊安全沙箱限制）
    return { granted: true, platform };
  }

  // 开启全局监听
  public start(): boolean {
    if (this.isRunning) return true;

    const perm = this.checkPermission();
    if (!perm.granted) {
      console.warn('[InputListener] 无法启动全局输入监听:', perm.message);
      return false;
    }

    try {
      uIOhook.start();
      this.isRunning = true;
      console.log('[InputListener] 全局键鼠监听已启动');
      return true;
    } catch (err) {
      console.error('[InputListener] 启动全局键鼠监听失败:', err);
      this.isRunning = false;
      return false;
    }
  }

  // 停止全局监听
  public stop() {
    if (!this.isRunning) return;
    try {
      uIOhook.stop();
      this.isRunning = false;
      console.log('[InputListener] 全局键鼠监听已停止');
    } catch (err) {
      console.error('[InputListener] 停止全局键鼠监听失败:', err);
    }
  }

  // 动态启用/禁用事件分发（保留 hook 但不发事件）
  public setEnabled(enabled: boolean) {
    this.isEnabled = enabled;
  }

  public getEnabled(): boolean {
    return this.isEnabled;
  }

  public getRunning(): boolean {
    return this.isRunning;
  }

  // 解析并格式化按键名
  private resolveKeyName(keyCode: number): string {
    const mapped = KEY_NAME_MAP.get(keyCode);
    if (mapped) return mapped;
    return `K${keyCode}`;
  }

  // 鼠标按键解析
  private resolveMouseButton(button: number): 'left' | 'right' | 'middle' | 'other' {
    switch (button) {
      case 1:
        return 'left';
      case 2:
        return 'right';
      case 3:
        return 'middle';
      default:
        return 'other';
    }
  }

  // 配置底层 hook 事件监听
  private setupHooks() {
    // 键盘按下事件（严格保障隐私：只传递显示键名用于驱动动画与霓虹浮显，不持久化、不上传）
    uIOhook.on('keydown', (e) => {
      if (!this.isEnabled) return;
      const keyName = this.resolveKeyName(e.keycode);
      this.callbacks.onKeyDown?.({
        key: keyName,
        keyCode: e.keycode,
        time: Date.now(),
      });
    });

    // 鼠标移动事件（带节流与微震动过滤）
    uIOhook.on('mousemove', (e) => {
      if (!this.isEnabled) return;
      const now = Date.now();
      if (now - this.lastMouseMoveTime < this.MOUSE_THROTTLE_MS) {
        return;
      }

      const dx = e.x - this.lastMouseX;
      const dy = e.y - this.lastMouseY;
      if (this.lastMouseX !== -1 && (dx * dx + dy * dy) < this.MOUSE_MIN_DISTANCE_SQ) {
        return;
      }

      this.lastMouseMoveTime = now;
      this.lastMouseX = e.x;
      this.lastMouseY = e.y;

      this.callbacks.onMouseMove?.({
        x: e.x,
        y: e.y,
        time: now,
      });
    });

    // 鼠标按下事件
    uIOhook.on('mousedown', (e) => {
      if (!this.isEnabled) return;
      this.callbacks.onMouseDown?.({
        button: this.resolveMouseButton(e.button as number),
        action: 'down',
        x: e.x,
        y: e.y,
        time: Date.now(),
      });
    });

    // 鼠标释放事件
    uIOhook.on('mouseup', (e) => {
      if (!this.isEnabled) return;
      this.callbacks.onMouseUp?.({
        button: this.resolveMouseButton(e.button as number),
        action: 'up',
        x: e.x,
        y: e.y,
        time: Date.now(),
      });
    });
  }
}

// 导出单例实例供主进程直接使用
export const globalInputListener = new GlobalInputListener();
