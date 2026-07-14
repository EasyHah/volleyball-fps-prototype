# Full Receive Assist System Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an optional full-assist mode that locks one world contact 0.6 seconds
before contact, classifies whether it is reachable, performs finite-speed player
movement and a standard bump pose automatically, and permits only small
return-direction adjustments.

**Architecture:** A new pure `ReceiveAssistSystem` owns candidate selection, target locking, reachability, lifecycle resets, and full-assist outputs. A small pure `ReceiveAssistPose` composes fixed standard platform angles with bounded manual angles. `SceneApp` adapts current trajectory/contact data, applies camera movement and arm state, and retains the existing collision/scoring implementations as the authority. `TrajectoryAssistController` gains an explicit external preparation request so slow motion and the outgoing-only guide share the full-assist phase.

**Tech Stack:** TypeScript 5, Three.js 0.168, Vitest 2, Vite 5

## Implementation Status — 2026-07-13

- Tasks 1-4 are implemented in `codex/full-receive-assist`; Task 4 and its follow-up
  fixes/tests remain local dirty-worktree changes and have not been committed.
- The integration now includes an explicit ball lifecycle, a `1.5 s` candidate
  look-ahead with a `0.6 s` lock threshold, centered-contact candidate adaptation, a
  stable locked world contact, immediate terminal cleanup, and boundary/reachability-
  aware yaw-only camera tracking during reachable preparation.
- Automated coverage includes pure state/pose/trajectory tests, integration helper
  tests, and a six-preset prediction/contact/collision contract suite. Actual
  `SceneApp` orchestration is partially exercised in the in-app browser rather than
  covered by a direct WebGL/DOM unit harness.
- In-app browser verification has passed Standard, Left, Right, Short, Deep, High, and
  Random serves, plus Escape cleanup, target-selection cleanup, guide-off behavior,
  390px responsive layout, and live pointer movement during `Preparing` without
  interrupting contact. Forced-unreachable gameplay and explicit four-direction
  landing response remain manual follow-ups.
- Final automated verification passes 32 test files / 193 tests, TypeScript production
  build, and `git diff --check`; the only build diagnostic is the existing Vite chunk-
  size warning.
- Two UI collisions found during functional testing were corrected: the serve panel no
  longer sits under the debug GUI, and Adjust target no longer sits under the expanded
  four-button assist stack.

---

### Task 1: Create Pure Full-Assist Target Locking and Reachability

**Files:**
- Create: `src/game/ReceiveAssistSystem.ts`
- Create: `src/game/ReceiveAssistSystem.test.ts`

- [x] **Step 1: Write failing target-selection tests**

Use plain ground positions and contact candidates. A candidate’s `playerTarget` is already the ground location that centers the tray under that candidate; `timeSeconds` is time until contact. Test that the system selects the reachable candidate with the shortest player distance, breaking an equal-distance tie by earlier contact time.

```ts
const state = new ReceiveAssistSystem({
  activationLeadSeconds: 0.6,
  maximumMoveSpeed: 5,
  courtBounds: { minX: -4.25, maxX: 4.25, minZ: -3.5, maxZ: 4.5 }
});
state.startBall();

const result = state.update({
  enabled: true,
  player: { x: 0, z: 0 },
  candidates: [
    { timeSeconds: 0.55, playerTarget: { x: 1.2, z: 0 } },
    { timeSeconds: 0.5, playerTarget: { x: 1.5, z: 0 } }
  ]
});

expect(result.phase).toBe('preparing');
expect(result.lockedTarget).toEqual({ x: 1.2, z: 0 });
expect(result.isUnreachable).toBe(false);
```

Add cases for: no candidates stays `idle`; a candidate later than `0.6` seconds stays
`eligible` without locking; a desired target beyond court bounds remains locked as an
unreachable target while movement is clamped to the court; all unreachable candidates
choose the nearest desired target, return `isUnreachable: true`, and expose the closest
bounded point reachable by `maximumMoveSpeed * timeSeconds`; once locked, a later
update with a closer candidate must retain the original target.

- [x] **Step 2: Run the focused test and observe RED**

Run: `npm test -- src/game/ReceiveAssistSystem.test.ts`

Expected: FAIL because `ReceiveAssistSystem` does not exist.

- [x] **Step 3: Implement pure state and candidate selection**

Define plain interfaces and methods exactly once in `ReceiveAssistSystem.ts`.

