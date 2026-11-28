import { reactive, readonly } from 'vue';
import type { PetState } from '../state-machine/types';

/**
 * 鼠标相对位移与时间归一化头部/视线追踪器 (Head & Gaze Tracker)
 * 增强版：
 * - 肉眼一眼可见的转头/位移幅度（yaw ±10° / shift ±12,7px / eye ±4.5,3.2px）
 * - 三层生理错时序（眼神 0.035s -> 位移 0.055s -> 转头 0.11s）
 * - 中线迟滞 ±24px 驱动左右翻面 flipX（1 / -1），防抽搐
 * - 解除 happy 抑制，仅 sleep/typing/drag 归零、sick ×0.4
 */

export type GazeSensitivity = 'off' | 'low' | 'medium' | 'high';
export type AttentionPhase = 'active' | 'relaxed' | 'idle' | 'peek';

export const SENSITIVITY_GAIN: Record<GazeSensitivity, number> = {
  off: 0,
  low: 0.6,
  medium: 1.0,
  high: 1.35,
};

export interface TrackerState {
  headYaw: number;
  headShiftX: number;
  headShiftY: number;
  eyeOffsetX: number;
  eyeOffsetY: number;
  /** 当前期望朝向：-1 = 光标在左，+1 = 光标在右，0 = 闲置归正 */
  facingX: -1 | 0 | 1;
  distanceWeight: number;
}

export interface TrackerDebugState {
  isLoopRunning: boolean;
  fps: number;
  petState: PetState;
  stateWeight: number;
  sensitivity: GazeSensitivity;
  gain: number;
  attentionPhase: AttentionPhase;
  attentionWeight: number;
  facingX: -1 | 0 | 1;
  lastDx: number;
  lastDy: number;
}

// 集中状态抑制表：解除 happy 抑制，仅 sleep/typing/drag -> 0，sick -> 0.4
const STATE_WEIGHT_MAP: Partial<Record<PetState, number>> = {
  sleep: 0,
  typing: 0,
  drag: 0,
  sick: 0.4,
};

export class HeadTracker {
  private sensitivity: GazeSensitivity = 'medium';
  private gain = SENSITIVITY_GAIN.medium;
  private stateWeight = 1;
  private attentionPhase: AttentionPhase = 'idle';
  private attentionWeight = 0;
  private facingX: -1 | 0 | 1 = 0;
  private lastPeekDir: -1 | 1 = 1;

  // 未经 gain / stateWeight / attentionWeight 缩放的原始方向目标
  private rawTargetYaw = 0;
  private rawTargetShiftX = 0;
  private rawTargetShiftY = 0;
  private rawTargetEyeX = 0;
  private rawTargetEyeY = 0;
  private rawTargetDistWeight = 0;

  // 有效平滑目标
  private targetYaw = 0;
  private targetShiftX = 0;
  private targetShiftY = 0;
  private targetEyeX = 0;
  private targetEyeY = 0;
  private targetDistWeight = 0;

  private current = reactive<TrackerState>({
    headYaw: 0,
    headShiftX: 0,
    headShiftY: 0,
    eyeOffsetX: 0,
    eyeOffsetY: 0,
    facingX: 0,
    distanceWeight: 0,
  });

  private debug = reactive<TrackerDebugState>({
    isLoopRunning: false,
    fps: 0,
    petState: 'idle',
    stateWeight: 1,
    sensitivity: 'medium',
    gain: 1.0,
    attentionPhase: 'idle',
    attentionWeight: 0,
    facingX: 0,
    lastDx: 0,
    lastDy: 0,
  });

  // 生理级三层错时序：眼神最快锁定 -> 身体微探 -> 转头跟上
  private readonly TAU_EYE_SEC = 0.035;
  private readonly TAU_SHIFT_SEC = 0.055;
  private readonly TAU_YAW_SEC = 0.11;
  private readonly TAU_WEIGHT_SEC = 0.08;
  private readonly MAX_DT_SEC = 0.05;
  private readonly CONVERGE_EPS = 0.004;

