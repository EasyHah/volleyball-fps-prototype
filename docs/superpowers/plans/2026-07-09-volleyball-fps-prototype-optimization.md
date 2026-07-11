# Volleyball FPS Prototype — 完整优化方案

> **最后更新**：2026-07-09 17:50
> **完成**：P0.2（发球跟随） | **待办**：P0.1（明天目视校准）+ P1–P3 各条目
>
> **状态反馈** — 本文档基于当前代码实测数据（27 测试通过、`tsc` 通过、`npm run build` 通过、数值探针验证通过），对每个可优化点给出**现状**、**问题**、**方案**、**难度/收益**。

---

## 1. 手臂姿态可视化校准

> 当前所有姿态常量（`REST_RAISE_X`、`REST_SPLAY_Z`、`TOGETHER_ELBOW_X` 等）均靠数值探针推导，从未在屏幕上渲染验证。
>
> **状态：⚠️ 需实机校准** — 数值探针已确认 rest 态前臂 ±0.472（展开 0.945m）、together 态 ±0.057（并拢）。真实效果明天 `npm run dev` 目视确认。

### 1.1 启动并目视校准（明天操作步骤）

**问题**：沙箱无法渲染，所有姿态常量纯靠数学推导，存在以下风险：
- 肩锚点 `SHOULDER_OFFSET` 可能和玩家视角不匹配（臂根太高/太低/太靠后）
- rest 展开角 45° 可能有视觉上的"过度外扩"或"不够舒展"
- together 会合时前臂是否对齐托面矩形、两腕是否合理靠近

**方案**：
1. `npm run dev` 启动，锁定指针后**按住左键看并拢动作**、**松开看 rest 姿态**
2. 逐项对照调整 `ArmContactSurface.ts` 第 30–59 行常量，每次改后刷新即可

**关键调整常量**（按影响从大到小）：

| 常量 | 影响 |
|---|---|
| `SHOULDER_OFFSET_X` (0.14) | 肩宽，过大则并拢时前臂难会合，过小则 rest 不自然 |
| `SHOULDER_Y` (-0.20) / `SHOULDER_Z` (-0.05) | 肩上下/前后，影响前臂 vs 托面位置 |
| `TOGETHER_RAISE_X` (0.70) | 并拢时上臂抬升角，直接决定前臂能否落到托面高度 |
| `TOGETHER_INWARD_Z` (0.20) | 并拢时内收幅度，>0.20 手腕重叠，<0.15 手腕有缝 |
| `REST_SPLAY_Z` (π/4) | rest 时侧展角，π/4=45° |
| `REST_ELBOW_X` (π/4) | rest 时肘弯曲度，π/2=直角，太大手臂显得"折过头" |
| `TOGETHER_ELBOW_X` (1.15) | 并拢时肘弯，控制前臂水平度 |
| `HAND_SIZE` (0.085) | 手方块大小 |

**操作**：启动 dev → 打开调试面板 → 调 `Plane pitch`/`width`/`height` → 手臂跟随 → 目视确认是否对齐。

**难度**：无代码，纯调参。**收益**：姿态真实感决定性。

---

### 1.2 手臂材质微调

**问题**：袖色 `0x4a6fa5`（蓝灰）、肤色 `0xd7b18a` 是盲选，可能和场景光源/背景不协调。

**方案**：`MeshStandardMaterial` 参数调整：
- `roughness`（肤 0.72 / 袖 0.85）、`metalness`（0.02）
- 可加极小的 `emissive` 或改用 `MeshPhongMaterial` 获得更柔和的皮肤质感
- 下方可加一道半球光 `HemisphereLight` 模拟天空/地面散射到手臂

**难度**：低。**收益**：中。

---

## 2. 动画系统优化

### 2.1 缓动曲线改为 ease-out

**现状**：线性缓动 `blend += (target - blend) * BLEND_SPEED * dt`。手臂以恒定速度到达并拢位置，缺乏"手部最终轻柔贴紧"的质感。

**方案**：把 `BLEND_SPEED` 改为与 `blend` 相关的可变速度，接近目标时减速：
```ts
const diff = target - this.blend;
const step = BLEND_SPEED * (1 + 3 * Math.abs(diff)) * deltaSeconds;
// 在 diff 大时（刚触发）快速启动，diff 小时（接近目标）减速
this.blend = clamp01(this.blend + (diff > 0 ? step : -step));
```
或直接使用指数平滑：
```ts
this.blend = clamp01(this.blend + (1 - Math.exp(-BLEND_SPEED * deltaSeconds)) * (target - this.blend));
```
（指数平滑天然是 ease-out，已覆盖此需求。）

**难度**：低（改一行）。**收益**：中（手感明显更柔和）。

---

### 2.2 托面也跟着渐显/渐隐

