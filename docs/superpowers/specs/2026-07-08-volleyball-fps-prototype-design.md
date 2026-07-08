# 3D 第一视角排球接球原型设计

## 目标

构建独立 Web 3D 原型 `volleyball-fps-prototype`，不接入当前 Vue 工作台项目。第一版只验证第一视角下，玩家按键进入双臂并拢接球姿态后，球撞到双臂接触平面并产生可调反弹。

## 技术方向

使用 Vite + TypeScript + Three.js。第一版自写轻量球物理，不引入完整刚体物理引擎。球由位置、上一帧位置、速度、半径、重力、阻尼组成；双臂由简化前臂模型和一个隐藏/半透明矩形接触平面组成。

## 范围

包含：

- 第一视角 Three.js 场景、相机、灯光、简单排球场地。
- 可见的简化双臂模型。
- 按住 F 后，双臂进入并拢接球姿态，并启用矩形接触平面。
- Space 或鼠标左键发球/重置来球。
- 球从前方飞来，命中接触平面后反弹。
- 调试面板调整反弹强度、辅助修正、向上补偿、平面俯仰角、有效面积、球速。
- 显示命中状态、球速、入射角、反弹速度、接触点等调试信息。

不包含：

- 完整人物模型或真实骨骼动画。
- IK、动作捕捉、摄像头姿态识别。
- 完整排球规则、计分、队友/对手 AI。
- 移动端触控适配。

## 架构

模块：

- `SceneApp`：Three.js 初始化、相机、灯光、场地、渲染循环、resize。
- `InputController`：键鼠输入、pointer lock、WASD、鼠标视角、F 接球、Space 发球。
- `ArmContactSurface`：第一版接触面 provider，负责简化双臂和半透明接触平面，可返回世界坐标接触面。
- `BallPhysics`：球状态、发球、积分、重置、碰撞 cooldown。
- `CollisionResolver`：纯数学碰撞检测和反弹计算。
- `DebugPanel`：参数滑块和 HUD。

关键抽象：`BallPhysics` 和 `CollisionResolver` 只依赖 `ContactSurface`，不理解“双臂”内部结构。后续可用 `SkeletonContactSurface` 替换 `ArmContactSurface`，由肩、肘、腕关键点生成接触平面。

## 接触和反弹

接触面字段：`active`、`origin`、`normal`、`right`、`up`、`width`、`height`。每帧用球上一帧位置和当前位置构造线段，检测线段是否穿越平面；穿越后计算交点，再投影到 `right/up` 判断是否在矩形内。

反弹速度：

```text
reflectVelocity = reflect(inVelocity, surface.normal)
outVelocity = reflectVelocity * bounceStrength
outVelocity += liftBias
outVelocity = lerp(outVelocity, assistedTargetVelocity, assistCorrection)
```

命中后沿法线推出球，并设置短暂 cooldown，减少重复碰撞抖动。

## 验证

自动测试覆盖：

- 线段穿过平面且交点在矩形内时命中。
- 线段未穿过或交点超出矩形时不命中。
- inactive surface 不命中。
- 命中后反弹速度朝平面法线外侧。
- `assistCorrection` 越大，反弹方向越靠近目标方向。
- `BallPhysics` 保存上一帧位置、发球朝玩家方向、cooldown 递减。

手动验证：

- 浏览器能进入第一视角。
- 能发球、接球、重置。
- 按住 F 后双臂平面启用。
- 球命中平面后稳定反弹。
- 调整参数后球路明显变化。