  // 增强感知幅度（全局统一，不按模型分）
  private readonly DEADZONE_RADIUS = 36;
  private readonly SAT_X = 360;
  private readonly SAT_Y = 260;
  private readonly HYSTERESIS_X = 24;
  private readonly MAX_SHIFT_X = 16.0;
  private readonly MAX_SHIFT_Y = 10.0;
  private readonly MAX_HEAD_YAW = 16.0;
  private readonly MAX_EYE_X = 5.0;
  private readonly MAX_EYE_Y = 3.5;

  // 注意力衰减（8s 松弛 / 20s 归零）与随机偷看（25~60s 一次，持续 1.2s，幅度 ×0.6）
  private readonly DECAY_DELAY_MS = 8000;
  private readonly DECAY_WEIGHT = 0.55;
  private readonly IDLE_DELAY_MS = 20000;
  private readonly PEEK_MIN_MS = 25000;
  private readonly PEEK_MAX_MS = 60000;
  private readonly PEEK_DURATION_MS = 1200;
  private readonly PEEK_AMPLITUDE = 0.6;

  private animFrameId: number | null = null;
  private lastTickTime = 0;
  private fpsFrameCount = 0;
  private fpsWindowStart = 0;

  private decayTimer: number | null = null;
  private idleTimer: number | null = null;
  private peekScheduleTimer: number | null = null;
  private peekEndTimer: number | null = null;

  constructor() {
    this.scheduleNextPeek();
  }

  public setSensitivity(level: GazeSensitivity) {
    if (!(level in SENSITIVITY_GAIN)) return;
    this.sensitivity = level;
    this.gain = SENSITIVITY_GAIN[level];
    this.debug.sensitivity = level;
    this.debug.gain = this.gain;

    if (this.gain <= 0) {
      this.clearAttentionTimers();
      this.attentionPhase = 'idle';
      this.attentionWeight = 0;
      this.facingX = 0;
      this.debug.attentionPhase = 'idle';
      this.debug.attentionWeight = 0;
      this.debug.facingX = 0;
      this.current.facingX = 0;
      this.clearRawTargets();
      this.applyWeightedTargets();
    } else {
      this.applyWeightedTargets();
      if (this.attentionPhase === 'idle') {
        this.scheduleNextPeek();
      }
    }
  }

  public getSensitivity(): GazeSensitivity {
    return this.sensitivity;
  }

  public setEnabled(val: boolean) {
    this.setSensitivity(val ? (this.sensitivity === 'off' ? 'medium' : this.sensitivity) : 'off');
  }

  public getEnabled(): boolean {
    return this.gain > 0;
  }

  public setPetState(state: PetState) {
    const nextWeight = STATE_WEIGHT_MAP[state] ?? 1;
    this.debug.petState = state;
    if (nextWeight !== this.stateWeight) {
      this.stateWeight = nextWeight;
      this.debug.stateWeight = nextWeight;
      if (nextWeight === 0) {
        this.clearPeekTimers();
        this.current.facingX = 0;
        if (this.attentionPhase === 'peek') {
          this.attentionPhase = 'idle';
          this.attentionWeight = 0;
          this.debug.attentionPhase = 'idle';
          this.debug.attentionWeight = 0;
          this.clearRawTargets();
        }
      } else if (this.attentionPhase === 'idle' && this.gain > 0) {
        this.scheduleNextPeek();
      }
      this.applyWeightedTargets();
    }
  }

  public getState() {
    return readonly(this.current);
  }

  public getDebugState() {
    return readonly(this.debug);
  }

