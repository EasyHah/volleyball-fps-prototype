# Passing Training Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver a playable passing-training loop with adjustable near-court target, first-floor-contact scoring, and persistent result feedback.

**Architecture:** `src/game` owns pure scoring, selection, and settlement state. `src/scene` renders the zone. `SceneApp` integrates physics snapshots, camera/raycasting, pointer lock, and DOM overlays.

**Tech Stack:** TypeScript 5, Three.js 0.168, Vitest 2, Vite 5

---

### Task 1: Add Configurable Pure Assessment

**Files:**
- Create: `src/game/TrainingAssessment.ts`
- Create: `src/game/TrainingAssessment.test.ts`
- Create: `src/game/passingTrainingConfig.ts`

- [ ] **Step 1: Create failing assessment tests**

```ts
import { describe, expect, test } from 'vitest';
import { assessTrainingAttempt, validateTrainingConfig } from './TrainingAssessment';
import { passingTrainingConfig } from './passingTrainingConfig';

const target = passingTrainingConfig.defaultTarget;
const perfect = { landing: target, landingVelocity: { x: 0, y: -0.8, z: 0 }, platformContact: { x: 0, y: 0 } };

describe('assessTrainingAttempt', () => {
  test('awards SS for a centered slow vertical pass', () => {
    expect(assessTrainingAttempt(passingTrainingConfig, target, perfect)).toEqual({
      isLegalLanding: true,
      components: { landing: 100, speed: 100, descent: 100, contact: 100 },
      total: 100,
      grade: 'SS'
    });
  });
  test('forces zero Miss outside the near legal court', () => {
    expect(assessTrainingAttempt(passingTrainingConfig, target, { ...perfect, landing: { x: 0, z: -4.2 } }))
      .toMatchObject({ isLegalLanding: false, total: 0, grade: 'Miss' });
  });
  test('uses landing, speed, descent, and contact zero-score thresholds', () => {
    const result = assessTrainingAttempt(passingTrainingConfig, target, {
      landing: { x: target.x + passingTrainingConfig.landing.zeroScoreDistance, z: target.z },
      landingVelocity: { x: passingTrainingConfig.speed.zeroScore, y: 0, z: 0 },
      platformContact: { x: 1, y: 0 }
    });
    expect(result.components).toEqual({ landing: 0, speed: 0, descent: 0, contact: 0 });
  });
  test('adds configured weights and applies every grade boundary', () => {
    const onlyLanding = { ...passingTrainingConfig, weights: { landing: 1, speed: 0, descent: 0, contact: 0 } };
    const gradeAt = (score: number) => assessTrainingAttempt(onlyLanding, target, {
      ...perfect,
      landing: { x: target.x + passingTrainingConfig.landing.zeroScoreDistance - score * 0.019, z: target.z }
    }).grade;

    expect(gradeAt(95)).toBe('SS');
    expect(gradeAt(94)).toBe('S');
    expect(gradeAt(75)).toBe('A');
    expect(gradeAt(60)).toBe('B');
    expect(gradeAt(1)).toBe('C');
  });
  test('supports a future spike-style config with a different legal half', () => {
    expect(() => validateTrainingConfig({
      ...passingTrainingConfig,
      id: 'spike',
      legalLanding: { minX: -4.38, maxX: 4.38, minZ: -12.88, maxZ: -4.12 }
    })).not.toThrow();
  });
});
```

- [ ] **Step 2: Run the test and confirm it fails**

Run: `npm test -- src/game/TrainingAssessment.test.ts`

Expected: FAIL because both assessment modules are missing.

- [ ] **Step 3: Implement the pure data contract and assessment**

Define in `TrainingAssessment.ts` plain `GroundPoint`, `Velocity3`, `NormalizedContact`, `CompletedAttempt`, `TrainingConfig`, `AssessmentResult`, and grade union types. `TrainingConfig` includes legal rectangle, default target, landing/speed/descent/contact `{ fullScore, zeroScore }` curves (landing/contact use distance fields), and four named weights.

Implement `validateTrainingConfig`, `isLegalLanding`, and `assessTrainingAttempt`. Reject nonpositive areas, negative parameters, invalid full-to-zero ranges, or weights not summing to one within `1e-6`. Return forced zero `Miss` before calculating components for an illegal landing. For legal attempts, calculate linear 0-to-100 falloffs: horizontal target distance, velocity magnitude, angle between velocity and vertical down (`acos(-y / magnitude)`), and `hypot(contact.x, contact.y)`. Null contact scores zero. Round only the weighted total and assign `SS >= 95`, `S >= 90`, `A >= 75`, `B >= 60`, `C > 0`, `Miss = 0`.

