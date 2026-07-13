# Semi-Assisted Receive, Court Space, and Guide Visibility Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make receiving easier by automatically positioning the platform beneath the predicted ball while the player controls the return angle, expands movement to the near half-court, and makes the outgoing guide unmistakable.

**Architecture:** New pure `game/` modules calculate the assisted platform offsets, manual receive angles, and near-court bounds from plain values. `SceneApp` remains the runtime adapter: it supplies trajectory/surface values, freezes camera look in receive control, combines automatic position with manual angles, and resets state at lifecycle boundaries. `TrajectoryGuide` owns high-contrast rendering and pulse animation while retaining reusable GPU buffers and outgoing-only semantics.

**Tech Stack:** TypeScript 5, Three.js 0.168 (including `three/examples/jsm/lines` for screen-space line width), Vitest 2, Vite 5

---

### Task 1: Add Pure Semi-Assisted Receive and Manual Angle Control

**Files:**
- Create: `src/game/SemiAssistedReceiveController.ts`
- Create: `src/game/SemiAssistedReceiveController.test.ts`
- Create: `src/game/ManualReceiveControl.ts`
- Create: `src/game/ManualReceiveControl.test.ts`
- Modify: `src/game/returnVelocity.ts`
- Modify: `src/game/returnVelocity.test.ts`

- [ ] **Step 1: Write failing assisted-position tests**

Define plain vector/input types and write tests for a controller API that accepts a predicted receiving point in platform-local lateral/vertical coordinates, current offsets, limits, smoothing rate, and `deltaSeconds`.

```ts
const result = updateSemiAssistedReceive({
  current: { lateralOffset: 0, verticalOffset: 0 },
  target: { lateralOffset: 0.3, verticalOffset: -0.2 },
  limits: { maxLateralOffset: 0.42, maxVerticalOffset: 0.34 },
  smoothingPerSecond: 10,
  deltaSeconds: 1 / 60
});

expect(result.reachable).toBe(true);
expect(result.lateralOffset).toBeGreaterThan(0);
expect(result.lateralOffset).toBeLessThan(0.3);
```

Cover exact-target stability, exponential smoothing (not a teleport), clamping an unreachable target to both reach limits with `reachable: false`, invalid/non-finite input resetting to zero offsets, and zero delta leaving a valid current value unchanged.

- [ ] **Step 2: Run the focused assisted-position test and observe RED**

Run: `npm test -- src/game/SemiAssistedReceiveController.test.ts`

Expected: FAIL because `SemiAssistedReceiveController` does not exist.

- [ ] **Step 3: Implement the pure assisted-position controller**

Export plain types and a single update function. Clamp the target before smoothing; `reachable` is true only when both unclamped target components are within limits. Use an exponential interpolation factor so behavior is frame-rate independent.

```ts
export interface ReceiveOffsets {
  lateralOffset: number;
  verticalOffset: number;
}

export const updateSemiAssistedReceive = (input: SemiAssistedReceiveInput): SemiAssistedReceiveResult => {
  // Validate all numeric values before calculating alpha.
  // Clamp target to reach limits, then exponentially approach it.
};
```

- [ ] **Step 4: Write failing manual-angle tests**

Test a pure receive-angle API. Mouse X increases the bounded horizontal return angle; mouse Y decreases/increases the bounded vertical return angle according to the documented sign convention. Verify inactive mode returns zeroed angles, invalid deltas do not poison state, and the explicit reset function returns zeros.

```ts
const next = updateManualReceiveControl(
  { horizontalAngle: 0, verticalAngle: 0 },
  { x: 100, y: -50 },
  { sensitivity: 0.0022, maxAngle: 0.42 }
);

expect(next.horizontalAngle).toBeCloseTo(0.22);
expect(next.verticalAngle).toBeCloseTo(0.11);
```

- [ ] **Step 5: Run the focused manual-angle test and observe RED**

Run: `npm test -- src/game/ManualReceiveControl.test.ts`

Expected: FAIL because `ManualReceiveControl` does not exist.

- [ ] **Step 6: Implement manual-angle control and decouple return direction from auto position**

Implement `updateManualReceiveControl` and `resetManualReceiveControl`. Keep the horizontal and vertical angle range at `+/-0.42` radians. Update `createReceiveTargetVelocity` to use `inwardRoll` for its lateral output rather than `lateralOffset`, because lateral offset now represents automatic platform position rather than player-selected return direction.