```ts
export type ReceiveAssistPhase = 'idle' | 'eligible' | 'preparing';

export interface ReceiveAssistResult {
  phase: ReceiveAssistPhase;
  lockedTarget: CourtPosition | null;
  movementTarget: CourtPosition | null;
  isUnreachable: boolean;
  requestTrajectoryAssist: boolean;
  manualAngleLimit: number;
}

export class ReceiveAssistSystem {
  startBall(): void { /* allow locking for a new incoming ball */ }
  endBall(): void { /* clear and block relocking until startBall */ }
  update(input: ReceiveAssistUpdate): ReceiveAssistResult { /* state transition */ }
  reset(): void { /* clear lock and phase */ }
}
```

Use Euclidean X/Z distance. A candidate is reachable when distance is less than or equal to `maximumMoveSpeed * timeSeconds`. For unreachable candidates, calculate the movement target by moving from player toward locked target by the smaller of distance and reachable distance. Return `requestTrajectoryAssist: true` only in `preparing`; return `manualAngleLimit: 0.12` radians in `preparing`, otherwise `0`.

- [x] **Step 4: Add failing reset and disabled-mode tests**

Test `reset()` clears a lock and output becomes idle. Test `enabled: false` clears an existing lock and returns idle immediately. Test invalid/non-finite player/candidate/config values do not produce a movement target or throw.

- [x] **Step 5: Implement reset, lifecycle, and numeric validation, then verify Task 1**

Reject non-finite inputs by returning idle and clearing state. Preserve the desired
locked target for truthful reachability feedback, but clamp its movement endpoint with
a local pure bounds clamp inside this module rather than importing
`NearCourtMovement`, so the system is self-contained and testable.

Run: `npm test -- src/game/ReceiveAssistSystem.test.ts && npx tsc --noEmit`

Expected: PASS.

Commit:

```bash
git add src/game/ReceiveAssistSystem.ts src/game/ReceiveAssistSystem.test.ts
git commit -m "feat: add full receive assist state machine"
```

### Task 2: Compose Standard Bump Pose With Bounded Manual Adjustments

**Files:**
- Create: `src/game/ReceiveAssistPose.ts`
- Create: `src/game/ReceiveAssistPose.test.ts`
- Modify: `src/game/ManualReceiveControl.ts`
- Modify: `src/game/ManualReceiveControl.test.ts`

- [x] **Step 1: Write failing standard-pose tests**

Define a pure pose composition API. The standard full-assist pose has zero lateral/vertical platform offsets, zero roll, and a fixed `remotePitch` of `0.18` radians to lift a stable bump. Verify manual horizontal/vertical angles are added and clamped to the full-assist `0.12` radian micro-adjustment limit.

```ts
expect(createFullAssistPlatformPose({ horizontalAngle: 0.4, verticalAngle: -0.4 }))
  .toEqual({
    lateralOffset: 0,
    verticalOffset: 0,
    inwardRoll: 0.12,
    remotePitch: 0.06
  });
```

Also test invalid angles produce the standard pose, and a zero adjustment uses exactly `remotePitch: 0.18`.

- [x] **Step 2: Run the focused pose test and observe RED**

Run: `npm test -- src/game/ReceiveAssistPose.test.ts`

Expected: FAIL because `ReceiveAssistPose` does not exist.

- [x] **Step 3: Implement pure pose composition**

Export `FULL_ASSIST_STANDARD_PITCH = 0.18`, `FULL_ASSIST_MANUAL_ANGLE_LIMIT = 0.12`, and `createFullAssistPlatformPose(control)`. Keep the return object structurally compatible with `PlatformControl` but do not import player/Three.js types into the pure game module.

- [x] **Step 4: Write a failing bounded-manual-update test**

Add a test to `ManualReceiveControl.test.ts` verifying the existing updater honors an options max angle of `0.12`; this confirms `SceneApp` can reuse the same mouse mapping in full-assist preparation.

```ts
expect(updateManualReceiveControl(
  { horizontalAngle: 0, verticalAngle: 0 },
  { x: 1000, y: -1000 },
  { sensitivity: 0.0022, maxAngle: 0.12 }
)).toEqual({ horizontalAngle: 0.12, verticalAngle: 0.12 });
```

- [x] **Step 5: Verify Task 2 and commit**

Run: `npm test -- src/game/ReceiveAssistPose.test.ts src/game/ManualReceiveControl.test.ts && npx tsc --noEmit`

Expected: PASS.

Commit:

```bash
git add src/game/ReceiveAssistPose.ts src/game/ReceiveAssistPose.test.ts src/game/ManualReceiveControl.ts src/game/ManualReceiveControl.test.ts
git commit -m "feat: compose full assist bump pose"
```

### Task 3: Let Trajectory Assistance Accept Full-Assist Preparation

**Files:**
- Modify: `src/game/TrajectoryAssistController.ts`
- Modify: `src/game/TrajectoryAssistController.test.ts`

- [x] **Step 1: Write failing external-preparation tests**

