# Shoulder Anchor, Stop Serve, and Movement Assist Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Keep the shoulder midpoint centered during tray control, stop an active ball with a button or `Escape`, and apply only a subtle receive-window lateral movement assist.

**Architecture:** Extract lateral correction into a pure game helper. Keep `InputController` responsible for one-shot `Escape` capture, `ArmContactSurface` responsible for shoulder pose without shoulder translation, and `SceneApp` responsible for DOM button wiring and calling the shared ball-stop method.

**Tech Stack:** TypeScript 5, Three.js 0.168, Vitest 2, Vite 5

---

### Task 1: Preserve the Shoulder Midpoint

**Files:**
- Modify: `src/player/ArmContactSurface.ts`
- Modify: `src/player/ArmContactSurface.test.ts`

- [ ] **Step 1: Write the failing shoulder-anchor test**

Add a test that updates arms with nonzero `lateralOffset` and `verticalOffset`, reads `LeftUpperArm` and `RightUpperArm` world positions, and asserts their midpoint remains at `x = 0` and `y = SHOULDER_Y` in an identity anchor while the contact surface origin has moved right/up.

```ts
expect((leftShoulder.x + rightShoulder.x) / 2).toBeCloseTo(0);
expect((leftShoulder.y + rightShoulder.y) / 2).toBeCloseTo(-0.2);
expect(arms.getSurface().origin.x).toBeGreaterThan(0.2);
```

- [ ] **Step 2: Run the focused arm test and verify failure**

Run: `npm test -- src/player/ArmContactSurface.test.ts`

Expected: FAIL because both shoulder groups are currently translated by `controlledOffset`.

- [ ] **Step 3: Remove shoulder translation while preserving tray physics**

In `applyArmPose`, always set left/right shoulder positions to their base symmetric positions. Remove the `controlledOffset` calculation. Keep the existing platform control input for contact origin/basis, tray orientation, collision, and arm rotation blending.

- [ ] **Step 4: Run the focused arm test**

Run: `npm test -- src/player/ArmContactSurface.test.ts`

Expected: PASS.

### Task 2: Add Escape Stop Input and Pure Lateral Assist

**Files:**
- Modify: `src/input/InputController.ts`
- Modify: `src/input/InputController.test.ts`
- Create: `src/game/lateralReceiveAssist.ts`
- Create: `src/game/lateralReceiveAssist.test.ts`

- [ ] **Step 1: Write the failing Escape input test**

Add `stopServePressed: boolean` to the expected snapshot and test that one `keydown` with `code = 'Escape'` produces one true snapshot followed by false, without requiring `preventDefault`.

```ts
dispatchKeyboard(targets.document, 'keydown', 'Escape');
expect(controller.consumeSnapshot().stopServePressed).toBe(true);
expect(controller.consumeSnapshot().stopServePressed).toBe(false);
```

- [ ] **Step 2: Run the focused input test and verify failure**

Run: `npm test -- src/input/InputController.test.ts`

Expected: FAIL because `stopServePressed` does not exist.

- [ ] **Step 3: Implement one-shot Escape capture**

Add a private `stopServeQueued` field. In `handleKeyDown`, set it to true and return for `Escape`; do not call `preventDefault`. Include and reset it in `consumeSnapshot`.

- [ ] **Step 4: Write failing lateral-assist tests**

Create tests for:

```ts
expect(applyLateralReceiveAssist(0, 2, 1)).toBeCloseTo(0.45);
expect(applyLateralReceiveAssist(4.5, 9, 1)).toBe(4.6);
expect(applyLateralReceiveAssist(0, -2, 1)).toBeCloseTo(-0.45);
```

The helper signature is `applyLateralReceiveAssist(currentX, ballX, deltaSeconds): number`; it uses `0.45` metres/second and clamps to `[-4.6, 4.6]`.

- [ ] **Step 5: Run the focused helper test and verify missing-module failure**

Run: `npm test -- src/game/lateralReceiveAssist.test.ts`

Expected: FAIL because the helper does not exist.

- [ ] **Step 6: Implement the pure rate-limited helper**

Move current `x` toward ball `x` by at most `0.45 * deltaSeconds`, then clamp the result to `[-4.6, 4.6]`. It must return the same `x` when already aligned.

- [ ] **Step 7: Run focused input and movement tests**

Run: `npm test -- src/input/InputController.test.ts src/game/lateralReceiveAssist.test.ts`

Expected: PASS.

### Task 3: Wire Stop Controls and Receive Assistance into the Scene

**Files:**
- Modify: `src/app/SceneApp.ts`
- Modify: `src/styles.css`

- [ ] **Step 1: Add the stop button DOM boundary**

Create a `stopServeButton` property in `SceneApp` with `type = 'button'`, class `stop-serve-button`, and text `Stop serve`. Append it beside the pointer hint. Register a click listener bound to `stopServe` and remove it in `dispose`.

- [ ] **Step 2: Implement the shared stop method**

Add a private `stopServe` method that returns when `ball.isActive` is false; otherwise calls `ball.markDead()` and resets `lastHitState` to its initial values. In `update`, call this method when `input.stopServePressed` is true. Do not invoke `ball.serve` from this method.

- [ ] **Step 3: Apply receive-only lateral assistance**

After `moveCamera`, add:

```ts
if (receiveMode === 'receive') {
  this.camera.position.x = applyLateralReceiveAssist(
    this.camera.position.x,
    this.ball.position.x,
    deltaSeconds
  );
}
```

Because `receiveMode` is computed once before movement and is strict, free-look receives no assistance that frame.

- [ ] **Step 4: Style the button next to the hint**

Add a `.stop-serve-button` style with absolute right-bottom placement above the hint, matching the dark translucent overlay; add hover/focus states and a mobile-safe width. The button must have `z-index: 10` and stay independent of the canvas click handler.

- [ ] **Step 5: Run focused verification and TypeScript check**

Run: `npm test -- src/input/InputController.test.ts src/game/lateralReceiveAssist.test.ts src/player/ArmContactSurface.test.ts`

Run: `npx tsc --noEmit`

Expected: all tests pass and TypeScript exits zero.

### Task 4: Complete Verification

**Files:**
- No production changes expected

- [ ] **Step 1: Run all automated checks**

Run: `npm test && npm run build`

Expected: all tests pass and production build succeeds. The existing Three.js chunk-size warning is acceptable.

- [ ] **Step 2: Inspect interaction manually**

Run: `npm run dev -- --host 127.0.0.1`

Verify the shoulder midpoint remains centered while the tray moves, `Escape` stops the ball while exiting pointer lock normally, `Stop serve` works outside pointer lock, and receive-window movement drifts only gently toward ball `x`.