Create `passingTrainingConfig.ts` with:

```ts
export const passingTrainingConfig: TrainingConfig = {
  id: 'passing',
  legalLanding: { minX: -4.38, maxX: 4.38, minZ: -3.88, maxZ: 4.88 },
  defaultTarget: { x: 0.75, z: -3 },
  landing: { fullScoreDistance: 0.35, zeroScoreDistance: 2.25 },
  speed: { fullScore: 1, zeroScore: 8 },
  descent: { fullScoreDegrees: 15, zeroScoreDegrees: 75 },
  contact: { fullScoreDistance: 0.25, zeroScoreDistance: 1 },
  weights: { landing: 0.45, speed: 0.25, descent: 0.2, contact: 0.1 }
};
```

- [ ] **Step 4: Verify and commit assessment**

Run: `npm test -- src/game/TrainingAssessment.test.ts`

Expected: PASS.

Commit: `git add src/game/TrainingAssessment.ts src/game/TrainingAssessment.test.ts src/game/passingTrainingConfig.ts && git commit -m "feat: add configurable training assessment"`

### Task 2: Add Selection and Round-State Controllers

**Files:**
- Create: `src/game/TargetSelectionController.ts`
- Create: `src/game/TargetSelectionController.test.ts`
- Create: `src/game/TrainingRound.ts`
- Create: `src/game/TrainingRound.test.ts`


- [ ] **Step 1: Write failing state tests**

Create `TargetSelectionController.test.ts` with exact transition coverage:

```ts
import { describe, expect, test } from 'vitest';
import { passingTrainingConfig } from './passingTrainingConfig';
import { TargetSelectionController } from './TargetSelectionController';

describe('TargetSelectionController', () => {
  test('clamps candidates and promotes a confirmed target', () => {
    const controller = new TargetSelectionController(passingTrainingConfig, { x: 0, z: -3 });
    controller.enter();
    expect(controller.select({ x: 9, z: -20 })).toEqual({ x: 4.38, z: -3.88 });
    expect(controller.requestConfirmation()).toBe(true);
    expect(controller.state).toBe('confirming');
    expect(controller.confirm()).toEqual({ x: 4.38, z: -3.88 });
    expect(controller.state).toBe('playing');
  });
  test('cancelling restores the prior target and permits another candidate', () => {
    const controller = new TargetSelectionController(passingTrainingConfig, { x: 0, z: -3 });
    controller.enter();
    controller.select({ x: 2, z: 1 });
    controller.requestConfirmation();
    expect(controller.cancel()).toEqual({ x: 0, z: -3 });
    expect(controller.target).toEqual({ x: 0, z: -3 });
    expect(controller.state).toBe('selecting');
    expect(controller.select({ x: 1, z: 2 })).toEqual({ x: 1, z: 2 });
  });
});
```

Add this `TrainingRound` test:

```ts
test('settles once and clears only when a new serve begins', () => {
  const round = new TrainingRound(passingTrainingConfig, passingTrainingConfig.defaultTarget);
  const attempt = { landing: passingTrainingConfig.defaultTarget, landingVelocity: { x: 0, y: -0.8, z: 0 }, platformContact: { x: 0, y: 0 } };
  expect(round.settle(attempt)?.grade).toBe('SS');
  expect(round.settle({ ...attempt, landing: { x: 4.8, z: 4.8 } })).toBeNull();
  round.startServe();
  expect(round.result).toBeNull();
});
```

- [ ] **Step 2: Run focused tests and confirm failure**

Run: `npm test -- src/game/TargetSelectionController.test.ts src/game/TrainingRound.test.ts`

Expected: FAIL because state modules are missing.

- [ ] **Step 3: Implement `TargetSelectionController`**

Expose states `'playing' | 'selecting' | 'confirming'`, copied `target` and `candidate` accessors, plus `enter`, `select`, `requestConfirmation`, `confirm`, and `cancel`. `enter` snapshots active target; `select` clamps x/z into config bounds; `confirm` promotes candidate and returns playing; `cancel` restores snapshot and returns selecting. Throw on `select` outside selecting or `confirm`/`cancel` outside confirming.

- [ ] **Step 4: Implement `TrainingRound`**