Add an explicit `requestPreparation()` API. Test that after `startBall()`, a valid request activates time scaling and guide eligibility even when the normal tray-radius check would not yet activate. Test requests are ignored when slow motion is disabled or after `endBall()`. Test `startBall()` resets a prior external activation.

```ts
controller.startBall();
controller.requestPreparation();

expect(controller.isActive).toBe(true);
expect(controller.effectiveTimeScale).toBe(0.35);
```

- [x] **Step 2: Run the focused controller test and observe RED**

Run: `npm test -- src/game/TrajectoryAssistController.test.ts`

Expected: FAIL because `requestPreparation` does not exist.

- [x] **Step 3: Implement an external preparation request without changing normal trigger behavior**

Add `requestPreparation(): void`. It sets `active` only if a ball has been started,
`!ballEnded`, slow motion is enabled, and slow-motion scale is valid. Keep the existing
`update` radius-entry trigger unchanged. `endBall`, disabling slow motion, and
`startBall` retain their current lifecycle semantics.

- [x] **Step 4: Verify Task 3 and commit**

Run: `npm test -- src/game/TrajectoryAssistController.test.ts && npx tsc --noEmit`

Expected: PASS.

Commit:

```bash
git add src/game/TrajectoryAssistController.ts src/game/TrajectoryAssistController.test.ts
git commit -m "feat: support full assist trajectory preparation"
```

### Task 4: Integrate Full Assist Toggle, Movement, Pose, and Status

**Files:**
- Modify: `src/app/SceneApp.ts`
- Modify: `src/styles.css`
- Create: `src/game/FullReceiveAssistIntegration.ts`
- Create: `src/game/FullReceiveAssistIntegration.test.ts`
- Create: `src/game/FullReceiveAssistFlow.test.ts`
- Modify: `src/game/PredictedPlatformContact.ts`
- Modify: `src/game/PredictedPlatformContact.test.ts`
- Modify: `src/game/ReceiveAssistSystem.ts`
- Modify: `src/game/ReceiveAssistSystem.test.ts`
- Modify: `src/game/ReceiveAssistPose.test.ts`
- Modify: `src/game/TrajectoryAssistController.test.ts`
- Modify: `vite.config.ts`

- [x] **Step 1: Add Full assist UI and status elements**

Create a `fullAssistButton` through `createAssistButton('Full assist', this.toggleFullAssist)`. Add it to `assistControls` after Landing guide. Create a compact `receiveAssistStatus` element with class `receive-assist-status`, initially hidden. Append it near `assistControls`; update it while a candidate exists (`Ready` before locking, then `Preparing` or `Unreachable`).

```ts
this.receiveAssistStatus = document.createElement('p');
this.receiveAssistStatus.className = 'receive-assist-status';
this.receiveAssistStatus.hidden = true;
this.assistControls.append(this.fullAssistButton);
this.shell.append(this.receiveAssistStatus);
```

Add `fullAssistEnabled = false`, instantiate `ReceiveAssistSystem` with activation lead `0.6`, maximum move speed `5`, and `NEAR_COURT_BOUNDS`. Add click listener cleanup in `dispose`. Extend `updateAssistControls` to display the button’s `aria-pressed` state.

- [x] **Step 2: Add full-assist candidate adaptation helpers**

Convert velocity-bearing incoming samples to a centered platform contact using
`findPredictedCenteredPlatformContact`. Derive the desired camera ground point from
that contact and the standard tray world-origin offset. A centered crossing is used
because translating a tilted old plane to an arbitrary crossing invalidates the old
contact and caused ready platforms to miss Standard and High serves in browser tests.
Do not use current platform offsets.

Create a helper that returns candidates with `timeSeconds >= 0`, `{ x, z }` targets, and a world `contactPoint` for camera tracking. Pass these plain candidates plus current camera X/Z to `ReceiveAssistSystem.update`.

- [x] **Step 3: Apply preparing output before arms update**

When full assist is enabled and `ReceiveAssistSystem` returns `preparing`:

1. call `trajectoryAssist.requestPreparation()`;
2. for reachable targets, smoothly turn camera yaw toward the locked contact while
   retaining lock-time pitch, but reject a yaw step whose compensated ground target
   would leave the near court or could not be reached in the current predicted contact
   time;
3. recompute the reachable camera ground target from the fixed world contact and the
   newly rotated camera-local platform-origin offset;
4. move the camera toward that target using a max movement step of
   `5 * simulationDeltaSeconds`, preserve camera height, and clamp with
   `clampToNearCourt`; unreachable output uses the state machine's bounded endpoint;
5. set a receive-control-active branch without requiring LMB;
6. update `manualReceiveControl` from mouse deltas using the output `manualAngleLimit`;
7. compose `platformControl` from `createFullAssistPlatformPose(manualReceiveControl)`.

