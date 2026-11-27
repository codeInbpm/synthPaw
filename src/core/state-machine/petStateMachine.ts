import { ref } from 'vue';
import type { PetState, StateMeta } from './types';

// 预定义各状态元数据
export const STATE_METAS: Record<PetState, StateMeta> = {
  idle: {
    name: 'idle',
    label: '待机呼吸',
    frameRate: 6,
    totalFrames: 4,
  },
  happy: {
    name: 'happy',
    label: '开心情绪',
    duration: 3500,
    nextState: 'idle',
    frameRate: 8,
    totalFrames: 4,
  },
  walk: {
    name: 'walk',
    label: '桌面踱步',
    duration: 5000,
    nextState: 'idle',
    frameRate: 8,
    totalFrames: 4,
  },
  bored: {
    name: 'bored',
    label: '无聊打哈欠',
    duration: 6000,
    nextState: 'idle',
    frameRate: 4,
    totalFrames: 4,
  },
  sleep: {
    name: 'sleep',
    label: '睡眠待机',
    frameRate: 3,
    totalFrames: 4,
  },
  speak: {
    name: 'speak',
    label: '语音交互',
    duration: 4000,
    nextState: 'idle',
    frameRate: 8,
    totalFrames: 4,
  },
  drag: {
    name: 'drag',
    label: '悬空挣扎',
    frameRate: 10,
    totalFrames: 4,
  },
  sick: {
    name: 'sick',
    label: '机体生病',
    frameRate: 4,
    totalFrames: 4,
  },
  typing: {
    name: 'typing',
    label: '键盘敲击',
    duration: 800,
    nextState: 'idle',
    frameRate: 10,
    totalFrames: 4,
  },
  mouseMove: {
    name: 'mouseMove',
    label: '鼠标循迹',
    duration: 600,
    nextState: 'idle',
    frameRate: 8,
    totalFrames: 4,
  },
  mouseClick: {
    name: 'mouseClick',
    label: '鼠标点击',
    duration: 500,
    nextState: 'idle',
    frameRate: 10,
    totalFrames: 4,
  },
};

export class PetStateMachine {
  // 当前活动状态（响应式）
  public currentState = ref<PetState>('idle');
  // 当前动作帧索引
  public currentFrame = ref<number>(0);
  // 上次用户互动时间戳
  private lastInteractionTime = Date.now();
  // 临时状态计时器
  private stateTimer: number | null = null;
  // 帧动画定时器
  private animationTimer: number | null = null;
  // 生病状态外部检查器（解耦循环依赖）
  public isSickChecker: (() => boolean) | null = null;

  constructor() {
    this.startAnimationLoop();
    this.startBehaviorCheck();
  }

  // 获取当前状态元数据
  public get currentMeta(): StateMeta {
    return STATE_METAS[this.currentState.value] || STATE_METAS.idle;
  }

  // 检查是否处于生病优先级
  public get isSick(): boolean {
    return this.isSickChecker ? this.isSickChecker() : false;
  }