**现状**：`surface.active` 由 hysteresis 决定——blend 越过 0.6 瞬间激活、低于 0.4 瞬间关闭。托面矩形从视野消失/出现是瞬间的，视觉上有点"突然冒出来"。

**方案**：用 `blend` 驱动 `surfaceMesh.opacity` 在 `INACTIVE_OPACITY` → `ACTIVE_OPACITY` 之间平滑过渡（而非二值切换），让托面随着手臂会合渐渐变亮，随着分离渐渐变暗。碰撞逻辑仍用 hysteresis（保护碰撞稳定性），只是视觉渐显。

**难度**：低（改 `updateVisuals` 一行）。**收益**：中。

---

## 3. 碰撞/物理细化

### 3.1 修复穿透推出量（目前有 cap bug）

**现状**（`CollisionResolver.ts` 第 102–105 行）：
```ts
const penetrationDepth = Math.min(radius, Math.max(MIN, radius - endDistance));
```
`endDistance` 是当前帧球心的有符号距离。当 `endDistance < 0`（球心穿透平面）时，`radius - endDistance > radius`，被 cap 到 `radius`。这导致深度穿透时推出不够，球仍停留在平面内。

**方案**：去掉 cap，用 `Math.max(MIN_PENETRATION_CORRECTION, radius - endDistance)` 按需推出。配合 0.08s cooldown 不会引起二次碰撞。若担心极深穿透推出量过大（球被甩飞），cap 到 `radius * 2` 即可。

**难度**：低。**收益**：中。

---

### 3.2 发球目标跟随玩家位置 ~~（当前硬编码）~~ ✅ 已完成

**完成**：`BallPhysics.serve(speed, target?)` 接受可选的 `Vector3` 目标；`SceneApp.update` 在发球时将 `arms.getSurface().origin`（托盘世界坐标）传入。`arms.update` 提前到发球检测之前执行以确保世界坐标已更新。不传 target 时回退到默认值（向后兼容测试）。新增 `BallPhysics.test.ts` 动态目标测试。玩家 WASD 移动后发球自动落向新托盘位置。

---

### 3.3 反弹后不会再接触（无多次对抗）

**现状**：反弹后球飞出、坠落、最终发球重置。不存在"接球→反弹→再跑位接球"的持续对拉。

**方案**：这是游戏设计选择，当前原型阶段可以不做。若要，需要：
- 地面碰撞（球落地不重置，弹起可再次接）
- 发球重置条件放宽（只有在球落地后短暂时间内才可重发）

**难度**：高（涉及游戏流程）。**收益**：高（但属 V2 特性）。

---

## 4. 视觉 / 渲染增强

### 4.1 增加半球环境光让手臂更有立体感

**现状**：只有 `AmbientLight(0xffffff, 0.58)` + `DirectionalLight(0xffffff, 1.8)` 从 `(4, 7, 3)` 方向照射。手臂从下方看可能偏暗。

**方案**：加 `HemisphereLight(0x87ceeb, 0x4a7c3f, 0.4)` —— 天空散射（蓝）+ 地面反射（绿），让手臂/球/地面间的色调更融合，尤其是第一视角下的手臂下方得到自然补光。

**难度**：低（两行代码）。**收益**：中。

---

### 4.2 球落地/击球时的临时视觉反馈

**现状**：命中时只有托面 flash（透明度瞬时提高），球无任何特效。

**方案**：
- 命中瞬间把球 `emissive` 短暂提亮（0 → 0.4，再渐消），让球"发光"一次
- 球落地/重置时给一个小缩放动画（或简单地闪一下 mesh color）

**难度**：低。**收益**：低（nice-to-have）。

---

### 4.3 网 / 球场标线

**现状**：只有绿色地板 + 网格辅助线，没有排球网，没有球场边线/中线。

**方案**：加一条简单网（一根横杆 + 竖线/面片）+ 白线标出球场分区。作为纯视觉，不参与碰撞。可以用 `Line` 或细 `BoxGeometry` 实现。

**难度**：中。**收益**：高（场景更有排球感）。

---

## 5. 输入 / UX 打磨

### 5.1 鼠标灵敏度可调

**现状**：`LOOK_SENSITIVITY = 0.002` 硬编码。

**方案**：加到调试面板滑块（0.0005–0.005, 0.0001 步长），存入 `DEFAULT_PARAMS` 或不存（纯输入参数，不影响物理）。

**难度**：低。**收益**：中。

---

### 5.2 指针锁定失败时的友好提示

**现状**：按 ESC 退出指针锁定后，提示文本显示"点击锁定"，但无视觉强调。

**方案**：指针解锁时短暂高亮提示（CSS 动画 `pulse`），或显示半透明遮罩提示用户点击。