Call `arms.update(true, ...)` while preparing so the platform reaches arm readiness automatically. Keep the normal semi-assisted LMB branch byte-for-byte equivalent when full assist is not preparing. Keep real `receiveAssistActive` collision gating true while preparation has arms ready, even without LMB.

- [x] **Step 4: Wire status and all terminal resets**

Map output to status text:

```ts
const status = output.isUnreachable ? 'Unreachable'
  : output.phase === 'preparing' ? 'Preparing'
  : output.phase === 'eligible' ? 'Ready'
  : null;
```

Show the status only when non-null. Call `receiveAssistSystem.endBall()` and immediately
clear manual angles, automatic pose, locked contact, and status from every terminal
branch: successful collision, floor landing, stop, pointer-lock exit, and target
selection. A successful serve calls `startBall()`. Toggling Full assist off clears the
current lock without ending the incoming ball, so turning it back on can evaluate that
ball on the next frame. Actual contact remains ended even while the outgoing ball is
physically active, preventing a second automatic receive on its later descent.

- [x] **Step 5: Preserve pure outgoing guide behavior**

`updateReturnPreview` remains the only guide renderer and still uses `predictPureReturn`; do not pass standard pose/manual adjustment or collision `assistCorrection` into it. In full-assist `preparing`, request trajectory assistance before `updateReturnPreview` so the existing slow-motion/landing-guide settings govern guide visibility.

- [ ] **Step 6: Add responsive CSS, verify integration, and commit** — CSS and verification complete; commit pending.

Style `.receive-assist-status` beside/below `.assist-controls` with a short, high-contrast label. At the existing narrow/mobile breakpoint, position it below the assist controls and above the serve panel without covering assessment or pointer hints.

Run: `npm test && npm run build`

Expected: all test files pass and production build exits 0. The existing Vite bundle-size warning remains acceptable.

Commit:

```bash
git add docs/superpowers/plans/2026-07-13-volleyball-fps-prototype-full-receive-assist.md \
  docs/superpowers/specs/2026-07-13-volleyball-fps-prototype-full-receive-assist-design.md \
  src/app/SceneApp.ts src/styles.css vite.config.ts \
  src/game/FullReceiveAssistFlow.test.ts \
  src/game/FullReceiveAssistIntegration.ts \
  src/game/FullReceiveAssistIntegration.test.ts \
  src/game/PredictedPlatformContact.ts src/game/PredictedPlatformContact.test.ts \
  src/game/ReceiveAssistPose.test.ts \
  src/game/ReceiveAssistSystem.ts src/game/ReceiveAssistSystem.test.ts \
  src/game/TrajectoryAssistController.test.ts
git commit -m "feat: integrate full receive assist mode"
```

### Task 5: Manual Full-Assist Verification and Final Review

**Files:**
- Modify only for observed defects: files from Tasks 1-4

- [x] **Step 1: Start the application**

Run: `npm run dev -- --host 127.0.0.1 --port 5175`

Expected: Vite reports `http://127.0.0.1:5175/` (`5174` was already occupied during
this verification run).

- [ ] **Step 2: Verify Full assist gameplay**

In the browser, check all of the following:

1. `Full assist: OFF` preserves the LMB-based semi-assisted receive behavior.
2. Turn Full assist on, serve each preset, and do not hold LMB: around 0.6 seconds before a valid contact, the system enters `Preparing`, slows time, and automatically raises arms.
3. Use Left, Right, and High serves to confirm the player moves at a visible finite speed toward one point without target oscillation; a later prediction does not visibly retarget the run.
4. Confirm the camera faces the locked contact point during preparation and mouse X/Y changes only the small return direction adjustment.
5. Without mouse movement, a standard bump returns the ball. With mouse movement, left/right and high/low changes are bounded and do not interrupt running or pose.
6. Force a near-boundary/unreachable case: receive status says `Unreachable`, movement stops at the reachable/court limit, and the system never reports a false successful preparation.
7. Landing guide behavior stays outgoing-only; disabling Landing guide hides it without cancelling full-assist slow motion.
8. Actual contact, floor landing, Escape, pointer-lock exit, target selection, and a new serve clear status, locked target, automatic pose, and slow-motion lifecycle.

- [x] **Step 3: Run final automated checks and review**

Run: `npm test && npm run build && git diff --check && git status --short`

Expected: all Vitest tests pass, production build exits 0, no whitespace errors, and
`git status` contains only the intended uncommitted feature changes. Request
spec-compliance and code-quality review before reporting completion. If review/manual
validation finds a defect, first add a focused regression test, then rerun the full
command and commit the fix with a focused `fix:` message.
