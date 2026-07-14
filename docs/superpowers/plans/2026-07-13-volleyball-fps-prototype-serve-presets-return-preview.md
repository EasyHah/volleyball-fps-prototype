# Serve Presets and Return Preview Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add seven player-selectable serve modes and show a clear, pure-physics predicted return path only while slow motion is active.

**Architecture:** Pure game modules own preset selection, concrete serve generation, predicted platform contact, reflected return velocity, and trigger timing. `TrajectoryGuide` owns enhanced rendering, while `SceneApp` connects current preferences and platform state without containing preset or prediction formulas.

**Tech Stack:** TypeScript 5, Three.js 0.168, Vitest 2, lil-gui, Vite 5

## Current Implementation Note — 2026-07-14

This historical task plan originally described tray-relative serve targets and a
pure-reflection-only preview. The current implementation intentionally supersedes
those details:

- `ServePresetConfig.targetZ` is an absolute world coordinate; there is no
  `targetZOffset`.
- `createConfiguredServe(config, random?)` never receives player or tray position.
- Preset validation constrains the sampled air target to the near court, and exhaustive
  range endpoint/quartile tests continue the real gravity/damping trajectory to its
  first ground landing at both `1/30 s` and `1/120 s`; every landing must be in bounds.
- Semi-assisted preview remains a pure reflection. During Full assist preparation,
  preview and real collision instead share the target-aware outgoing velocity so the
  displayed landing agrees with the assisted result.

---

### Task 1: Define Serve Presets and Selection State

**Files:**
- Create: `src/game/ServePresets.ts`
- Create: `src/game/ServePresets.test.ts`
- Create: `src/game/ServePresetController.ts`
- Create: `src/game/ServePresetController.test.ts`

- [ ] **Step 1: Write failing preset tests**

Test the exact fixed identifiers `standard`, `left`, `right`, `short`, `deep`, and `high`, plus `random`. Assert all fixed configs have finite ordered origin/target/speed/flight-time ranges, unique names, and visibly distinct lateral/depth/arc fields. Test validation rejects missing, non-finite, reversed, and duplicate configurations.

Test `ServePresetController`: default selection is Standard; changing selection during an active serve changes only `selectedPresetId`; `resolveNext(randomFn)` resolves Random to one of six fixed presets, records `activePresetId`, and never recursively returns Random; resolving a fixed selection records that fixed preset; returned configs are not caller-mutable.

- [ ] **Step 2: Run focused tests**

Run: `npm test -- src/game/ServePresets.test.ts src/game/ServePresetController.test.ts`

Expected: FAIL because the modules do not exist.

- [ ] **Step 3: Implement preset data and controller**

Define plain range types and `ServePresetConfig` with `id`, `displayName`, `originX/Y/Z`, `targetX/Y/ZOffset`, `speed`, and `flightTime`. Export six frozen fixed configs, `RANDOM_PRESET`, lookup helpers, and `validateServePresets`. Keep values tuned around the existing start near `z=-4.5` and tray target, while making left/right x, short/deep z, and high flight time distinct.

Implement `ServePresetController` with copied/frozen public data, `select(id)`, `resolveNext(random = Math.random)`, `selectedPresetId`, and `activePresetId`.

- [ ] **Step 4: Verify and commit**

Run: `npm test -- src/game/ServePresets.test.ts src/game/ServePresetController.test.ts && npx tsc --noEmit`

Expected: PASS.

Commit: `git add src/game/ServePresets.ts src/game/ServePresets.test.ts src/game/ServePresetController.ts src/game/ServePresetController.test.ts && git commit -m "feat: add selectable serve presets"`

### Task 2: Generate and Apply Concrete Configured Serves

**Files:**
- Create: `src/game/ConfiguredServe.ts`
- Create: `src/game/ConfiguredServe.test.ts`
- Modify: `src/physics/BallPhysics.ts`
- Modify: `src/physics/BallPhysics.test.ts`

- [ ] **Step 1: Write failing serve-generation tests**

For deterministic random values, assert `createConfiguredServe(config, trayTarget, random)` returns finite copied start/velocity values; velocity matches the chosen speed/flight constraint; left/right origins differ in x; short/deep targets differ in z; and High has a longer flight/higher initial vertical velocity than Standard. Assert invalid config inputs return `null` or throw a clear validation error.

