# Trajectory Assists Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add reusable trajectory-triggered slow motion and landing guidance, explicit visual lock controls, and visible assessment state to passing training.

**Architecture:** Pure game modules predict gravity/damping trajectories and decide/latch assistance independently of Three.js. A scene guide renders samples, while `SceneApp` owns controls, effective simulation time, actual collision/floor cancellation, and assessment presentation.

**Tech Stack:** TypeScript 5, Three.js 0.168, Vitest 2, lil-gui, Vite 5

---

### Task 1: Add Pure Trajectory Prediction

**Files:**
- Create: `src/game/TrajectoryPredictor.ts`
- Create: `src/game/TrajectoryPredictor.test.ts`

- [ ] **Step 1: Write failing prediction tests**

Test a gravity/damping predictor from a plain `{ position, velocity, radius }` state. Assert it returns time-zero first sample, advances using `velocity.y += gravity * dt`, applies `linearDamping ** (dt * 60)`, reports the first radius-to-ground landing, stops at a bounded horizon/sample count, and returns an empty result for non-finite input.

- [ ] **Step 2: Run the focused test**

Run: `npm test -- src/game/TrajectoryPredictor.test.ts`

Expected: FAIL because `TrajectoryPredictor.ts` does not exist.

- [ ] **Step 3: Implement the predictor contract**

Export plain-object types `TrajectoryVector`, `TrajectorySample`, `TrajectoryPrediction`, `TrajectoryPredictionInput`, and `TrajectoryPredictor`. Implement `createGravityTrajectoryPredictor()` with a `predict(input)` method. Include `sampleIntervalSeconds`, `maxTimeSeconds`, `maxSamples`, gravity, damping, and radius in the input. Use copies only; do not depend on Three.js. Include a first landing sample interpolated at the radius-to-floor crossing. This is the future spin replacement seam.

- [ ] **Step 4: Verify and commit**

Run: `npm test -- src/game/TrajectoryPredictor.test.ts && npx tsc --noEmit`

Expected: PASS and type check exits zero.

Commit: `git add src/game/TrajectoryPredictor.ts src/game/TrajectoryPredictor.test.ts && git commit -m "feat: predict ball trajectories"`

### Task 2: Add Reusable Trigger and Slow-Motion Preferences

**Files:**
- Create: `src/game/TrajectoryAssistController.ts`
- Create: `src/game/TrajectoryAssistController.test.ts`

- [ ] **Step 1: Write failing controller tests**

Cover segment-to-sphere trajectory entry within `1.5` seconds, no activation outside a `1.0 m` tray-centered radius, parent-disabled behavior, latching after activation even if later samples miss, terminal clearing, and child landing-guide preference. Assert the child cannot change while slow motion is disabled; disabling the parent clears active state but preserves the child preference for a later parent re-enable.

- [ ] **Step 2: Run the focused test**

Run: `npm test -- src/game/TrajectoryAssistController.test.ts`

Expected: FAIL because the controller does not exist.

- [ ] **Step 3: Implement pure controller state**

Export `TrajectoryAssistConfig`, `TrajectoryAssistPreferences`, and `TrajectoryAssistController`. Defaults are parent enabled, guide enabled, time scale `0.35`, radius `1`, maximum time `1.5`. `update(prediction, trayCenter)` activates only once when an interpolated sample segment reaches the radius before the horizon. Expose `isActive`, `effectiveTimeScale`, `shouldShowGuide`, `setSlowMotionEnabled`, `setLandingGuideEnabled`, and `clear`. No DOM or Three.js types are allowed.

- [ ] **Step 4: Verify and commit**

Run: `npm test -- src/game/TrajectoryAssistController.test.ts && npx tsc --noEmit`

Expected: PASS.

Commit: `git add src/game/TrajectoryAssistController.ts src/game/TrajectoryAssistController.test.ts && git commit -m "feat: add trajectory assistance controller"`

### Task 3: Render and Dispose the Landing Guide

**Files:**
- Create: `src/scene/TrajectoryGuide.ts`
- Create: `src/scene/TrajectoryGuide.test.ts`

- [ ] **Step 1: Write failing structural tests**

Assert a `TrajectoryGuide` exposes a non-collidable group named `TrajectoryGuide`, a `PredictedTrajectoryLine`, and a `PredictedLandingMarker`. Test `show(samples, landing)` creates line positions from plain samples, moves the marker to the predicted landing, and `hide()` sets the group invisible.

- [ ] **Step 2: Run the focused test**

Run: `npm test -- src/scene/TrajectoryGuide.test.ts`

Expected: FAIL because `TrajectoryGuide.ts` does not exist.

- [ ] **Step 3: Implement visual-only guide**