  /**
   * 接收鼠标相对于宠物中心点的相对位移 (dx, dy)
   */
  public updateRelativePosition(dx: number, dy: number) {
    this.debug.lastDx = Math.round(dx);
    this.debug.lastDy = Math.round(dy);

    if (this.gain <= 0) return;

    // 1. 中线迟滞：防光标在 0 附近来回穿线导致左右抽搐与频繁翻面
    if (this.facingX === -1 && dx > this.HYSTERESIS_X) {
      this.facingX = 1;
    } else if (this.facingX === 1 && dx < -this.HYSTERESIS_X) {
      this.facingX = -1;
    } else if (this.facingX === 0 && Math.abs(dx) > this.HYSTERESIS_X) {
      this.facingX = dx > 0 ? 1 : -1;
    }
    this.debug.facingX = this.facingX;

    // 纯粹上报期望朝向（-1=左，+1=右），具体是否水平翻面由组件结合模型默认 facing 决定
    this.current.facingX = this.stateWeight > 0 ? this.facingX : 0;

    let effDx = dx;
    if (this.facingX === -1 && dx > 0) {
      effDx = 0;
    } else if (this.facingX === 1 && dx < 0) {
      effDx = 0;
    }

    // 2. 极坐标 + 圆形死区 (36px) + 椭圆饱和 (360 / 260)
    const d = Math.hypot(effDx, dy);
    let weight = 0;
    let cosT = 0;
    let sinT = 0;

    if (d > this.DEADZONE_RADIUS) {
      const theta = Math.atan2(dy, effDx);
      cosT = Math.cos(theta);
      sinT = Math.sin(theta);
      const rSat = 1 / Math.hypot(cosT / this.SAT_X, sinT / this.SAT_Y);
      const denom = Math.max(1, rSat - this.DEADZONE_RADIUS);
      const t = Math.max(0, Math.min(1, (d - this.DEADZONE_RADIUS) / denom));
      weight = t * t * (3 - 2 * t);
    }

    // 3. 方向分量映射（仅水平分量驱动倾斜，对角线绝不超 MAX_HEAD_YAW）
    this.rawTargetDistWeight = weight;
    this.rawTargetShiftX = cosT * this.MAX_SHIFT_X * weight;
    this.rawTargetShiftY = sinT * this.MAX_SHIFT_Y * weight;
    this.rawTargetYaw = cosT * this.MAX_HEAD_YAW * weight;
    this.rawTargetEyeX = cosT * this.MAX_EYE_X * weight;
    this.rawTargetEyeY = sinT * this.MAX_EYE_Y * weight;

    // 4. 刷新注意力状态为活跃，并重设 8s 衰减 / 20s 归零计时器
    this.clearAttentionTimers();
    this.attentionPhase = 'active';
    this.attentionWeight = 1.0;
    this.debug.attentionPhase = 'active';
    this.debug.attentionWeight = 1.0;

    this.applyWeightedTargets();

    this.decayTimer = window.setTimeout(() => {
      this.decayTimer = null;
      this.attentionPhase = 'relaxed';
      this.attentionWeight = this.DECAY_WEIGHT;
      this.debug.attentionPhase = 'relaxed';
      this.debug.attentionWeight = this.DECAY_WEIGHT;
      this.applyWeightedTargets();
    }, this.DECAY_DELAY_MS);

    this.idleTimer = window.setTimeout(() => {
      this.idleTimer = null;
      this.enterIdlePhase();
    }, this.IDLE_DELAY_MS);
  }

  private enterIdlePhase() {
    this.clearAttentionTimers();
    this.attentionPhase = 'idle';
    this.attentionWeight = 0;
    this.facingX = 0;
    this.debug.attentionPhase = 'idle';
    this.debug.attentionWeight = 0;
    this.debug.facingX = 0;
    this.current.facingX = 0;
    this.clearRawTargets();
    this.applyWeightedTargets();
    this.scheduleNextPeek();
  }

  private scheduleNextPeek() {
    this.clearPeekTimers();
    if (this.gain <= 0 || this.stateWeight <= 0 || this.attentionPhase !== 'idle') {
      return;
    }
    const delay = this.PEEK_MIN_MS + Math.random() * (this.PEEK_MAX_MS - this.PEEK_MIN_MS);
    this.peekScheduleTimer = window.setTimeout(() => {
      this.peekScheduleTimer = null;
      this.triggerPeek();
    }, delay);
  }

