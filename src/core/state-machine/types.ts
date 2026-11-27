// 宠物所有核心动作状态枚举
export type PetState = 
  | 'idle'       // 默认待机（微动呼吸、眨眼、偶尔抖动兽耳）
  | 'happy'      // 抚摸/被夸奖时的开心状态（摇尾巴、心动微表情）
  | 'walk'       // 桌面踱步（左右小步轻盈移动）
  | 'bored'      // 长时间未理会时的无聊发呆
  | 'sleep'      // 低精力时的休眠/打瞌睡状态（带 Zzz 呼吸光效）
  | 'speak'      // AI 对话时嘴部微动与语音输出状态
  | 'drag'       // 被鼠标悬空提起的挣扎/悬浮动作
  | 'sick'       // 故障异常/生病状态（虚弱颤抖、警报光效）
  | 'typing'     // 敲键盘/极客打字状态
  | 'mouseMove'  // 鼠标移动循迹/伸爪状态
  | 'mouseClick';// 鼠标点击/爪子按下状态

// 状态机配置与元数据接口
export interface StateMeta {
  name: PetState;
  label: string;          // 中文标签（如“发呆待机”）
  duration?: number;      // 状态持续时间（毫秒，空则表示持续循环）
  nextState?: PetState;   // 动画播放结束后自动流转的下一状态
  frameRate: number;      // 动画播放帧率（FPS，如 8fps, 12fps）
  totalFrames: number;    // 该动作总帧数
}

// 动画图元配置（支持 Sprite Sheet 切片和独立帧序列）
export interface SpriteSheetConfig {
  frameWidth: number;
  frameHeight: number;
  framesPerRow: number;
  states: Record<PetState, {
    row: number;          // 在 Sprite Sheet 中对应的行号（从 0 开始）
    frameCount: number;   // 该行的总帧数
    frameRate: number;    // 帧率
    loop: boolean;        // 是否无限循环
  }>;
}