Use `Line`, `BufferGeometry`, `LineBasicMaterial`, and a translucent `RingGeometry` marker. Keep resources stable across updates by replacing the line position attribute/geometry safely and disposing replaced geometry. `disposeObjectTree` must be able to dispose the final tree. The guide never participates in collision.

- [ ] **Step 4: Verify and commit**

Run: `npm test -- src/scene/TrajectoryGuide.test.ts && npx tsc --noEmit`

Expected: PASS.

Commit: `git add src/scene/TrajectoryGuide.ts src/scene/TrajectoryGuide.test.ts && git commit -m "feat: render predicted trajectory guidance"`

### Task 4: Add Tuning Parameters and Explicit Control UI

**Files:**
- Modify: `src/types/contact.ts`
- Modify: `src/debug/DebugPanel.ts`
- Modify: `src/debug/DebugPanel.test.ts`
- Modify: `src/styles.css`

- [ ] **Step 1: Write failing default-parameter tests**

Extend the debug defaults test to require `visualLockStrength: 0.45`, `slowMotionScale: 0.35`, `trajectoryAssistRadius: 1`, `trajectoryAssistTime: 1.5`, and `trajectorySampleInterval: 1 / 30`.

- [ ] **Step 2: Run the focused test**

Run: `npm test -- src/debug/DebugPanel.test.ts`

Expected: FAIL because the parameters do not exist.

- [ ] **Step 3: Add params and tuning controls**

Add the fields to `TunableParams`, `DEFAULT_PARAMS`, reset behavior, and lil-gui controls. Add CSS for a right-bottom `assist-controls` group, buttons with `aria-pressed`, visible ON/OFF state, disabled child styling, and an assessment panel at left-bottom so it does not overlap the right-top GUI or pointer hint.

- [ ] **Step 4: Verify and commit**

Run: `npm test -- src/debug/DebugPanel.test.ts && npx tsc --noEmit`

Expected: PASS.

Commit: `git add src/types/contact.ts src/debug/DebugPanel.ts src/debug/DebugPanel.test.ts src/styles.css && git commit -m "feat: expose trajectory assist tuning"`

### Task 5: Integrate Assistance, Visual Lock, and Assessment Status

**Files:**
- Modify: `src/app/SceneApp.ts`
- Modify: `src/styles.css`
- Modify: `src/input/InputController.ts` only if a control must be keyboard accessible

- [ ] **Step 1: Add scene controls and status presentation**

Create a persistent `Visual lock` button (initially OFF), `Slow motion` parent button (initially ON), and `Landing guide` child button (initially ON). Wire button text, `aria-pressed`, disabled child state, and persistent session preferences. Render `Press Space to serve`, `Awaiting landing`, `Ball stopped`, and settled assessment states in the left-bottom assessment panel.

- [ ] **Step 2: Remove automatic visual tracking**

Delete `ReceiveModeController`-gated automatic `trackBall` behavior. Only call a retained camera-slerp helper when visual lock is enabled and the ball is active, using `debugPanel.params.visualLockStrength`. Keep platform control and lateral receive assist behavior unchanged.

- [ ] **Step 3: Apply prediction and effective simulation time**

Before advancing an active ball, predict with current ball state and tunable parameters, update `TrajectoryAssistController` against `arms.getSurface().origin`, and derive `simulationDelta = wallDelta * controller.effectiveTimeScale`. Use simulation delta for arm animation, ball integration, collision cooldown path, receive/camera tracking smoothing, and trajectory activation. Keep movement, input consumption, and UI at wall delta. Show the guide only when controller is active and guide preference is enabled.

- [ ] **Step 4: Clear terminal assistance correctly**

Call `controller.clear()` and hide the guide on platform collision, first floor landing, stopping a ball, target selection, pointer-lock exit, and successful serve. Floor assessment must continue to use actual ball state; no predicted result feeds scoring.

- [ ] **Step 5: Verify integration**

Run: `npm test && npm run build`

Expected: full suite and production build pass; the existing Vite chunk-size warning is acceptable.

Commit: `git add src/app/SceneApp.ts src/styles.css src/input/InputController.ts && git commit -m "feat: integrate trajectory training assists"`

### Task 6: Manual Verification

**Files:**
- Modify only for observed defects: files from Tasks 1-5

- [ ] **Step 1: Start the local app**

Run: `npm run dev -- --host 127.0.0.1`

- [ ] **Step 2: Check key flows**

Verify assessment status is readable without the debug GUI; `Visual lock` changes camera tracking only while ON; slow motion activates for an incoming trajectory within the tray radius/horizon; guide only appears while slow motion is active and guide is ON; guide preference survives repeated triggers; and platform/floor contact, stop, pointer exit, target selection, and next serve clear active assistance.

- [ ] **Step 3: Re-run all checks after any evidence-driven adjustment**

Run: `npm test && npm run build`

Expected: PASS before committing any correction.
