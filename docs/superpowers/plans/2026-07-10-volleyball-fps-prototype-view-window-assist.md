# View-Window Assist Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace court-side camera locking with a slow assist that activates only while the ball remains inside the agreed asymmetric view-angle window and the held platform has fully formed.

**Architecture:** `ReceiveModeController` becomes a stateless, pure angular classifier using camera position and quaternion. `SceneApp` evaluates it once per frame, routes mouse input to the platform only inside that window, and applies a low-rate quaternion interpolation there.

**Tech Stack:** TypeScript 5, Three.js 0.168, Vitest 2, Vite 5

---

### Task 1: Classify the Exact View Window

**Files:**
- Modify: `src/game/ReceiveModeController.ts`
- Modify: `src/game/ReceiveModeController.test.ts`

- [ ] **Step 1: Write failing angular-boundary tests**

Replace the court-position test with fixtures that call `mode.update(ballPosition, cameraPosition, cameraQuaternion)`. Assert a point directly ahead returns `receive`; `25.1` degrees left/right returns `freeLook`; `30.1` degrees above returns `freeLook`; `-5.1` degrees below returns `freeLook`; and a point behind the camera returns `freeLook`.

```ts
const cameraPosition = new Vector3();
const cameraQuaternion = new Quaternion();

expect(mode.update(new Vector3(0, 0, -4), cameraPosition, cameraQuaternion)).toBe('receive');
expect(mode.update(pointAt(25.1, 0), cameraPosition, cameraQuaternion)).toBe('freeLook');
expect(mode.update(pointAt(0, 30.1), cameraPosition, cameraQuaternion)).toBe('freeLook');
expect(mode.update(pointAt(0, -5.1), cameraPosition, cameraQuaternion)).toBe('freeLook');
expect(mode.update(new Vector3(0, 0, 4), cameraPosition, cameraQuaternion)).toBe('freeLook');
```

- [ ] **Step 2: Run the focused test and verify failure**

Run: `npm test -- src/game/ReceiveModeController.test.ts`

Expected: FAIL because the controller accepts only ball position and still uses court `z` thresholds.

- [ ] **Step 3: Implement the stateless local-space classifier**

Transform `(ballPosition - cameraPosition).normalize()` into camera-local space with the inverted camera quaternion. A valid ball has local `z < 0`, horizontal angle `abs(atan2(local.x, -local.z)) < 25°`, and vertical angle `atan2(local.y, hypot(local.x, local.z))` in `[-5°, 30°]`. Return `receive` only when all conditions are true; do not retain mode state.

- [ ] **Step 4: Run the focused test and verify pass**

Run: `npm test -- src/game/ReceiveModeController.test.ts`

Expected: PASS.

### Task 2: Route Scene Input Through the Strict Window

**Files:**
- Modify: `src/app/SceneApp.ts`
- Test: `src/game/ReceiveModeController.test.ts`

- [ ] **Step 1: Add the platform-ready assist gate**

Create `src/game/receiveAssistGate.ts` and test every required condition:

```ts
expect(isReceiveAssistActive('receive', true, true)).toBe(true);
expect(isReceiveAssistActive('freeLook', true, true)).toBe(false);
expect(isReceiveAssistActive('receive', false, true)).toBe(false);
expect(isReceiveAssistActive('receive', true, false)).toBe(false);
```

The helper returns true only when mode is `receive`, the left mouse platform input remains held, and `arms.isReady` is true.

- [ ] **Step 2: Update the scene call boundary**

Call `receiveMode.update(this.ball.position, this.camera.position, this.camera.quaternion)` once at the start of `SceneApp.update`. Pass the resulting mode into `resolveCollision` so collision assist uses the same frame decision without re-evaluating a changed ball/camera transform.

- [ ] **Step 3: Reduce the assistance rate**

Set `CAMERA_TRACK_SPEED` to `0.45`. Retain the existing exponential alpha expression so the correction remains frame-rate independent:

```ts
1 - Math.exp(-CAMERA_TRACK_SPEED * deltaSeconds)
```

- [ ] **Step 4: Preserve existing routing semantics**

Inside the true assist gate, retain platform mouse/wheel updates and `trackBall`; when the gate is false, retain `input.applyLook`. Use the same gate for lateral movement assistance and receive return targeting. This guarantees the first frame outside any angle boundary, during arm convergence, or after mouse-up uses free-look and never changes platform state.

- [ ] **Step 5: Run focused tests and type checking**

Run: `npm test -- src/game/ReceiveModeController.test.ts src/input/InputController.test.ts src/player/ArmContactSurface.test.ts`

Run: `npx tsc --noEmit`

Expected: all tests pass and TypeScript exits zero.

### Task 3: Verify the Revised Interaction

**Files:**
- No production changes expected

- [ ] **Step 1: Run complete automated verification**

Run: `npm test && npm run build`

Expected: all Vitest tests pass and the build exits zero. The existing Three.js chunk-size warning remains acceptable.

- [ ] **Step 2: Manual interaction checks**

Run: `npm run dev -- --host 127.0.0.1`

Verify that a ball ahead and within the `25° / +30° / -5°` window receives only a slow correction, while moving it beyond any one boundary immediately restores mouse-look and does not move the platform.