```ts
export const createReceiveTargetVelocity = (control: PlatformControl, speed: number): Vector3 => new Vector3(
  -control.inwardRoll * LATERAL_COMPONENT,
  BASE_UPWARD_COMPONENT + control.remotePitch * REMOTE_PITCH_LIFT,
  FORWARD_COMPONENT
).normalize().multiplyScalar(speed);
```

- [ ] **Step 7: Verify Task 1 and commit**

Run: `npm test -- src/game/SemiAssistedReceiveController.test.ts src/game/ManualReceiveControl.test.ts src/game/returnVelocity.test.ts && npx tsc --noEmit`

Expected: PASS.

Commit:

```bash
git add src/game/SemiAssistedReceiveController.ts src/game/SemiAssistedReceiveController.test.ts src/game/ManualReceiveControl.ts src/game/ManualReceiveControl.test.ts src/game/returnVelocity.ts src/game/returnVelocity.test.ts
git commit -m "feat: add semi-assisted receive controls"
```

### Task 2: Define Near-Half-Court Movement Bounds

**Files:**
- Create: `src/game/NearCourtMovement.ts`
- Create: `src/game/NearCourtMovement.test.ts`

- [ ] **Step 1: Write failing near-court clamp tests**

Define shared near-half-court limits with a 0.25 m side-line margin, a 0.5 m net-front margin, and a 0.5 m near-baseline margin. With court centre Z `-4` and length `18`, assert bounds are X `[-4.25, 4.25]` and Z `[-3.5, 4.5]`. Test positions inside the bounds pass unchanged and each of the four boundaries clamps independently.

```ts
expect(clampToNearCourt({ x: 9, z: -9 })).toEqual({ x: 4.25, z: -3.5 });
expect(clampToNearCourt({ x: -9, z: 9 })).toEqual({ x: -4.25, z: 4.5 });
```

- [ ] **Step 2: Run the focused movement test and observe RED**

Run: `npm test -- src/game/NearCourtMovement.test.ts`

Expected: FAIL because `NearCourtMovement` does not exist.

- [ ] **Step 3: Implement shared court movement bounds**

Export `NEAR_COURT_BOUNDS`, a plain `CourtPosition` type, and `clampToNearCourt(position)`. Reject non-finite input by returning the court centre-side safe position `{ x: 0, z: 0.5 }`; this prevents invalid camera coordinates from spreading into rendering.

```ts
export const NEAR_COURT_BOUNDS = {
  minX: -4.25,
  maxX: 4.25,
  minZ: -3.5,
  maxZ: 4.5
} as const;
```

- [ ] **Step 4: Verify Task 2 and commit**

Run: `npm test -- src/game/NearCourtMovement.test.ts && npx tsc --noEmit`

Expected: PASS.

Commit:

```bash
git add src/game/NearCourtMovement.ts src/game/NearCourtMovement.test.ts
git commit -m "feat: define near-court movement bounds"
```

### Task 3: Make the Return Guide High Contrast and Pulsing

**Files:**
- Modify: `src/scene/TrajectoryGuide.ts`
- Modify: `src/scene/TrajectoryGuide.test.ts`
- Modify: `src/app/SceneApp.ts`

- [ ] **Step 1: Write failing guide visual and animation tests**

Update guide tests to require fluorescent yellow-orange line/marker/ring colors, a wider near line than far line through `LineMaterial.linewidth`, and a brighter near opacity. Add tests for `update(deltaSeconds)`: after `show(..., landing)`, it changes landing-ring scale or opacity; `hide()` resets scale to `1`, restores base opacity, and stops visible pulse updates. Confirm `show` without a landing keeps the ring hidden.

```ts
guide.show(samples, landing);
guide.update(0.125);
expect(landingMarker.scale.x).not.toBe(1);

guide.hide();
expect(landingMarker.scale.x).toBe(1);
expect(landingMarker.visible).toBe(false);
```

- [ ] **Step 2: Run the focused guide test and observe RED**

Run: `npm test -- src/scene/TrajectoryGuide.test.ts`

Expected: FAIL because the guide still uses cool-blue `LineBasicMaterial` and has no pulse API.

- [ ] **Step 3: Replace line materials with screen-space wide lines and add pulse state**