Add a BallPhysics test that `serveState(start, velocity)` starts only while inactive, copies both vectors, resets cooldown/previous position, and leaves preset policy outside physics.

- [ ] **Step 2: Run focused tests**

Run: `npm test -- src/game/ConfiguredServe.test.ts src/physics/BallPhysics.test.ts`

Expected: FAIL because configured serving APIs are missing.

- [ ] **Step 3: Implement concrete serving**

`createConfiguredServe` samples ranges, applies target offsets to the current tray reference, and computes a ballistic initial velocity from sampled flight time under gravity. Normalize/adjust only when needed to keep sampled speed constraints valid; document which constraint is authoritative. Add `BallPhysics.serveState(start: Vector3, velocity: Vector3): boolean`, then have the existing `serve` reuse it to preserve old behavior and tests.

- [ ] **Step 4: Verify and commit**

Run: `npm test -- src/game/ConfiguredServe.test.ts src/physics/BallPhysics.test.ts && npx tsc --noEmit`

Expected: PASS.

Commit: `git add src/game/ConfiguredServe.ts src/game/ConfiguredServe.test.ts src/physics/BallPhysics.ts src/physics/BallPhysics.test.ts && git commit -m "feat: generate configured serves"`

### Task 3: Predict Platform Contact and Pure Return

**Files:**
- Create: `src/game/PredictedPlatformContact.ts`
- Create: `src/game/PredictedPlatformContact.test.ts`
- Create: `src/game/PureReturnPredictor.ts`
- Create: `src/game/PureReturnPredictor.test.ts`

- [ ] **Step 1: Write failing contact tests**

Use plain trajectory samples with position and velocity. Assert the first radius-offset plane crossing is interpolated in time and space, only approaching velocities qualify, right/up coordinates obey platform bounds expanded by ball radius, and parallel/departing/outside/non-finite paths return null. Include a moving/rotated platform snapshot case.

- [ ] **Step 2: Write failing pure-return tests**

Assert the predictor reflects incoming velocity around the platform normal and multiplies by `bounceStrength`; changing an unrelated `assistCorrection` fixture cannot change output; the outgoing gravity/damping samples begin at a small depenetrated center position and produce a ground landing. Moving/rotating the supplied platform changes the result.

- [ ] **Step 3: Run focused tests**

Run: `npm test -- src/game/PredictedPlatformContact.test.ts src/game/PureReturnPredictor.test.ts`

Expected: FAIL because both modules are missing.

- [ ] **Step 4: Implement pure contact and return boundaries**

Define plain `PredictedSurfaceSnapshot` and `PredictedContact` types. Interpolate sample segments by signed plane distance and time, derive contact point and incoming velocity, and validate bounds. `predictPureReturn(contact, bounceStrength, physics, predictor)` calculates `v - 2(v dot n)n`, scales it, and calls the injected `TrajectoryPredictor`. No Three.js, aim, or assist correction dependencies are allowed.

- [ ] **Step 5: Verify and commit**

Run: `npm test -- src/game/PredictedPlatformContact.test.ts src/game/PureReturnPredictor.test.ts && npx tsc --noEmit`

Expected: PASS.

Commit: `git add src/game/PredictedPlatformContact.ts src/game/PredictedPlatformContact.test.ts src/game/PureReturnPredictor.ts src/game/PureReturnPredictor.test.ts && git commit -m "feat: predict pure platform returns"`

### Task 4: Change Trigger Timing and Enhance Guide Rendering

**Files:**
- Modify: `src/game/TrajectoryAssistController.ts`
- Modify: `src/game/TrajectoryAssistController.test.ts`
- Modify: `src/types/contact.ts`
- Modify: `src/debug/DebugPanel.ts`
- Modify: `src/debug/DebugPanel.test.ts`
- Modify: `src/player/ArmContactSurface.test.ts`
- Modify: `src/scene/TrajectoryGuide.ts`
- Modify: `src/scene/TrajectoryGuide.test.ts`

- [ ] **Step 1: Write failing trigger-lead tests**