```ts
export class TrainingRound {
  result: AssessmentResult | null = null;
  constructor(private readonly config: TrainingConfig, private target: GroundPoint) {}
  setTarget(target: GroundPoint): void { this.target = { ...target }; }
  startServe(): void { this.result = null; }
  settle(attempt: CompletedAttempt): AssessmentResult | null {
    if (this.result) return null;
    this.result = assessTrainingAttempt(this.config, this.target, attempt);
    return this.result;
  }
}
```

- [ ] **Step 5: Verify and commit controllers**

Run: `npm test -- src/game/TargetSelectionController.test.ts src/game/TrainingRound.test.ts`

Expected: PASS.

Commit: `git add src/game/TargetSelectionController.ts src/game/TargetSelectionController.test.ts src/game/TrainingRound.ts src/game/TrainingRound.test.ts && git commit -m "feat: add target selection and training round state"`

### Task 3: Render Target Bands and Add Floor-Crossing Detection

**Files:**
- Create: `src/scene/TargetZone.ts`
- Create: `src/scene/TargetZone.test.ts`
- Create: `src/game/floorLanding.ts`
- Create: `src/game/floorLanding.test.ts`

- [ ] **Step 1: Write failing renderer and floor tests**

Test that `TargetZone(passingTrainingConfig)` owns `PassingTargetZone`, `TargetCenter`, `TargetFullScoreBand`, and `TargetZeroScoreBand` meshes, and `setTarget({ x: 1.2, z: 2.4 })` moves group x/z.

Create `floorLanding.test.ts`:

```ts
expect(findFloorLanding({ x: 0, y: 0.3, z: 1 }, { x: 1, y: 0.1, z: 3 }, 0.12)).toEqual({ x: 0.9, z: 2.8 });
expect(findFloorLanding({ x: 0, y: 0.1, z: 1 }, { x: 1, y: -0.1, z: 3 }, 0.12)).toBeNull();
```

- [ ] **Step 2: Run focused tests and confirm failure**

Run: `npm test -- src/scene/TargetZone.test.ts src/game/floorLanding.test.ts`

Expected: FAIL because both production modules are missing.

- [ ] **Step 3: Implement visual zone and crossing helper**

`TargetZone` creates a non-collidable Three.js group named `PassingTargetZone` with three flat translucent circle meshes rotated `-Math.PI / 2`. Name them `TargetCenter`, `TargetFullScoreBand`, and `TargetZeroScoreBand`; use full/zero landing radii and y positions `0.025`, `0.021`, `0.017` to prevent z-fighting. `setTarget` changes group x/z only.

Implement `findFloorLanding(previous, next, radius)`: only when `previous.y - radius > 0` and `next.y - radius <= 0`, interpolate crossing alpha as `start / (start - end)` and return x/z; otherwise return null.

- [ ] **Step 4: Verify and commit**

Run: `npm test -- src/scene/TargetZone.test.ts src/game/floorLanding.test.ts`

Expected: PASS.

Commit: `git add src/scene/TargetZone.ts src/scene/TargetZone.test.ts src/game/floorLanding.ts src/game/floorLanding.test.ts && git commit -m "feat: add training target and landing detection"`

### Task 4: Report Pointer-Lock Exit and Integrate the Training Loop

**Files:**
- Modify: `src/input/InputController.ts`
- Modify: `src/input/InputController.test.ts`
- Modify: `src/app/SceneApp.ts`
- Modify: `src/styles.css`

- [ ] **Step 1: Write a failing one-shot exit-input test**

Add `pointerLockExited` to the expected snapshot and test: lock the fake target, set `pointerLockElement = null`, dispatch `pointerlockchange`, then expect the first snapshot true and second false.

- [ ] **Step 2: Run focused test and confirm failure**

Run: `npm test -- src/input/InputController.test.ts`

Expected: FAIL because `pointerLockExited` does not exist.

- [ ] **Step 3: Implement exit signal and relock suppression**

Add `pointerLockExited`, `pointerLockExitQueued`, and `setPointerLockEnabled(enabled)` to `InputController`. In `handlePointerLockChange`, queue only true-to-false changes. Reset the queue in `consumeSnapshot`; guard canvas click locking by `pointerLockEnabled`. Preserve the existing one-shot Escape stop behavior.

- [ ] **Step 4: Replace startup/automatic serve and stop button in `SceneApp`**