Use `Line2`, `LineGeometry`, and `LineMaterial` from `three/examples/jsm/lines`. Preserve the 90-sample fixed-buffer policy: update each `LineGeometry` in place from the displayed samples; do not reintroduce per-frame `BufferGeometry` allocation. Use fluorescent yellow-orange `0xffa31a`; set near line opacity higher and `linewidth` greater than far line. Add `setViewportSize(width, height)` so `LineMaterial.resolution` is current after resize.

Add a private pulse accumulator. `update(deltaSeconds)` runs only when the group and landing marker are visible, applying a deterministic sine-wave scale/opacity. `hide()` resets accumulator, ring scale, and base opacity.

```ts
setViewportSize(width: number, height: number): void {
  this.nearLine.material.resolution.set(width, height);
  this.farLine.material.resolution.set(width, height);
}

update(deltaSeconds: number): void {
  if (!this.group.visible || !this.landingMarker.visible) return;
  this.pulseSeconds += Math.max(0, deltaSeconds);
  const pulse = (Math.sin(this.pulseSeconds * Math.PI * 3) + 1) / 2;
  this.landingMarker.scale.setScalar(1 + pulse * 0.18);
}
```

- [ ] **Step 4: Wire resize and frame updates without changing preview semantics**

In `SceneApp.handleResize`, call `trajectoryGuide.setViewportSize(width, height)` after renderer sizing. In the frame path, call `trajectoryGuide.update(simulationDeltaSeconds)` after `updateReturnPreview` and before rendering. Do not show incoming samples; `updateReturnPreview` remains the only caller that supplies outgoing pure-return samples.

- [ ] **Step 5: Verify Task 3 and commit**

Run: `npm test -- src/scene/TrajectoryGuide.test.ts && npx tsc --noEmit`

Expected: PASS.

Commit:

```bash
git add src/scene/TrajectoryGuide.ts src/scene/TrajectoryGuide.test.ts src/app/SceneApp.ts
git commit -m "feat: improve return guide visibility"
```

### Task 4: Integrate Semi-Assisted Receiving and Near-Court Movement

**Files:**
- Modify: `src/app/SceneApp.ts`
- Modify: `src/player/ArmContactSurface.ts`
- Modify: `src/player/ArmContactSurface.test.ts`
- Modify: `src/input/InputController.test.ts`

- [ ] **Step 1: Add failing arm-control composition tests**

Extend `ArmContactSurface` tests with an automatic-position/manual-angle control object: verify lateral/vertical offsets move the platform origin but do not affect the manual roll/pitch values; verify `inwardRoll` and `remotePitch` rotate the surface; verify each value remains clamped at its existing limits. This protects the division between automatic position and player-selected return angle.

```ts
surface.update(true, params, camera, 1, {
  lateralOffset: 0.2,
  verticalOffset: 0.1,
  inwardRoll: 0.3,
  remotePitch: -0.2
});

expect(surface.getSurface().origin.x).not.toBeCloseTo(defaultOrigin.x);
expect(surface.getSurface().normal.x).not.toBeCloseTo(defaultNormal.x);
```

- [ ] **Step 2: Run arm and input focused tests to observe RED where new behavior is absent**

Run: `npm test -- src/player/ArmContactSurface.test.ts src/input/InputController.test.ts`

Expected: arm tests fail until control composition is explicit; existing input tests remain green because raw snapshots do not own receive-mode behavior.

- [ ] **Step 3: Add SceneApp receive-control state and helper methods**

Import `updateSemiAssistedReceive`, `updateManualReceiveControl`, `resetManualReceiveControl`, `clampToNearCourt`, and the plain predicted vector types. Add fields for automatic offsets and manual receive angles. Add helpers with these responsibilities:

```ts
private isReceiveControlActive(receiveMode: ReceiveMode, input: InputSnapshot): boolean {
  return receiveMode === 'receive' && input.platformReady;
}

private resetReceiveControl(): void {
  Object.assign(this.platformControl, DEFAULT_PLATFORM_CONTROL);
  this.assistedOffsets = { lateralOffset: 0, verticalOffset: 0 };
  this.manualReceiveControl = resetManualReceiveControl();
}
```

While receive control is active, do not call `input.applyLook`; update manual angles from mouse deltas. Determine the predicted receiving point from the velocity-bearing incoming samples by selecting the earliest descending sample that crosses the current platform's forward/back receiving band, then project its ball-bottom point onto the current surface `right` and world-up axes. Feed those local offsets into `updateSemiAssistedReceive`, and compose platform control as:

```ts
this.platformControl.lateralOffset = this.assistedOffsets.lateralOffset;
this.platformControl.verticalOffset = this.assistedOffsets.verticalOffset;
this.platformControl.inwardRoll = this.manualReceiveControl.horizontalAngle;
this.platformControl.remotePitch = this.manualReceiveControl.verticalAngle;
```

When not active, preserve ordinary camera look. Reset receive control on left-button release, pointer-lock exit, stop ball, entering target selection, confirming target selection, and cancellation/return to first-person view. Do not reset merely because no contact point is predicted: unreachable positions must remain clamped while the receive pose stays active.

- [ ] **Step 4: Reorder the frame flow so assistance applies before arm surface generation**

Current code calls `arms.update` before deciding whether mouse input is receive control. Refactor the `update` sequence to:

1. predict incoming trajectory when ball is active;
2. compute receive mode and receive-control-active from the held button (not `arms.isReady`, which is only available after arm animation);
3. update automatic offsets/manual angles or free-look;
4. call `arms.update` with the composed control;
5. calculate `receiveAssistActive` using `arms.isReady` for real collision assistance only.

This freezes the camera immediately on holding left mouse in the receive cone, while preserving the arm readiness gate for collisions.

- [ ] **Step 5: Expand movement to the near half-court**

Set `MOVE_SPEED` to `4.4`. Replace hard-coded camera X/Z clamps in `moveCamera` with `clampToNearCourt({ x, z })`, while retaining fixed camera height.

```ts
const clamped = clampToNearCourt(this.camera.position);
this.camera.position.x = clamped.x;
this.camera.position.z = clamped.z;
this.camera.position.y = CAMERA_HEIGHT;
```

Use a type-safe `{ x, z }` argument rather than passing a mutable `Vector3` directly if the helper’s public type is narrower.

- [ ] **Step 6: Verify integration behavior and commit**

Run: `npm test -- src/game/SemiAssistedReceiveController.test.ts src/game/ManualReceiveControl.test.ts src/game/NearCourtMovement.test.ts src/player/ArmContactSurface.test.ts src/input/InputController.test.ts src/game/returnVelocity.test.ts && npx tsc --noEmit`

Expected: PASS.

Commit:

```bash
git add src/app/SceneApp.ts src/player/ArmContactSurface.ts src/player/ArmContactSurface.test.ts src/input/InputController.test.ts
git commit -m "feat: integrate semi-assisted receiving"
```

### Task 5: Final Browser Verification and Review

**Files:**
- Modify only for observed defects: files from Tasks 1-4

- [ ] **Step 1: Start the application**

Run: `npm run dev -- --host 127.0.0.1 --port 5174`

Expected: Vite reports `http://127.0.0.1:5174/`.

- [ ] **Step 2: Perform the manual receive and guide checks**

In the browser, verify each item:

1. Move from the near baseline to just before the net and between both side lines; the camera never crosses a line or net.
2. Outside the receive cone, holding/releasing left mouse leaves mouse look normal.
3. Inside the receive cone, holding left mouse freezes camera orientation immediately while arms rise.
4. With a serve incoming, platform position slides smoothly under the ball rather than teleporting; an unreachable ball visibly clamps at platform reach limits.
5. While holding left mouse, mouse X changes left/right return direction and mouse Y changes return height; releasing resets both effects before the next receive.
6. Test Standard, Left, Right, Short, Deep, High, and Random serves; real collisions and scoring still complete normally.
7. The guide is fluorescent yellow-orange over sky, grass, white court lines, and net; the near path is thicker/brighter; the landing ring pulses only while a valid outgoing path is visible.
8. Disable Landing guide: guide disappears but slow motion remains active. Actual contact, landing, stop, pointer exit, target selection, and a new serve all hide/end preview lifecycle as before.

- [ ] **Step 3: Run final automated verification**

Run: `npm test && npm run build`

Expected: all Vitest files pass and Vite production build exits successfully. The existing bundle-size warning is acceptable unless it becomes an error.

- [ ] **Step 4: Request final review and commit any verified fixes**

Run: `git diff --check && git status --short`

Expected: no whitespace errors; only intentional edits are present. Request a final spec-compliance and code-quality review before declaring completion. If a browser or review defect requires a change, add a focused regression test first, rerun `npm test && npm run build`, then commit with a focused `fix:` message.