  private triggerPeek() {
    if (this.gain <= 0 || this.stateWeight <= 0 || this.attentionPhase !== 'idle') {
      return;
    }

    const dir: -1 | 1 = Math.random() < 0.7 ? (this.lastPeekDir === 1 ? -1 : 1) : this.lastPeekDir;
    this.lastPeekDir = dir;

    const rawCos = dir * (0.6 + Math.random() * 0.4);
    const rawSin = -0.35 + Math.random() * 0.55;
    const len = Math.hypot(rawCos, rawSin) || 1;
    const cosT = rawCos / len;
    const sinT = rawSin / len;
    const amp = this.PEEK_AMPLITUDE;

    this.attentionPhase = 'peek';
    this.attentionWeight = 1.0;
    this.current.facingX = dir;
    this.debug.attentionPhase = 'peek';
    this.debug.attentionWeight = amp;

    this.rawTargetDistWeight = amp;
    this.rawTargetShiftX = cosT * this.MAX_SHIFT_X * amp;
    this.rawTargetShiftY = sinT * this.MAX_SHIFT_Y * amp;
    this.rawTargetYaw = cosT * this.MAX_HEAD_YAW * amp;
    this.rawTargetEyeX = cosT * this.MAX_EYE_X * amp;
    this.rawTargetEyeY = sinT * this.MAX_EYE_Y * amp;

    this.applyWeightedTargets();

    this.peekEndTimer = window.setTimeout(() => {
      this.peekEndTimer = null;
      if (this.attentionPhase === 'peek') {
        this.enterIdlePhase();
      }
    }, this.PEEK_DURATION_MS);
  }

  public resetTarget() {
    this.clearAttentionTimers();
    this.attentionPhase = 'idle';
    this.attentionWeight = 0;
    this.facingX = 0;
    this.debug.attentionPhase = 'idle';
    this.debug.attentionWeight = 0;
    this.debug.facingX = 0;
    this.current.facingX = 0;
    this.clearRawTargets();
    this.applyWeightedTargets();
  }

  /**
   * 瞬间归零并停止 rAF（不插值，用于切模型防残留）
   */
  public resetImmediate() {
    this.clearAttentionTimers();
    this.attentionPhase = 'idle';
    this.attentionWeight = 0;
    this.facingX = 0;
    this.debug.attentionPhase = 'idle';
    this.debug.attentionWeight = 0;
    this.debug.facingX = 0;
    this.clearRawTargets();

    this.targetYaw = 0;
    this.targetShiftX = 0;
    this.targetShiftY = 0;
    this.targetEyeX = 0;
    this.targetEyeY = 0;
    this.targetDistWeight = 0;

    this.current.headYaw = 0;
    this.current.headShiftX = 0;
    this.current.headShiftY = 0;
    this.current.eyeOffsetX = 0;
    this.current.eyeOffsetY = 0;
    this.current.facingX = 0;
    this.current.distanceWeight = 0;

    this.stopLoop();
    this.scheduleNextPeek();
  }

  private clearRawTargets() {
    this.rawTargetYaw = 0;
    this.rawTargetShiftX = 0;
    this.rawTargetShiftY = 0;
    this.rawTargetEyeX = 0;
    this.rawTargetEyeY = 0;
    this.rawTargetDistWeight = 0;
  }

  private clearPeekTimers() {
    if (this.peekScheduleTimer !== null) {
      clearTimeout(this.peekScheduleTimer);
      this.peekScheduleTimer = null;
    }
    if (this.peekEndTimer !== null) {
      clearTimeout(this.peekEndTimer);
      this.peekEndTimer = null;
    }
  }

  private clearAttentionTimers() {
    if (this.decayTimer !== null) {
      clearTimeout(this.decayTimer);
      this.decayTimer = null;
    }
    if (this.idleTimer !== null) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    this.clearPeekTimers();
  }

