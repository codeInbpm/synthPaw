# SynthPaw

基于 Electron + Vue 3 + TypeScript 的桌面宠物应用。

## 开发与构建

```bash
pnpm install
pnpm run dev        # 启动 Vite 开发服务器
pnpm run build      # vue-tsc 类型检查 + 渲染进程与 Electron 主进程构建
pnpm start          # 启动 Electron 应用
```

### 视线调试与回归入口

- **视线调试浮层**：启动时传 `GAZE_DEBUG=1`，或在运行中按 `Ctrl + Shift + G` 热切换。
- **全模型回归自检**：启动时传 `MODEL_AUDIT=1`，或在运行中按 `Ctrl + Shift + M` 热切换。审计期间不写入本地存储，退出时自动恢复原模型，并在每次切模型后自动注入固定 `dx=-120, dy=0` 激励用于对齐 `|yaw|` 峰值。

---

## 新模型接入清单

新增模型**无需修改任何业务代码**，按以下清单准备素材与配置即可自动接入，并与其他模型保持一致的视线响应：

1. **目录与素材规范**：将资源放入 `public/models/<id>/`：
   - `spritesheet.webp`（必需）：精灵表，行/帧布局遵循 `CODEX_ANIMATION_MAP`。
   - `poster.webp` / `preview.webp`（推荐）：控制中心卡片预览图。
   - **构图要求**：角色在单个 cell 内水平居中、脚底对齐底边，避免留白偏移导致重心漂移。
2. **注册清单**：在 `public/models/index.json` 追加一条记录，**必须**写明真实 `cellWidth` 与 `cellHeight`（默认回退 `192 × 208`）：
   ```json
   {
     "id": "my-pet",
     "name": "My Pet",
     "description": "模型简介",
     "kind": "person",
     "spritesheet": "/models/my-pet/spritesheet.webp",
     "poster": "/models/my-pet/poster.webp",
     "preview": "/models/my-pet/preview.webp",
     "cellSize": "192x208",
     "cellWidth": 192,
     "cellHeight": 208,
     "spriteVersion": 1
   }
   ```
3. **可选头层（`headLayer` / `bodyLayer`）三步可用性检查表**：
   - 未提供头层时，模型自动走 S1 整层降级（统一轴心 `50% 45%`、位移 `τ=0.05s` + 等距 `rotate` `τ=0.12s`），无任何视觉缺失。
   - 仅当素材**同时满足以下三条**时，才适合拆出独立头层并配置 `headLayer` / `bodyLayer` / `headPivot`：
     1. **颈线清晰**：颈线落在明确的衣领或颈口处，帧间位置不漂移。
     2. **长发不过肩**：没有垂到胸口/躯干的长发、发饰或披风跨过颈线（否则转头会出现断发或颈口露底）。
     3. **头身有色差**：头与躯干边界可稳定分离，不因同色导致切口在帧间跳动。
   - 轴心 `headPivot` 可省略：省略时主进程自动读同目录的 `head-pivot.txt`（`scripts/build_head_layer.py` 的产物），所以重新生成头层不必手工同步 `index.json`。
4. **接入验收**：运行 `MODEL_AUDIT=1 pnpm start`（或按 `Ctrl + Shift + M`），确认新模型出现在列表、`cell` 尺寸正确、切入瞬间无残留位移、`|yaw|` 峰值与其他模型一致，且配件（光环/墨镜等）同步跟随。

### 有头层 / 无头层是两种动作，不是同一动作的强弱

这是**有意保留的差异**，换模型时不要当成 bug：

| | 有头层模型 | 无头层模型 |
|---|---|---|
| 动作 | 头部绕颈部**真转头** | 整身**侧倾** |
| 头部旋转量 | `yaw × 1.6`（上限约 **6.4°**） | `yaw × 1.0`（上限 **4°**） |
| 身体旋转量 | `yaw × 0.25` | 同上 |
| 生效状态 | idle / bored / speak / walk / typing | 全部状态 |

两者共用同一份 `yaw`、同一套时间常数与抑制表，**同帧启动**（头没有额外延迟）。
之所以不把系数降到 1.0 对齐数值：转头是绕颈旋转，观感上本来就应该比整身倾斜更明显；
砍成 4° 会把唯一一个"真的在看人"的模型退化成"歪了一下"。