Import Tasks 1-3, `Raycaster`, `Plane`, and `Vector2`. Add scene fields for selection, round, target zone, last tray contact, saved camera pose, raycaster/floor plane, an `Adjust target` button, assessment panel, confirmation backdrop/dialog/buttons. Remove `ball.serve` from `start` and replace all `Stop serve` DOM/listener code.

Implement the only serve path:

```ts
private startServe(): void {
  if (this.targetSelection.state !== 'playing' || this.ball.isActive) return;
  if (this.ball.serve(this.debugPanel.params.serveSpeed, this.arms.getSurface().origin)) {
    this.trainingRound.startServe();
    this.lastPlatformContact = null;
    this.renderAssessment(null);
  }
}
```

Call it only on `input.servePressed`; remove fall/distance auto-reserving entirely.

- [ ] **Step 5: Capture contact and settle first floor touch**

On collision hit, save normalized tray position from contact point with dot products against `surface.right`/`surface.up`, divided by half width/height and clamped to `[-1, 1]`. After integration and before collision resolution, call `findFloorLanding`; when non-null, call `trainingRound.settle({ landing, landingVelocity: ball.velocity, platformContact: lastPlatformContact })`, render the result, and mark ball dead. This makes first floor touch the only settlement; an unreturned ball receives zero contact score.

- [ ] **Step 6: Implement top-down selection and confirmation**

`enterTargetSelection`: stop ball, enter selection state, save camera position/quaternion, disable input relocking, exit pointer lock, move camera to `(0, 16, -4)`, and look at court center `(0, 0, -4)`.

Canvas `pointerdown` only acts while selecting: convert the canvas-relative pointer to NDC, `Raycaster.setFromCamera`, intersect the `y=0` plane, select/clamp the candidate, update target zone, call `requestConfirmation`, and show dialog. Confirm promotes target, updates round, hides modal, restores camera, and re-enables relocking. Cancel restores old target/zone, hides modal, and stays in selection. Modal blocks all gameplay/selection input.

- [ ] **Step 7: Gate game updates and render feedback**

At update start, stop ball on `stopServePressed` or pointer-lock exit while state is playing. For selection/confirmation states skip movement, look, platform, serve, physics, collision, and settlement. Hide reticle outside playing. Implement `renderAssessment`: null hides it; result shows grade, integer total, and four named component scores. A successful `startServe` hides it.

- [ ] **Step 8: Add styles and verify integration**

Replace `.stop-serve-button` with `.adjust-target-button`, same right-bottom placement but neutral blue/teal. Add upper-right `.assessment-panel`, `.assessment-grade`, `.assessment-breakdown`, plus `.target-confirm-backdrop` and `.target-confirm-dialog`. Backdrop uses `position:absolute; inset:0; z-index:20; pointer-events:auto` to enforce modality; make panels fit mobile.

Run: `npm test -- src/game/TrainingAssessment.test.ts src/game/TargetSelectionController.test.ts src/game/TrainingRound.test.ts src/game/floorLanding.test.ts src/input/InputController.test.ts src/scene/TargetZone.test.ts && npx tsc --noEmit`

Expected: PASS and type check exits zero.

Commit: `git add src/input/InputController.ts src/input/InputController.test.ts src/app/SceneApp.ts src/styles.css && git commit -m "feat: add playable passing training"`

### Task 5: Verify End-to-End Behavior

**Files:**
- Modify only if evidence requires it: `src/app/SceneApp.ts`, `src/styles.css`, `src/game/TrainingAssessment.ts`, `src/scene/TargetZone.ts`

- [ ] **Step 1: Run complete automated verification**

Run: `npm test && npm run build`

Expected: all tests, type checking, and production build pass; existing Three.js chunk warning is acceptable.

- [ ] **Step 2: Manually verify each required flow**

Run: `npm run dev -- --host 127.0.0.1`

Check initial no-ball state; one `Space` serve; visible target bands in both views; target clamping to near half; modal blocks canvas; cancellation restores old target and stays selecting; confirmation returns first person without serving; Escape/manual lock exit stops ball without score or selection; first floor touch gives persistent grade/total/components; next successful `Space` hides result; and out-of-bounds/opponent-half results are `Miss 0`.

- [ ] **Step 3: Correct only observed defects and re-run checks**

Run the relevant focused test after each change, then `npm test && npm run build`. Commit only an actual correction with `git add src/app/SceneApp.ts src/styles.css src/game/TrainingAssessment.ts src/scene/TargetZone.ts && git commit -m "fix: calibrate passing training feedback"`.
