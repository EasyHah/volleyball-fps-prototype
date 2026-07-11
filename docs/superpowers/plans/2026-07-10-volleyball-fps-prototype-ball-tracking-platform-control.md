# Ball Tracking and Platform Control Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Switch between free-look and ball-tracking receive mode, route receive-mode input to a controllable forearm platform, and replace the raised idle arms with a natural rest pose.

**Architecture:** Keep half-court mode and camera target math in a pure `ReceiveModeController`; keep DOM input capture in `InputController`; keep platform basis and arm presentation in `ArmContactSurface`. `SceneApp` selects the mode each frame and routes the existing input snapshot to camera or platform without allocating new scene objects.

**Tech Stack:** TypeScript 5, Three.js 0.168, Vitest 2, Vite 5

---

### Task 1: Add a Hysteretic Receive-Mode Controller

**Files:**
- Create: `src/game/ReceiveModeController.ts`
- Create: `src/game/ReceiveModeController.test.ts`

- [ ] **Step 1: Write the failing mode-boundary tests**

```ts
import { Vector3 } from 'three';
import { describe, expect, test } from 'vitest';
import { ReceiveModeController } from './ReceiveModeController';

test('enters receive mode on the player side and waits for the far hysteresis boundary to exit', () => {
  const mode = new ReceiveModeController();

  expect(mode.update(new Vector3(0, 2, -4))).toBe('freeLook');
  expect(mode.update(new Vector3(0, 2, -3.69))).toBe('receive');
  expect(mode.update(new Vector3(0, 2, -4.1))).toBe('receive');
  expect(mode.update(new Vector3(0, 2, -4.31))).toBe('freeLook');
});
```

- [ ] **Step 2: Run the focused test and confirm the missing-module failure**

Run: `npm test -- src/game/ReceiveModeController.test.ts`

Expected: FAIL because `ReceiveModeController` does not exist.

- [ ] **Step 3: Implement the minimal pure controller**

```ts
import { Vector3 } from 'three';

export type ReceiveMode = 'freeLook' | 'receive';

const RECEIVE_ENTER_Z = -3.7;
const RECEIVE_EXIT_Z = -4.3;

export class ReceiveModeController {
  private mode: ReceiveMode = 'freeLook';

  update(ballPosition: Vector3): ReceiveMode {
    if (this.mode === 'freeLook' && ballPosition.z > RECEIVE_ENTER_Z) {
      this.mode = 'receive';
    } else if (this.mode === 'receive' && ballPosition.z < RECEIVE_EXIT_Z) {
      this.mode = 'freeLook';
    }

    return this.mode;
  }
}
```

- [ ] **Step 4: Run the focused test and confirm it passes**

Run: `npm test -- src/game/ReceiveModeController.test.ts`

Expected: PASS.

### Task 2: Capture Wheel Input Alongside Mouse Input

**Files:**
- Modify: `src/input/InputController.ts`
- Modify: `src/input/InputController.test.ts`

- [ ] **Step 1: Write failing wheel-capture tests**

Add a `createWheelEvent(deltaY)` helper and this test:

```ts
test('accumulates wheel input only while pointer locked and consumes it once', () => {
  const targets = createInputTargets();
  const controller = new InputController(
    targets.element as unknown as HTMLElement,
    targets.document as unknown as Document
  );

  targets.document.dispatchEvent(createWheelEvent(30));
  expect(controller.consumeSnapshot().wheelDelta).toBe(0);

  targets.element.requestPointerLock();
  targets.document.dispatchEvent(createWheelEvent(30));
  targets.document.dispatchEvent(createWheelEvent(-10));

  expect(controller.consumeSnapshot().wheelDelta).toBe(20);
  expect(controller.consumeSnapshot().wheelDelta).toBe(0);
  controller.dispose();
});
```

- [ ] **Step 2: Run the focused test and confirm it fails for missing `wheelDelta`**

Run: `npm test -- src/input/InputController.test.ts`

Expected: FAIL because `InputSnapshot.wheelDelta` and wheel handling do not exist.

- [ ] **Step 3: Implement wheel accumulation and cleanup**

Add `wheelDelta: number` to `InputSnapshot`, a `private wheelDelta = 0` field, and a document-level wheel listener. In `consumeSnapshot`, set `wheelDelta: this.wheelDelta`, then reset it to zero. The handler must return when unlocked and otherwise add `event.deltaY`; remove the listener and reset the field in `dispose`.

```ts
private readonly handleWheel = (event: WheelEvent): void => {
  if (!this.pointerLocked) {
    return;
  }

  event.preventDefault();
  this.wheelDelta += event.deltaY;
};
```

- [ ] **Step 4: Run the focused input tests**

Run: `npm test -- src/input/InputController.test.ts`

Expected: PASS.

### Task 3: Make the Arm Surface Accept Body-Relative Platform Controls

**Files:**
- Modify: `src/player/ArmContactSurface.ts`
- Modify: `src/player/ArmContactSurface.test.ts`

- [ ] **Step 1: Write failing platform-control geometry tests**

Export this input type from `ArmContactSurface.ts`:

```ts
export interface PlatformControl {
  lateralOffset: number;
  verticalOffset: number;
  inwardRoll: number;
  remotePitch: number;
}

export const DEFAULT_PLATFORM_CONTROL: PlatformControl = {
  lateralOffset: 0,
  verticalOffset: 0,
  inwardRoll: 0,
  remotePitch: 0
};
```

Add tests that call `arms.update(true, params, anchor, 1, control)` and assert:

```ts
expect(arms.getSurface().origin.x).toBeGreaterThan(0.2);
expect(arms.getSurface().origin.y).toBeGreaterThan(1.33);
expect(arms.getSurface().up.y).toBeGreaterThan(0);
expect(arms.getSurface().right.y).toBeLessThan(0);
```

Use `remotePitch: 0.25` for the remote-edge-up assertion and `inwardRoll: -0.2` for a right-side platform that slopes down toward body center.

- [ ] **Step 2: Run arm tests and confirm the new API fails**

Run: `npm test -- src/player/ArmContactSurface.test.ts`

Expected: FAIL because `PlatformControl` and the fifth `update` argument do not exist.

- [ ] **Step 3: Implement the platform basis and origin adjustments**

Extend `update` with an optional final argument defaulting to `DEFAULT_PLATFORM_CONTROL`. Clamp lateral/vertical offsets and both angles. Build a local origin from `LOCAL_ORIGIN + LOCAL_RIGHT * lateralOffset + worldUp * verticalOffset`; rotate the base `LOCAL_RIGHT`/`LOCAL_UP` basis around the local forward/back axes so `remotePitch > 0` gives `up.y > 0`, then apply inward roll to make the outside edge higher. Derive normal as `right.cross(up)`, normalize all basis vectors, and use this same surface for the tray mesh and collision.

- [ ] **Step 4: Write and run the lowered rest-pose regression test**

Replace the current raised/splayed pose expectation with:

```ts
expect(leftForearm?.getWorldPosition(new Vector3()).y).toBeLessThan(-0.25);
expect(rightForearm?.getWorldPosition(new Vector3()).y).toBeLessThan(-0.25);
```

Run: `npm test -- src/player/ArmContactSurface.test.ts`

Expected: FAIL with the current raised rest-pose constants.

- [ ] **Step 5: Implement the natural rest pose and confirm arm tests pass**

Set rest-pose angles so the upper arms hang down beside the screen and elbows remain gently bent; retain the current converged pose and interpolation. Update the pose comment to describe the lowered rest position.

Run: `npm test -- src/player/ArmContactSurface.test.ts`

Expected: PASS.

### Task 4: Integrate Receive Mode, Camera Tracking, and Return Targeting

**Files:**
- Modify: `src/app/SceneApp.ts`
- Modify: `src/player/ArmContactSurface.ts`
- Modify: `src/player/ArmContactSurface.test.ts`

- [ ] **Step 1: Write the failing assisted-return direction test**

Export a pure helper from `SceneApp.ts` or a small new `src/game/returnVelocity.ts` module. Test the receive helper with a left-side control and assert the result has negative `z`, positive `y`, and positive `x`; test the mirrored right-side control for negative `x`.

```ts
expect(createReceiveTargetVelocity({ lateralOffset: -0.3, remotePitch: 0 }).z).toBeLessThan(0);
expect(createReceiveTargetVelocity({ lateralOffset: -0.3, remotePitch: 0 }).x).toBeGreaterThan(0);
expect(createReceiveTargetVelocity({ lateralOffset: 0.3, remotePitch: 0 }).x).toBeLessThan(0);
```

- [ ] **Step 2: Run the focused test and confirm the helper is absent**

Run: `npm test -- src/game/returnVelocity.test.ts`

Expected: FAIL because `createReceiveTargetVelocity` does not exist.

- [ ] **Step 3: Implement the pure receive return helper**

Create `src/game/returnVelocity.ts` with a function that returns a normalized vector containing a negative `z` component, a positive base `y` plus `remotePitch` contribution, and lateral `-lateralOffset`, then scales it by the requested speed. Keep it independent of camera and renderer state.

- [ ] **Step 4: Run the focused return helper test**

Run: `npm test -- src/game/returnVelocity.test.ts`

Expected: PASS.

- [ ] **Step 5: Route scene input by mode**

In `SceneApp`, store a `ReceiveModeController` and `PlatformControl`. Per frame, update mode from the ball position before processing look input. In `freeLook`, retain `input.applyLook(camera, input.lookDelta, sensitivity)`. In `receive`, accumulate mouse x/y into clamped `lateralOffset`, `inwardRoll`, and `remotePitch`, accumulate wheel into `verticalOffset`, and interpolate camera orientation toward `ball.position` without moving camera position. Pass `platformControl` to `arms.update`; select `createReceiveTargetVelocity` for collision assist in receive mode and preserve `createAssistedTargetVelocity` otherwise.

- [ ] **Step 6: Run all focused tests**

Run: `npm test -- src/game/ReceiveModeController.test.ts src/game/returnVelocity.test.ts src/input/InputController.test.ts src/player/ArmContactSurface.test.ts`

Expected: PASS.

### Task 5: Verify the Complete Feature

**Files:**
- Modify if needed after visual evidence: `src/app/SceneApp.ts`, `src/player/ArmContactSurface.ts`, `src/styles.css`

- [ ] **Step 1: Run all automated verification**

Run: `npm test && npm run build`

Expected: every Vitest test passes and the production build exits zero. The existing Three.js chunk-size warning is acceptable.

- [ ] **Step 2: Inspect the running interaction**

Run: `npm run dev -- --host 127.0.0.1`

Verify at desktop viewport: ball crossing toward the player activates a smooth lock; wheel changes only platform height; mouse-up raises the net-side tray edge; horizontal placement produces inward roll; ball exiting across the net restores free-look; idle arms rest naturally at the lower view edges.

- [ ] **Step 3: Re-run full verification after any visual calibration**

Run: `npm test && npm run build`

Expected: every test passes and build exits zero.