**难度**：低。**收益**：低。

---

### 5.3 发球键的误触保护

**现状**：按空格即发球/重置——如果正在跑位接球的过程中误按，球无故重置。

**方案**：Space 只在球已经落地/飞出后才允许重置（`servePressed` 被忽略除非球处于 dead 状态）。增加 `ball.isActive` 状态字段，serve 后设为 true，落地/飞出后 false，只有 !isActive 时 Space 才生效。

**难度**：低。**收益**：中。

---

## 6. 测试与鲁棒性

### 6.1 补充 hysteresis 专项测试

**现状**：`ArmContactSurface.test.ts` 有 blend 阈值测试，但未覆盖 hysteresis 的"已激活→降到 OFF 以下才关"和"未激活→越过 ON 才开"的闭环行为。

**方案**：新增测试：
- `_wasReady=true` → `update(true, ..., blend=0.45)` → `isReady` 仍为 `true`（未降到 0.4 以下）
- `_wasReady=true` → `update(true, ..., blend=0.35)` → `isReady` 变为 `false`
- `_wasReady=false` → `update(true, ..., blend=0.55)` → `isReady` 仍为 `false`（未超过 0.6）

**难度**：低。**收益**：中（防止回归）。

---

### 6.2 补充 'XZY' Euler 顺序回归测试

**现状**：之前 XYZ 顺序的 bug（肩部 Y 旋转只沿臂轴滚动、不产生侧展）没有测试守卫。

**方案**：新增测试：断言 rest 姿态（`update(false, ..., dt=1)`）下左右前臂世界 x 坐标绝对值 > 0.3（外展足够大），防止未来改回 XYZ 顺序。

**难度**：低。**收益**：中。

---

### 6.3 增加一条完整的"发球→下落→命中→反弹"集成测试

**现状**：`BallPhysics`、`CollisionResolver`、`ArmContactSurface` 各有独立测试，但没有端到端验证发球轨迹穿过托面并产生有效反弹的测试。

**方案**：用 `ArmContactSurface` + `BallPhysics` + `resolveBallSurfaceCollision` 串联一条全链路测试：
1. mute `Math.random` → `serve` → 迭代若干帧 → 断言 `hit=true`
2. 断言反弹速度 `outgoingVelocity.y > 0`（球向上升起）
3. 断言反弹速度 `outgoingVelocity.z < 0`（球飞回发球方）

**难度**：中。**收益**：高（核保护整个物理链路）。

---

## 7. 构建 / 包体积

### 7.1 Three.js tree-shaking 不足导致 chunk > 500KB

**现状**：构建警告 `Some chunks are larger than 500 kB`。Three.js 整个库被捆进一个 chunk。

**方案**：
- `vite.config.ts` 配置 `manualChunks` 把 `three` 拆分到独立 vendor chunk（浏览器可缓存）
- 后续不用 `import { ... } from 'three'` 整体导入，改用路径导入：`import { Vector3 } from 'three/src/math/Vector3'`（tree-shaking 更激进）

**难度**：低（改 vite 配置）。**收益**：低（首屏加载优化，原型阶段可选）。

---

## 优先级排序

| 优先级 | 条目 | 理由 | 状态 |
|---|---|---|---|
| 🔴 P0 | 1.1 视觉校准姿态常量 | 整个手臂建模核心——不目视确认等于白做 | ⚠️ 明天目视 |
| 🔴 P0 | 3.2 发球目标跟随玩家 | 基本可玩性缺失——走到旁边接不到球 | ✅ 已完成 |
| 🟡 P1 | 2.1 缓动改 ease-out | 手感质的提升 |
| 🟡 P1 | 2.2 托面渐显 | 视觉连贯性 |
| 🟡 P1 | 5.3 发球误触保护 | 防止操作挫败感 |
| 🟡 P1 | 6.3 端到端集成测试 | 防回归 |
| 🟡 P1 | 6.1 hysteresis 专项测试 | 防回归 |
| 🟡 P1 | 3.1 穿透推出量 cap 修正 | 物理正确性 |
| 🟢 P2 | 4.1 半球光 | 手臂质感 |
| 🟢 P2 | 4.3 网/球场标线 | 场景氛围 |
| 🟢 P2 | 5.1 鼠标灵敏度 | UX |
| 🟢 P2 | 6.2 XZY 回归测试 | 防回归 |
| 🔵 P3 | 4.2 命中特效 | 润色 |
| 🔵 P3 | 5.2 锁定失败提示 | 润色 |
| 🔵 P3 | 7.1 Tree-shaking | 原型阶段非必须 |
| ⚪ V2 | 3.3 多轮对拉 | 新游戏特性 |
| ⚪ V2 | 地面碰撞/球落地弹起 | 新游戏特性 |