  // 切换宠物状态
  public setState(newState: PetState, customDuration?: number) {
    // 优先级 1：生病状态具有最高优先级约束
    if (this.isSick && !['sick', 'drag', 'speak', 'happy', 'sleep'].includes(newState)) {
      newState = 'sick';
    }

    // 优先级 2：悬空拖拽与 AI 对话不可被外来普通键鼠事件打断
    if ((this.currentState.value === 'drag' || this.currentState.value === 'speak') && 
        ['typing', 'mouseMove', 'mouseClick', 'walk', 'bored'].includes(newState)) {
      return;
    }

    // 优先级 3：打字输入（typing）优先级高于单纯鼠标漂移（mouseMove）
    if (this.currentState.value === 'typing' && newState === 'mouseMove') {
      return;
    }

    const meta = STATE_METAS[newState];
    const duration = customDuration ?? meta?.duration;

    // 若新旧状态相同，对连续触发型动作（typing, mouseMove, mouseClick, happy）仅刷新回退计时器，避免打断动画帧循环
    if (this.currentState.value === newState) {
      if (['typing', 'mouseMove', 'mouseClick', 'happy'].includes(newState)) {
        if (this.stateTimer) {
          clearTimeout(this.stateTimer);
          this.stateTimer = null;
        }
        if (duration && meta?.nextState) {
          this.stateTimer = window.setTimeout(() => {
            if (this.isSick) {
              this.setState('sick');
            } else {
              this.setState(meta.nextState!);
            }
          }, duration);
        }
      }
      return;
    }

    if (this.stateTimer) {
      clearTimeout(this.stateTimer);
      this.stateTimer = null;
    }

    this.currentState.value = newState;
    this.currentFrame.value = 0;
    this.resetAnimationLoop();

    // 如果该状态有持续时间或指定了时长，到期后自动切回下一状态
    if (duration && meta?.nextState) {
      this.stateTimer = window.setTimeout(() => {
        // 如果依然处于生病状态，自动流转回 sick 状态，否则回默认 nextState (idle)
        if (this.isSick) {
          this.setState('sick');
        } else {
          this.setState(meta.nextState!);
        }
      }, duration);
    }
  }

  // 记录用户交互，打断发呆并重置计时
  public recordInteraction() {
    this.lastInteractionTime = Date.now();
    if (this.isSick) {
      // 生病时不能被唤醒成普通待机，保持 sick 或在 sleep 中唤醒至 sick
      if (this.currentState.value === 'sleep') {
        this.setState('sick');
      }
      return;
    }

    if (this.currentState.value === 'bored' || this.currentState.value === 'sleep') {
      this.setState('idle');
    }
  }

  // 启动帧循环
  private startAnimationLoop() {
    const meta = this.currentMeta;
    const interval = 1000 / (meta?.frameRate || 6);

    this.animationTimer = window.setInterval(() => {
      const frames = meta?.totalFrames || 4;
      this.currentFrame.value = (this.currentFrame.value + 1) % frames;
    }, interval);
  }

  // 重启帧循环以适配新状态的帧率
  private resetAnimationLoop() {
    if (this.animationTimer) {
      clearInterval(this.animationTimer);
      this.animationTimer = null;
    }
    this.startAnimationLoop();
  }

  // 宠物自发行为定时检查（无操作过久自动发呆/睡觉/维持生病）
  private startBehaviorCheck() {
    window.setInterval(() => {
      // 拖拽、说话或键鼠操作活跃过程中不打断
      if (['drag', 'speak', 'typing', 'mouseMove', 'mouseClick'].includes(this.currentState.value)) {
        return;
      }

      // 生病优先级最高：若当前生病且不在睡眠或生病态，强制切入 sick
      if (this.isSick) {
        if (this.currentState.value !== 'sick' && this.currentState.value !== 'sleep') {
          this.setState('sick');
        }
        return;
      }

      const idleDuration = Date.now() - this.lastInteractionTime;

      // 超过 15 秒无操作，且当前处于 idle 时，偶尔切换为无聊或小步走
      if (this.currentState.value === 'idle' && idleDuration > 15000) {
        const randomRoll = Math.random();
        if (randomRoll < 0.4) {
          this.setState('bored');
        } else if (randomRoll < 0.7) {
          this.setState('walk');
        }
      }

      // 超过 60 秒完全无操作，进入浅睡眠节能状态
      if (idleDuration > 60000 && this.currentState.value !== 'sleep') {
        this.setState('sleep');
      }
    }, 4000);
  }

  // 销毁状态机
  public destroy() {
    if (this.stateTimer) clearTimeout(this.stateTimer);
    if (this.animationTimer) clearInterval(this.animationTimer);
  }
}

// 单例模式，方便全局各组件共享同一宠物状态机
export const petStateMachine = new PetStateMachine();