  private applyWeightedTargets() {
    const totalWeight = this.gain * this.stateWeight * this.attentionWeight;
    this.targetYaw = this.rawTargetYaw * totalWeight || 0;
    this.targetShiftX = this.rawTargetShiftX * totalWeight || 0;
    this.targetShiftY = this.rawTargetShiftY * totalWeight || 0;
    this.targetEyeX = this.rawTargetEyeX * totalWeight || 0;
    this.targetEyeY = this.rawTargetEyeY * totalWeight || 0;
    this.targetDistWeight = Math.min(1, this.rawTargetDistWeight * totalWeight) || 0;

    if (!this.isConverged()) {
      this.ensureLoop();
    } else {
      this.snapToTargets();
      this.stopLoop();
    }
  }

  private isConverged(): boolean {
    const eps = this.CONVERGE_EPS;
    return (
      Math.abs(this.targetYaw - this.current.headYaw) < eps &&
      Math.abs(this.targetShiftX - this.current.headShiftX) < eps &&
      Math.abs(this.targetShiftY - this.current.headShiftY) < eps &&
      Math.abs(this.targetEyeX - this.current.eyeOffsetX) < eps &&
      Math.abs(this.targetEyeY - this.current.eyeOffsetY) < eps &&
      Math.abs(this.targetDistWeight - this.current.distanceWeight) < eps
    );
  }

  private snapToTargets() {
    this.current.headYaw = this.targetYaw;
    this.current.headShiftX = this.targetShiftX;
    this.current.headShiftY = this.targetShiftY;
    this.current.eyeOffsetX = this.targetEyeX;
    this.current.eyeOffsetY = this.targetEyeY;
    this.current.distanceWeight = this.targetDistWeight;
  }

  private ensureLoop() {
    if (this.animFrameId !== null) return;

    this.debug.isLoopRunning = true;
    this.lastTickTime = performance.now();
    this.fpsFrameCount = 0;
    this.fpsWindowStart = this.lastTickTime;

    const tick = (now: number) => {
      const rawDt = (now - this.lastTickTime) / 1000;
      this.lastTickTime = now;
      const dt = Math.min(this.MAX_DT_SEC, Math.max(0.001, rawDt));

      // 三层生理错时序：眼神最快 (0.035s) -> 位移 (0.055s) -> 转头 (0.11s)
      const alphaEye = 1 - Math.exp(-dt / this.TAU_EYE_SEC);
      const alphaShift = 1 - Math.exp(-dt / this.TAU_SHIFT_SEC);
      const alphaYaw = 1 - Math.exp(-dt / this.TAU_YAW_SEC);
      const alphaWeight = 1 - Math.exp(-dt / this.TAU_WEIGHT_SEC);

      this.current.eyeOffsetX += (this.targetEyeX - this.current.eyeOffsetX) * alphaEye;
      this.current.eyeOffsetY += (this.targetEyeY - this.current.eyeOffsetY) * alphaEye;
      this.current.headShiftX += (this.targetShiftX - this.current.headShiftX) * alphaShift;
      this.current.headShiftY += (this.targetShiftY - this.current.headShiftY) * alphaShift;
      this.current.headYaw += (this.targetYaw - this.current.headYaw) * alphaYaw;
      this.current.distanceWeight += (this.targetDistWeight - this.current.distanceWeight) * alphaWeight;

      this.fpsFrameCount++;
      const elapsed = now - this.fpsWindowStart;
      if (elapsed >= 500) {
        this.debug.fps = Math.round((this.fpsFrameCount * 1000) / elapsed);
        this.fpsFrameCount = 0;
        this.fpsWindowStart = now;
      }

      if (this.isConverged()) {
        this.snapToTargets();
        this.stopLoop();
        return;
      }

      this.animFrameId = requestAnimationFrame(tick);
    };

    this.animFrameId = requestAnimationFrame(tick);
  }

  private stopLoop() {
    if (this.animFrameId !== null) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }
    this.debug.isLoopRunning = false;
    this.debug.fps = 0;
  }

  public destroy() {
    this.stopLoop();
    this.clearAttentionTimers();
  }
}

export const globalHeadTracker = new HeadTracker();
