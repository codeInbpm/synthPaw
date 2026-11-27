// 赛博朋克合成音效引擎（基于原生 Web Audio API，零外部素材依赖，极速纯代码合成）

export class CyberSoundEngine {
  private ctx: AudioContext | null = null;
  public isMuted: boolean = false;
  public volume: number = 0.4; // 默认音量 40%，温和不刺耳

  // 延迟初始化 AudioContext，避免部分浏览器在无用户手势时警告
  private getContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    return this.ctx;
  }

  // 1. 赛博触控音（点击宠物触发，清脆的上扬电子音）
  public playClick() {
    if (this.isMuted) return;
    try {
      const ctx = this.getContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      // 快速升频扫音
      osc.frequency.setValueAtTime(580, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(1180, ctx.currentTime + 0.08);

      gain.gain.setValueAtTime(this.volume * 0.7, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.08);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start();
      osc.stop(ctx.currentTime + 0.09);
    } catch (e) {
      console.warn('Audio play failed', e);
    }
  }

  // 2. 开心愉悦琶音（抚摸/进入 happy 状态，上行三音阶）
  public playHappy() {
    if (this.isMuted) return;
    try {
      const ctx = this.getContext();
      const notes = [523.25, 659.25, 783.99, 1046.50]; // C5, E5, G5, C6 (高八度明快音阶)
      
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const startTime = ctx.currentTime + idx * 0.06;

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, startTime);

        gain.gain.setValueAtTime(this.volume * 0.6, startTime);
        gain.gain.exponentialRampToValueAtTime(0.01, startTime + 0.14);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(startTime);
        osc.stop(startTime + 0.15);
      });
    } catch (e) {
      console.warn('Audio play failed', e);
    }
  }

  // 3. 呼噜噜机能共振音（摸头时触发的机械小猫呼噜电音）
  public playPurr() {
    if (this.isMuted) return;
    try {
      const ctx = this.getContext();
      const osc = ctx.createOscillator();
      const mod = ctx.createOscillator();
      const modGain = ctx.createGain();
      const mainGain = ctx.createGain();

      // 低频正弦波主振荡器 (85Hz)
      osc.type = 'sine';
      osc.frequency.setValueAtTime(85, ctx.currentTime);

      // 低频调制器模拟小猫呼噜节奏 (18Hz)
      mod.type = 'triangle';
      mod.frequency.setValueAtTime(18, ctx.currentTime);
      modGain.gain.setValueAtTime(25, ctx.currentTime);

      mod.connect(modGain);
      modGain.connect(osc.frequency);

      mainGain.gain.setValueAtTime(this.volume * 0.5, ctx.currentTime);
      mainGain.gain.linearRampToValueAtTime(0.01, ctx.currentTime + 0.35);

      osc.connect(mainGain);
      mainGain.connect(ctx.destination);

      mod.start();
      osc.start();
      mod.stop(ctx.currentTime + 0.36);
      osc.stop(ctx.currentTime + 0.36);
    } catch (e) {
      console.warn('Audio play failed', e);
    }
  }

  // 4. 落地/回弹音（拖动松手着陆时播放）
  public playDrop() {
    if (this.isMuted) return;
    try {
      const ctx = this.getContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(320, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(80, ctx.currentTime + 0.12);

      gain.gain.setValueAtTime(this.volume * 0.8, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.12);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start();
      osc.stop(ctx.currentTime + 0.13);
    } catch (e) {
      console.warn('Audio play failed', e);
    }
  }

  // 5. 状态切换轻触音（按键/点击测试菜单）
  public playBip() {
    if (this.isMuted) return;
    try {
      const ctx = this.getContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(980, ctx.currentTime);

      gain.gain.setValueAtTime(this.volume * 0.4, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.05);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start();
      osc.stop(ctx.currentTime + 0.06);
    } catch (e) {
      console.warn('Audio play failed', e);
    }
  }

  // 6. 投喂咀嚼/充能音（快速微型调频双爆破音）
  public playEat() {
    if (this.isMuted) return;
    try {
      const ctx = this.getContext();
      [0, 0.08, 0.16].forEach((delay, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = ctx.currentTime + delay;

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(600 + i * 150, start);
        osc.frequency.exponentialRampToValueAtTime(300, start + 0.05);

        gain.gain.setValueAtTime(this.volume * 0.6, start);
        gain.gain.exponentialRampToValueAtTime(0.01, start + 0.05);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(start);
        osc.stop(start + 0.06);
      });
    } catch (e) {
      console.warn('Audio play failed', e);
    }
  }

  // 7. 算力过载/高热预警音（电子警示双音阶脉冲）
  public playOverloadAlert() {
    if (this.isMuted) return;
    try {
      const ctx = this.getContext();
      const frequencies = [880, 660, 880]; // A5 -> E5 -> A5 快速警示脉冲
      frequencies.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = ctx.currentTime + idx * 0.08;

        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, start);

        gain.gain.setValueAtTime(this.volume * 0.45, start);
        gain.gain.exponentialRampToValueAtTime(0.01, start + 0.07);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(start);
        osc.stop(start + 0.075);
      });
    } catch (e) {
      console.warn('Audio play failed', e);
    }
  }

  // 8. 散热降温完成音（柔和平滑下行水滴滑音，舒适清凉感）
  public playCoolDown() {
    if (this.isMuted) return;
    try {
      const ctx = this.getContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(1046.5, ctx.currentTime); // C6
      osc.frequency.exponentialRampToValueAtTime(440, ctx.currentTime + 0.25); // 滑至 A4

      gain.gain.setValueAtTime(this.volume * 0.5, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.25);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start();
      osc.stop(ctx.currentTime + 0.26);
    } catch (e) {
      console.warn('Audio play failed', e);
    }
  }

  // 9. 扇风/降温吹风音（模拟柔和白噪音轻风）
  public playBreezeFan() {
    if (this.isMuted) return;
    try {
      const ctx = this.getContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(260, ctx.currentTime);
      osc.frequency.linearRampToValueAtTime(180, ctx.currentTime + 0.3);

      gain.gain.setValueAtTime(this.volume * 0.4, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.3);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start();
      osc.stop(ctx.currentTime + 0.32);
    } catch (e) {
      console.warn('Audio play failed', e);
    }
  }

  // 10. 高能清洁喷雾音（细密轻快的带电纳米喷雾声）
  public playSpray() {
    if (this.isMuted) return;
    try {
      const ctx = this.getContext();
      // 使用快速脉冲频率模拟气阀喷射
      [0, 0.05, 0.1].forEach((delay) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = ctx.currentTime + delay;

        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(1400, start);
        osc.frequency.exponentialRampToValueAtTime(3200, start + 0.08);

        gain.gain.setValueAtTime(this.volume * 0.35, start);
        gain.gain.exponentialRampToValueAtTime(0.01, start + 0.08);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(start);
        osc.stop(start + 0.09);
      });
    } catch (e) {
      console.warn('Audio play failed', e);
    }
  }

  // 11. 纳米修复与治疗音（科技治愈谐波上升音）
  public playHeal() {
    if (this.isMuted) return;
    try {
      const ctx = this.getContext();
      const notes = [440, 554.37, 659.25, 880]; // A4 -> C#5 -> E5 -> A5 和谐明亮治愈大三和弦
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = ctx.currentTime + idx * 0.07;

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);

        gain.gain.setValueAtTime(this.volume * 0.5, start);
        gain.gain.exponentialRampToValueAtTime(0.01, start + 0.22);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(start);
        osc.stop(start + 0.23);
      });
    } catch (e) {
      console.warn('Audio play failed', e);
    }
  }

  // 12. 特殊道具/心情稳定强化音（耀眼澎湃的充能共鸣琶音）
  public playPowerUp() {
    if (this.isMuted) return;
    try {
      const ctx = this.getContext();
      const freqs = [392.00, 523.25, 659.25, 783.99, 1046.50, 1318.51]; // G4 C5 E5 G5 C6 E6
      freqs.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = ctx.currentTime + idx * 0.045;

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);

        gain.gain.setValueAtTime(this.volume * 0.6, start);
        gain.gain.exponentialRampToValueAtTime(0.01, start + 0.25);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(start);
        osc.stop(start + 0.26);
      });
    } catch (e) {
      console.warn('Audio play failed', e);
    }
  }

  // 13. 统一根据音效类型播放
  public playUseItem(soundType?: 'eat' | 'spray' | 'heal' | 'power') {
    switch (soundType) {
      case 'spray':
        this.playSpray();
        break;
      case 'heal':
        this.playHeal();
        break;
      case 'power':
        this.playPowerUp();
        break;
      case 'eat':
      default:
        this.playEat();
        break;
    }
  }

  // 切换静音
  public toggleMute(): boolean {
    this.isMuted = !this.isMuted;
    return this.isMuted;
  }
}

// 导出全局音效引擎单例
export const cyberSound = new CyberSoundEngine();