Replace boolean radius-entry expectations with an API that exposes the earliest entry time. Test lead-time boundaries `0.10`, `0.25`, and `0.40`; a contact at or below the configured lead activates, a later contact does not; latch/end-ball behavior remains unchanged. Change the default tunable field from `trajectoryAssistTime` to `trajectoryTriggerLeadTime: 0.25`, constrained in lil-gui to `0.10-0.40`.

- [ ] **Step 2: Write failing renderer tests**

Require bright near and faded far trajectory segments/materials, named sample-marker group/points, a larger high-contrast landing ring, visibility only on show, stable disposal/update behavior, and no marker without landing.

- [ ] **Step 3: Run focused tests**

Run: `npm test -- src/game/TrajectoryAssistController.test.ts src/debug/DebugPanel.test.ts src/scene/TrajectoryGuide.test.ts`

Expected: FAIL for missing timing and rendering behavior.

- [ ] **Step 4: Implement timing and visual changes**

Have the trigger return/store earliest interpolated radius-entry time and compare it to `triggerLeadTime`; retain exact tray sphere and latch semantics. Update all `TunableParams` fixtures. Refactor `TrajectoryGuide` into a small number of fading line segments plus reusable sample markers, and enlarge the landing ring; dispose replaced geometries/materials safely.

- [ ] **Step 5: Verify and commit**

Run: `npm test -- src/game/TrajectoryAssistController.test.ts src/debug/DebugPanel.test.ts src/player/ArmContactSurface.test.ts src/scene/TrajectoryGuide.test.ts && npx tsc --noEmit`

Expected: PASS.

Commit: `git add src/game/TrajectoryAssistController.ts src/game/TrajectoryAssistController.test.ts src/types/contact.ts src/debug/DebugPanel.ts src/debug/DebugPanel.test.ts src/player/ArmContactSurface.test.ts src/scene/TrajectoryGuide.ts src/scene/TrajectoryGuide.test.ts && git commit -m "feat: improve return preview timing and visuals"`

### Task 5: Integrate Presets and Return Preview UI

**Files:**
- Modify: `src/app/SceneApp.ts`
- Modify: `src/styles.css`

- [ ] **Step 1: Add serve settings panel**

Create semantic buttons for six fixed presets plus Random, highlight `aria-pressed` selection, and show `Selected` plus `Active serve` names. Selection callbacks update only `ServePresetController`; the active ball remains untouched. Add desktop/mobile CSS that does not overlap assessment, assist controls, pointer hint, or target adjustment.

- [ ] **Step 2: Use configured serve only on successful Space input**

On `Space`, resolve the selected preset, generate a concrete serve using the current tray reference, and call `ball.serveState`. Update active-preset text only after success. Preserve manual-only serving, result reset, and trajectory-assist start lifecycle.

- [ ] **Step 3: Replace incoming guide with pure-return preview**

Continue predicting incoming samples for slow-motion triggering. While slow motion is active and Landing guide is enabled, call predicted platform contact using the current surface snapshot, then pure-return prediction and render only those outgoing samples/landing. If no contact exists, hide the guide without ending slow motion. Recalculate every frame. Never pass `assistCorrection` or assisted target velocity to preview code.

- [ ] **Step 4: Keep actual lifecycle terminal behavior**

Actual platform collision, floor landing, stop, target selection, pointer exit, and new serve continue to end/hide assistance for that ball. Real collision and scoring paths remain unchanged.

- [ ] **Step 5: Verify and commit integration**

Run: `npm test && npm run build`

Expected: all tests and production build pass; existing chunk warning is acceptable.

Commit: `git add src/app/SceneApp.ts src/styles.css && git commit -m "feat: integrate serve presets and return preview"`

### Task 6: Manual Verification and Final Review

**Files:**
- Modify only for observed defects: files from Tasks 1-5

- [ ] **Step 1: Start the app**

Run: `npm run dev -- --host 127.0.0.1`

- [ ] **Step 2: Verify gameplay**

Confirm all six fixed serves are visibly distinct; Random reports its actual fixed choice; changing selection affects only the next serve; slow motion triggers around the selected `0.25 s` lead; no incoming line appears; a valid predicted platform hit shows a clear outgoing path whose landing changes with platform angle; disabling Landing guide hides it without disabling slow motion; and actual contact/floor immediately ends preview for the ball.

- [ ] **Step 3: Run final automated checks**

Run: `npm test && npm run build`

Expected: PASS before any final correction commit.
