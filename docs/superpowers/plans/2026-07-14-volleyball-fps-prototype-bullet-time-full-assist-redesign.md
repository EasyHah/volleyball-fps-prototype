# Bullet-Time Full Assist Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rework full receive assist so it starts only after bullet time, preserves free pre-positioning, slows player/mouse control consistently, and uses a shared good-but-not-perfect return solver for both preview and collision.

**Architecture:** Keep the existing pure-game helper style. `TrajectoryAssistController` owns bullet-time activation, `ReceiveAssistSystem` owns post-trigger receive-assist state, `FullReceiveAssistIntegration` owns reach/pull glue helpers, `returnVelocity` owns the shared return solver, and `SceneApp` wires the systems without adding new rendering responsibilities.

**Tech Stack:** TypeScript, Three.js, Vitest, Vite.

---

## File Structure

- Modify `src/game/FullReceiveAssistIntegration.ts`: add platform capture extent, mode-B reach helpers, and full-assist pull movement helpers.
- Modify `src/game/FullReceiveAssistIntegration.test.ts`: replace old Ready-window movement expectations with reachability and pull tests.
- Modify `src/game/TrajectoryAssistController.ts`: add reachable-candidate bullet-time activation and stop using `requestPreparation()` as a full-assist activation path.
- Modify `src/game/TrajectoryAssistController.test.ts`: add mode-B trigger tests and remove explicit-preparation activation tests.
- Modify `src/game/ReceiveAssistSystem.ts`: gate full assist on active bullet time and remove pre-bullet movement ownership.
- Modify `src/game/ReceiveAssistSystem.test.ts`: assert idle before bullet time and preparing-only output after bullet time.
- Modify `src/game/returnVelocity.ts`: add a shared assisted-return solver that clips to legal landings inside the Good-score circle while preserving residual error.
- Modify `src/game/returnVelocity.test.ts`: assert good legal landings, off-centre residual error, manual correction, and invalid-input handling.
- Modify `src/game/FullReceiveAssistFlow.test.ts`: update the flow contract from target-centre perfection to legal Good-area return with correction.
- Modify `src/app/SceneApp.ts`: call the new trigger, use slowed WASD and pull during bullet time, reduce full-assist mouse sensitivity, remove early full-assist auto-movement and early camera orientation, and share return-solver output for preview/collision.
- Modify `src/debug/DebugPanel.ts`, `src/debug/DebugPanel.test.ts`, and `src/types/contact.ts`: expose full-assist pull strength, mouse scale, residual-error scale, and manual correction scale for tuning.

## Task 1: Reach And Capture Helpers

**Files:**
- Modify: `src/game/FullReceiveAssistIntegration.ts`
- Modify: `src/game/FullReceiveAssistIntegration.test.ts`

- [ ] **Step 1: Write failing reachability and capture tests**

Replace the old Ready-window movement test in `src/game/FullReceiveAssistIntegration.test.ts` with these tests near the existing reachability tests:

```ts
test('includes platform capture extent in full-assist theoretical reach', () => {
  expect(isFullReceiveAssistTargetReachable(
    { x: 0, z: 0 },
    { x: 2.7, z: 0 },
    0.5,
    5,
    bounds,
    0.25
  )).toBe(true);
  expect(isFullReceiveAssistTargetReachable(
    { x: 0, z: 0 },
    { x: 2.76, z: 0 },
    0.5,
    5,
    bounds,
    0.25
  )).toBe(false);
});

test('computes ground capture extent from the real platform footprint plus ball radius', () => {
  expect(getPlatformGroundCaptureExtent(surface, 0.12)).toBeCloseTo(
    surface.width / 2
      + Math.hypot(surface.up.x, surface.up.z) * surface.height / 2
      + 0.12
  );
});

test('rejects invalid platform capture inputs', () => {
  expect(getPlatformGroundCaptureExtent({ ...surface, width: 0 }, 0.12)).toBeNull();
  expect(getPlatformGroundCaptureExtent(surface, Number.NaN)).toBeNull();
});
```

Update the import list in the same file:

```ts
import {
  adaptFullReceiveAssistCandidate,
  createVelocityBearingSamples,
  getFullReceiveAssistPredictionHorizon,
  getPlatformGroundCaptureExtent,
  getReceiveAssistStatus,
  isFullReceiveCollisionAssistActive,
  isFullReceiveAssistTargetReachable,
  lockFullReceiveContactPoint,
  moveTowardReceiveAssistTarget,
  resolveFullReceiveAssistPlayerTarget
} from './FullReceiveAssistIntegration';
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/game/FullReceiveAssistIntegration.test.ts`

Expected: FAIL with `getPlatformGroundCaptureExtent` missing and `isFullReceiveAssistTargetReachable` not accepting the capture extent.

- [ ] **Step 3: Implement capture extent and reach allowance**

In `src/game/FullReceiveAssistIntegration.ts`, add the helper after `isValidBounds`:

```ts
const isFiniteVector3 = (value: PredictedVector3): boolean => (
  Number.isFinite(value.x) && Number.isFinite(value.y) && Number.isFinite(value.z)
);

export const getPlatformGroundCaptureExtent = (
  surface: PredictedSurfaceSnapshot,
  ballRadius: number
): number | null => {
  if (
    !isFiniteVector3(surface.origin)
    || !isFiniteVector3(surface.normal)
    || !isFiniteVector3(surface.right)
    || !isFiniteVector3(surface.up)
    || !Number.isFinite(surface.width)
    || surface.width <= 0
    || !Number.isFinite(surface.height)
    || surface.height <= 0
    || !Number.isFinite(ballRadius)
    || ballRadius < 0
  ) {
    return null;
  }

  return Math.hypot(surface.right.x, surface.right.z) * surface.width / 2
    + Math.hypot(surface.up.x, surface.up.z) * surface.height / 2
    + ballRadius;
};
```

Change `isFullReceiveAssistTargetReachable` to accept the final optional parameter:

```ts
export const isFullReceiveAssistTargetReachable = (
  player: CourtPosition,
  target: CourtPosition,
  timeSeconds: number,
  maximumMoveSpeed: number,
  courtBounds: CourtBounds,
  captureExtent = 0
): boolean => {
  if (
    !isFinitePosition(player)
    || !isFinitePosition(target)
    || !isValidBounds(courtBounds)
    || !Number.isFinite(timeSeconds)
    || timeSeconds < 0
    || !Number.isFinite(maximumMoveSpeed)
    || maximumMoveSpeed < 0
    || !Number.isFinite(captureExtent)
    || captureExtent < 0
  ) {
    return false;
  }
  const clamped = clampToBounds(target, courtBounds);
  if (clamped.x !== target.x || clamped.z !== target.z) {
    return false;
  }
  return Math.hypot(target.x - player.x, target.z - player.z)
    <= maximumMoveSpeed * timeSeconds + captureExtent + Number.EPSILON;
};
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/game/FullReceiveAssistIntegration.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/game/FullReceiveAssistIntegration.ts src/game/FullReceiveAssistIntegration.test.ts
git commit -m "feat: add full assist reach capture helpers"
```

## Task 2: Mode-B Bullet-Time Trigger

**Files:**
- Modify: `src/game/TrajectoryAssistController.ts`
- Modify: `src/game/TrajectoryAssistController.test.ts`

- [ ] **Step 1: Write failing mode-B trigger tests**

In `src/game/TrajectoryAssistController.test.ts`, add these tests after the preference tests:

```ts
test('activates full-assist bullet time when a candidate is theoretically reachable', () => {
  const controller = new TrajectoryAssistController({
    slowMotionScale: 0.35,
    receivingRadius: 1,
    maxFutureSeconds: 1.5,
    triggerLeadTime: 0.25
  });
  controller.startBall();

  controller.updateReachableCandidates({
    player: { x: 0, z: 0 },
    candidates: [{ timeSeconds: 0.5, playerTarget: { x: 2.7, z: 0 } }],
    maximumMoveSpeed: 5,
    captureExtent: 0.25
  });

  expect(controller.earliestReachableCandidateTime).toBeCloseTo(0.5);
  expect(controller.isActive).toBe(true);
  expect(controller.effectiveTimeScale).toBe(0.35);
});

test('does not activate full-assist bullet time when the candidate is beyond move reach plus capture extent', () => {
  const controller = new TrajectoryAssistController();
  controller.startBall();

  controller.updateReachableCandidates({
    player: { x: 0, z: 0 },
    candidates: [{ timeSeconds: 0.5, playerTarget: { x: 2.76, z: 0 } }],
    maximumMoveSpeed: 5,
    captureExtent: 0.25
  });

  expect(controller.earliestReachableCandidateTime).toBeNull();
  expect(controller.isActive).toBe(false);
});

test('full-assist reachable trigger respects horizon, parent preference, and ball lifecycle', () => {
  const controller = new TrajectoryAssistController({
    slowMotionScale: 0.35,
    receivingRadius: 1,
    maxFutureSeconds: 1.5
  });

  controller.updateReachableCandidates({
    player: { x: 0, z: 0 },
    candidates: [{ timeSeconds: 0.5, playerTarget: { x: 1, z: 0 } }],
    maximumMoveSpeed: 5,
    captureExtent: 0
  });
  expect(controller.isActive).toBe(false);

  controller.startBall();
  controller.updateReachableCandidates({
    player: { x: 0, z: 0 },
    candidates: [{ timeSeconds: 1.6, playerTarget: { x: 1, z: 0 } }],
    maximumMoveSpeed: 5,
    captureExtent: 0
  });
  expect(controller.isActive).toBe(false);

  controller.setSlowMotionEnabled(false);
  controller.updateReachableCandidates({
    player: { x: 0, z: 0 },
    candidates: [{ timeSeconds: 0.5, playerTarget: { x: 1, z: 0 } }],
    maximumMoveSpeed: 5,
    captureExtent: 0
  });
  expect(controller.isActive).toBe(false);
});
```

Keep the existing `requestPreparation()` tests for this task. The method remains
temporarily so the app continues to compile until Task 6 migrates `SceneApp` away
from it. Task 6 removes the method and its tests after the caller is gone.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/game/TrajectoryAssistController.test.ts`

Expected: FAIL because `updateReachableCandidates` and `earliestReachableCandidateTime` do not exist.

- [ ] **Step 3: Implement reachable candidate activation**

In `src/game/TrajectoryAssistController.ts`, add these interfaces below `TrajectoryAssistConfig`:

```ts
export interface ReachableTrajectoryAssistCandidate {
  timeSeconds: number;
  playerTarget: { x: number; z: number };
}

export interface ReachableTrajectoryAssistInput {
  player: { x: number; z: number };
  candidates: readonly ReachableTrajectoryAssistCandidate[];
  maximumMoveSpeed: number;
  captureExtent: number;
}
```

Add a field and getter:

```ts
private reachableCandidateTime: number | null = null;

get earliestReachableCandidateTime(): number | null {
  return this.reachableCandidateTime;
}
```

Reset it in `clear()` and `startBall()`:

```ts
clear(): void {
  this.active = false;
  this.reachableCandidateTime = null;
}

startBall(): void {
  this.ballActive = true;
  this.ballEnded = false;
  this.active = false;
  this.radiusEntryTime = null;
  this.reachableCandidateTime = null;
}
```

Add the public method:

```ts
updateReachableCandidates(input: ReachableTrajectoryAssistInput): void {
  if (
    this.active
    || !this.ballActive
    || this.ballEnded
    || !this.slowMotionEnabled
    || !this.hasValidSlowMotionScale()
    || !this.isValidReachableInput(input)
  ) {
    return;
  }

  this.reachableCandidateTime = this.findEarliestReachableCandidateTime(input);
  if (this.reachableCandidateTime !== null) {
    this.active = true;
  }
}
```

Add private validation and search helpers:

```ts
private isValidReachableInput(input: ReachableTrajectoryAssistInput): boolean {
  return Number.isFinite(input.player.x)
    && Number.isFinite(input.player.z)
    && Number.isFinite(input.maximumMoveSpeed)
    && input.maximumMoveSpeed >= 0
    && Number.isFinite(input.captureExtent)
    && input.captureExtent >= 0
    && Number.isFinite(this.config.maxFutureSeconds)
    && this.config.maxFutureSeconds >= 0
    && input.candidates.every((candidate) => (
      Number.isFinite(candidate.timeSeconds)
      && candidate.timeSeconds >= 0
      && Number.isFinite(candidate.playerTarget.x)
      && Number.isFinite(candidate.playerTarget.z)
    ));
}

private findEarliestReachableCandidateTime(input: ReachableTrajectoryAssistInput): number | null {
  const reachable = input.candidates
    .filter((candidate) => candidate.timeSeconds <= this.config.maxFutureSeconds)
    .filter((candidate) => {
      const distance = Math.hypot(
        candidate.playerTarget.x - input.player.x,
        candidate.playerTarget.z - input.player.z
      );
      return distance <= input.maximumMoveSpeed * candidate.timeSeconds
        + input.captureExtent
        + Number.EPSILON;
    })
    .sort((left, right) => left.timeSeconds - right.timeSeconds);

  return reachable[0]?.timeSeconds ?? null;
}
```

Leave the existing `requestPreparation()` method in place for this task. Do not add
new callers. It is removed in Task 6 after `SceneApp` has switched to
`updateReachableCandidates()`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/game/TrajectoryAssistController.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/game/TrajectoryAssistController.ts src/game/TrajectoryAssistController.test.ts
git commit -m "feat: trigger full assist bullet time by reachability"
```

## Task 3: Bullet-Time-Gated Receive Assist State

**Files:**
- Modify: `src/game/ReceiveAssistSystem.ts`
- Modify: `src/game/ReceiveAssistSystem.test.ts`
- Modify: `src/game/FullReceiveAssistIntegration.test.ts`
- Modify: `src/game/FullReceiveAssistIntegration.ts`

- [ ] **Step 1: Write failing receive-system tests**

In `src/game/ReceiveAssistSystem.test.ts`, replace the Ready and early-movement tests with these tests:

```ts
test('stays idle before bullet time even when a reachable candidate exists', () => {
  expect(createStartedSystem().update({
    enabled: true,
    bulletTimeActive: false,
    captureExtent: 0,
    player: { x: 0, z: 0 },
    candidates: [{ timeSeconds: 1.2, playerTarget: { x: 1, z: 0 } }]
  })).toEqual({
    phase: 'idle',
    lockedTarget: null,
    movementTarget: null,
    isUnreachable: false,
    requestTrajectoryAssist: false,
    manualAngleLimit: 0
  });
});

test('enters preparing only after bullet time is active', () => {
  expect(createStartedSystem().update({
    enabled: true,
    bulletTimeActive: true,
    captureExtent: 0,
    player: { x: 0, z: 0 },
    candidates: [{ timeSeconds: 1.2, playerTarget: { x: 1, z: 0 } }]
  })).toEqual({
    phase: 'preparing',
    lockedTarget: { x: 1, z: 0 },
    movementTarget: { x: 1, z: 0 },
    isUnreachable: false,
    requestTrajectoryAssist: false,
    manualAngleLimit: 0.12
  });
});

test('treats platform capture extent as reachable after bullet time starts', () => {
  expect(createStartedSystem().update({
    enabled: true,
    bulletTimeActive: true,
    captureExtent: 0.25,
    player: { x: 0, z: 0 },
    candidates: [{ timeSeconds: 0.5, playerTarget: { x: 2.7, z: 0 } }]
  })).toMatchObject({
    phase: 'preparing',
    isUnreachable: false
  });
});

test('does not expose a pre-bullet movement target through a temporary prediction gap', () => {
  const system = createStartedSystem();
  system.update({
    enabled: true,
    bulletTimeActive: false,
    captureExtent: 0,
    player: { x: 0, z: 0 },
    candidates: [{ timeSeconds: 0.7, playerTarget: { x: 1, z: 0 } }]
  });

  expect(system.update({
    enabled: true,
    bulletTimeActive: false,
    captureExtent: 0,
    player: { x: 0, z: 0 },
    candidates: [],
    deltaSeconds: 0.11
  })).toMatchObject({ phase: 'idle', lockedTarget: null, movementTarget: null });
});
```

Add `bulletTimeActive: true` and `captureExtent: 0` to the input object in tests
that expect `preparing`. Add `bulletTimeActive: false` and `captureExtent: 0` to
tests that expect idle before activation.

In `src/game/FullReceiveAssistIntegration.test.ts`, change the status mapping test:

```ts
test.each([
  [result({ phase: 'idle' }), null],
  [result({ phase: 'eligible' }), null],
  [result({ phase: 'preparing' }), 'Preparing'],
  [result({ phase: 'preparing', isUnreachable: true }), 'Unreachable']
])('maps receive state to its user-facing status', (output, expected) => {
  expect(getReceiveAssistStatus(output)).toBe(expected);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/game/ReceiveAssistSystem.test.ts src/game/FullReceiveAssistIntegration.test.ts`

Expected: FAIL because `bulletTimeActive` is not in the update input and old Ready semantics still exist.

- [ ] **Step 3: Implement the bullet-time gate**

In `src/game/ReceiveAssistSystem.ts`, add the new input field:

```ts
export interface ReceiveAssistUpdate {
  enabled: boolean;
  bulletTimeActive: boolean;
  captureExtent: number;
  player: CourtPosition;
  candidates: ReceiveAssistCandidate[];
  deltaSeconds?: number;
}
```

At the start of `update`, gate on bullet time:

```ts
if (
  !input.enabled
  || !input.bulletTimeActive
  || !this.ballActive
  || !this.isValidConfig()
  || !this.isValidInput(input)
) {
  this.reset();
  return { ...IDLE_RESULT };
}
```

Change `lockedResult` so it no longer returns `eligible` or requests trajectory assist:

```ts
private lockedResult(selected: SelectedCandidate): ReceiveAssistResult {
  const { target, reachable } = selected;

  return {
    phase: 'preparing',
    lockedTarget: { ...target },
    movementTarget: { ...selected.movementTarget },
    isUnreachable: !reachable,
    requestTrajectoryAssist: false,
    manualAngleLimit: FULL_ASSIST_MANUAL_ANGLE_LIMIT
  };
}
```

Keep `requestTrajectoryAssist` in the result for this task so existing scene code compiles until Task 6 removes the call path.

In `update`, pass the capture extent into candidate selection:

```ts
const selected = this.selectCandidate(input.player, input.candidates, input.captureExtent);
```

Change `selectCandidate` so its maximum reachable distance matches the mode-B
trigger:

```ts
private selectCandidate(
  player: CourtPosition,
  candidates: ReceiveAssistCandidate[],
  captureExtent: number
): SelectedCandidate {
  const normalized = candidates.map((candidate) => {
    const desiredTarget = { ...candidate.playerTarget };
    const target = this.clampToBounds(desiredTarget);
    const desiredDistance = distanceBetween(player, desiredTarget);
    const movementDistance = distanceBetween(player, target);
    const maximumDistance = this.config.maximumMoveSpeed * candidate.timeSeconds
      + captureExtent;
    const insideCourt = target.x === desiredTarget.x && target.z === desiredTarget.z;
    const reachable = insideCourt && desiredDistance <= maximumDistance;
    const movementTarget = movementDistance <= maximumDistance || movementDistance === 0
      ? { ...target }
      : {
        x: player.x + (target.x - player.x) * (maximumDistance / movementDistance),
        z: player.z + (target.z - player.z) * (maximumDistance / movementDistance)
      };
    return {
      candidate,
      target: desiredTarget,
      reachable,
      movementTarget
    };
  });
  const reachable = normalized.filter((candidate) => candidate.reachable);
  const candidatesToRank = reachable.length > 0 ? reachable : normalized;

  return candidatesToRank.reduce((best, candidate) => {
    const bestDistance = distanceBetween(player, best.target);
    const candidateDistance = distanceBetween(player, candidate.target);
    return candidateDistance < bestDistance
      || (candidateDistance === bestDistance && candidate.candidate.timeSeconds < best.candidate.timeSeconds)
      ? candidate
      : best;
  });
}
```

In `isValidInput`, include:

```ts
&& Number.isFinite(input.captureExtent)
&& input.captureExtent >= 0
```

In `src/game/FullReceiveAssistIntegration.ts`, change status mapping:

```ts
export const getReceiveAssistStatus = (
  result: ReceiveAssistResult
): ReceiveAssistStatus | null => {
  if (result.isUnreachable) {
    return 'Unreachable';
  }
  return result.phase === 'preparing' ? 'Preparing' : null;
};
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/game/ReceiveAssistSystem.test.ts src/game/FullReceiveAssistIntegration.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/game/ReceiveAssistSystem.ts src/game/ReceiveAssistSystem.test.ts src/game/FullReceiveAssistIntegration.ts src/game/FullReceiveAssistIntegration.test.ts
git commit -m "feat: gate receive assist on bullet time"
```

## Task 4: Full-Assist Pull And Tuning Parameters

**Files:**
- Modify: `src/game/FullReceiveAssistIntegration.ts`
- Modify: `src/game/FullReceiveAssistIntegration.test.ts`
- Modify: `src/debug/DebugPanel.ts`
- Modify: `src/debug/DebugPanel.test.ts`
- Modify: `src/types/contact.ts`

- [ ] **Step 1: Write failing pull and tuning tests**

Add these tests to `src/game/FullReceiveAssistIntegration.test.ts`:

```ts
test('nudges toward the receive target with no player input', () => {
  expect(moveWithReceiveAssistPull({
    player: { x: 0, z: 0 },
    movementDirection: { x: 0, z: 0 },
    target: { x: 4, z: 0 },
    moveSpeed: 4.4,
    pullStrength: 0.35,
    deltaSeconds: 0.5,
    courtBounds: bounds
  })).toEqual({ x: 0.77, z: 0 });
});

test('lets opposite player input fully overcome the full-assist pull', () => {
  const next = moveWithReceiveAssistPull({
    player: { x: 0, z: 0 },
    movementDirection: { x: -1, z: 0 },
    target: { x: 4, z: 0 },
    moveSpeed: 4.4,
    pullStrength: 0.35,
    deltaSeconds: 0.5,
    courtBounds: bounds
  });

  expect(next.x).toBeCloseTo(-2.2);
  expect(next.z).toBeCloseTo(0);
});

test('keeps aligned input inside the normal movement budget', () => {
  const next = moveWithReceiveAssistPull({
    player: { x: 0, z: 0 },
    movementDirection: { x: 1, z: 0 },
    target: { x: 4, z: 0 },
    moveSpeed: 4.4,
    pullStrength: 0.35,
    deltaSeconds: 0.5,
    courtBounds: bounds
  });

  expect(next.x).toBeCloseTo(2.2);
  expect(next.z).toBeCloseTo(0);
});
```

Add `moveWithReceiveAssistPull` to the import list.

In `src/debug/DebugPanel.test.ts`, extend the default params expectation:

```ts
fullAssistPullStrength: 0.35,
fullAssistMouseSensitivityScale: 0.6,
fullAssistResidualErrorScale: 0.65,
fullAssistManualCorrectionRange: 0.85,
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/game/FullReceiveAssistIntegration.test.ts src/debug/DebugPanel.test.ts`

Expected: FAIL because `moveWithReceiveAssistPull` and new tunables do not exist.

- [ ] **Step 3: Implement movement pull helper**

In `src/game/FullReceiveAssistIntegration.ts`, add:

```ts
export interface MoveWithReceiveAssistPullInput {
  player: CourtPosition;
  movementDirection: CourtPosition;
  target: CourtPosition;
  moveSpeed: number;
  pullStrength: number;
  deltaSeconds: number;
  courtBounds: CourtBounds;
}

const normalizeCourtDirection = (direction: CourtPosition): CourtPosition => {
  const length = Math.hypot(direction.x, direction.z);
  return length > Number.EPSILON
    ? { x: direction.x / length, z: direction.z / length }
    : { x: 0, z: 0 };
};

export const moveWithReceiveAssistPull = (
  input: MoveWithReceiveAssistPullInput
): CourtPosition => {
  if (
    !isFinitePosition(input.player)
    || !isFinitePosition(input.movementDirection)
    || !isFinitePosition(input.target)
    || !isValidBounds(input.courtBounds)
    || !Number.isFinite(input.moveSpeed)
    || input.moveSpeed < 0
    || !Number.isFinite(input.pullStrength)
    || input.pullStrength < 0
    || !Number.isFinite(input.deltaSeconds)
  ) {
    return { ...input.player };
  }

  const intent = normalizeCourtDirection(input.movementDirection);
  const targetDelta = {
    x: input.target.x - input.player.x,
    z: input.target.z - input.player.z
  };
  const assist = normalizeCourtDirection(targetDelta);
  const hasIntent = Math.hypot(intent.x, intent.z) > Number.EPSILON;
  const alignment = hasIntent ? intent.x * assist.x + intent.z * assist.z : 0;
  const pullScale = hasIntent ? Math.max(0, alignment) * input.pullStrength : input.pullStrength;
  const blended = normalizeCourtDirection({
    x: intent.x + assist.x * pullScale,
    z: intent.z + assist.z * pullScale
  });
  const speedScale = hasIntent ? 1 : Math.min(1, input.pullStrength);
  const step = input.moveSpeed * speedScale * Math.max(0, input.deltaSeconds);

  return clampToBounds({
    x: input.player.x + blended.x * step,
    z: input.player.z + blended.z * step
  }, input.courtBounds);
};
```

- [ ] **Step 4: Add tuning fields**

In `src/types/contact.ts`, extend `TunableParams`:

```ts
fullAssistPullStrength: number;
fullAssistMouseSensitivityScale: number;
fullAssistResidualErrorScale: number;
fullAssistManualCorrectionRange: number;
```

In `src/debug/DebugPanel.ts`, add defaults:

```ts
fullAssistPullStrength: 0.35,
fullAssistMouseSensitivityScale: 0.6,
fullAssistResidualErrorScale: 0.65,
fullAssistManualCorrectionRange: 0.85,
```

Add GUI controls after `slowMotionScale`:

```ts
this.gui.add(this.params, 'fullAssistPullStrength', 0, 1, 0.01).name('Full assist pull'),
this.gui.add(this.params, 'fullAssistMouseSensitivityScale', 0.2, 1, 0.01).name('Full assist mouse'),
this.gui.add(this.params, 'fullAssistResidualErrorScale', 0, 1.5, 0.01).name('Full assist error'),
this.gui.add(this.params, 'fullAssistManualCorrectionRange', 0, 1.5, 0.01).name('Full assist correction'),
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run src/game/FullReceiveAssistIntegration.test.ts src/debug/DebugPanel.test.ts`

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/game/FullReceiveAssistIntegration.ts src/game/FullReceiveAssistIntegration.test.ts src/debug/DebugPanel.ts src/debug/DebugPanel.test.ts src/types/contact.ts
git commit -m "feat: add full assist pull tuning"
```

## Task 5: Shared Good-Area Return Solver

**Files:**
- Modify: `src/game/returnVelocity.ts`
- Modify: `src/game/returnVelocity.test.ts`
- Modify: `src/game/FullReceiveAssistFlow.test.ts`

- [ ] **Step 1: Write failing return-solver tests**

In `src/game/returnVelocity.test.ts`, replace the zero-input target-centre test with:

```ts
test('keeps zero-input full assist legal and inside the Good-score area without forcing target centre', () => {
  const solution = solveAssistedReturnVelocity({
    origin: ORIGIN,
    target: TARGET,
    legalLanding: { minX: -4.38, maxX: 4.38, minZ: -3.88, maxZ: 4.88 },
    goodScoreRadius: 1.75,
    residual: { lateral: 1, depth: 0 },
    residualErrorScale: 0.65,
    manualCorrectionRange: 0.85,
    gravity: GRAVITY,
    linearDamping: DAMPING,
    ballRadius: BALL_RADIUS,
    horizontalAngle: 0,
    verticalAngle: 0
  });
  expect(solution).not.toBeNull();

  const landing = createGravityTrajectoryPredictor().predict({
    position: ORIGIN,
    velocity: solution!.velocity,
    radius: BALL_RADIUS,
    gravity: GRAVITY,
    linearDamping: DAMPING,
    sampleIntervalSeconds: 1 / 240,
    maxTimeSeconds: 2,
    maxSamples: 600
  }).groundLanding;

  expect(landing).toBeDefined();
  expect(Math.hypot(landing!.position.x - TARGET.x, landing!.position.z - TARGET.z))
    .toBeGreaterThan(0.35);
  expect(Math.hypot(landing!.position.x - TARGET.x, landing!.position.z - TARGET.z))
    .toBeLessThanOrEqual(1.75);
});

test('manual adjustment can correct residual return error toward target centre', () => {
  const base = solveAssistedReturnVelocity({
    origin: ORIGIN,
    target: TARGET,
    legalLanding: { minX: -4.38, maxX: 4.38, minZ: -3.88, maxZ: 4.88 },
    goodScoreRadius: 1.75,
    residual: { lateral: 1, depth: 0 },
    residualErrorScale: 0.65,
    manualCorrectionRange: 0.85,
    gravity: GRAVITY,
    linearDamping: DAMPING,
    ballRadius: BALL_RADIUS,
    horizontalAngle: 0,
    verticalAngle: 0
  });
  const corrected = solveAssistedReturnVelocity({
    origin: ORIGIN,
    target: TARGET,
    legalLanding: { minX: -4.38, maxX: 4.38, minZ: -3.88, maxZ: 4.88 },
    goodScoreRadius: 1.75,
    residual: { lateral: 1, depth: 0 },
    residualErrorScale: 0.65,
    manualCorrectionRange: 0.85,
    gravity: GRAVITY,
    linearDamping: DAMPING,
    ballRadius: BALL_RADIUS,
    horizontalAngle: 0.12,
    verticalAngle: 0
  });

  expect(base).not.toBeNull();
  expect(corrected).not.toBeNull();
  expect(Math.hypot(corrected!.landing.x - TARGET.x, corrected!.landing.z - TARGET.z))
    .toBeLessThan(Math.hypot(base!.landing.x - TARGET.x, base!.landing.z - TARGET.z));
});
```

Add `solveAssistedReturnVelocity` to the import list.

In `src/game/FullReceiveAssistFlow.test.ts`, replace the final `0.15 m` centre assertion with:

```ts
const targetDistance = Math.hypot(
  landing!.position.x - passingTrainingConfig.defaultTarget.x,
  landing!.position.z - passingTrainingConfig.defaultTarget.z
);
expect(targetDistance).toBeLessThanOrEqual(passingTrainingConfig.landing.goodScoreDistance);
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/game/returnVelocity.test.ts src/game/FullReceiveAssistFlow.test.ts`

Expected: FAIL because `solveAssistedReturnVelocity` does not exist and the old solver still aims at centre.

- [ ] **Step 3: Implement the assisted return solver**

In `src/game/returnVelocity.ts`, add these types:

```ts
export interface LandingBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface AssistedReturnVelocityInput extends TargetedReceiveVelocityInput {
  legalLanding: LandingBounds;
  goodScoreRadius: number;
  residual: { lateral: number; depth: number };
  residualErrorScale: number;
  manualCorrectionRange: number;
}

export interface AssistedReturnSolution {
  velocity: Vector3;
  landing: { x: number; z: number };
  requestedLanding: { x: number; z: number };
}
```

Add finite validation helpers:

```ts
const isFiniteBounds = (bounds: LandingBounds): boolean => (
  Number.isFinite(bounds.minX)
  && Number.isFinite(bounds.maxX)
  && Number.isFinite(bounds.minZ)
  && Number.isFinite(bounds.maxZ)
  && bounds.minX <= bounds.maxX
  && bounds.minZ <= bounds.maxZ
);

const clampLanding = (point: { x: number; z: number }, bounds: LandingBounds): { x: number; z: number } => ({
  x: clamp(point.x, bounds.minX, bounds.maxX),
  z: clamp(point.z, bounds.minZ, bounds.maxZ)
});

const clipToGoodLegalLanding = (
  requested: { x: number; z: number },
  target: { x: number; z: number },
  bounds: LandingBounds,
  goodScoreRadius: number
): { x: number; z: number } => {
  const legal = clampLanding(requested, bounds);
  const deltaX = legal.x - target.x;
  const deltaZ = legal.z - target.z;
  const distance = Math.hypot(deltaX, deltaZ);
  if (distance <= goodScoreRadius || distance <= Number.EPSILON) {
    return legal;
  }

  return clampLanding({
    x: target.x + deltaX / distance * goodScoreRadius,
    z: target.z + deltaZ / distance * goodScoreRadius
  }, bounds);
};
```

Add the solver:

```ts
export const solveAssistedReturnVelocity = (
  input: AssistedReturnVelocityInput
): AssistedReturnSolution | null => {
  if (
    !isFinitePoint(input.origin)
    || !Number.isFinite(input.origin.y)
    || !isFinitePoint(input.target)
    || !isFiniteBounds(input.legalLanding)
    || !Number.isFinite(input.goodScoreRadius)
    || input.goodScoreRadius < 0
    || !Number.isFinite(input.residual.lateral)
    || !Number.isFinite(input.residual.depth)
    || !Number.isFinite(input.residualErrorScale)
    || input.residualErrorScale < 0
    || !Number.isFinite(input.manualCorrectionRange)
    || input.manualCorrectionRange < 0
  ) {
    return null;
  }

  const baseDeltaX = input.target.x - input.origin.x;
  const baseDeltaZ = input.target.z - input.origin.z;
  const baseDistance = Math.hypot(baseDeltaX, baseDeltaZ);
  const forwardX = baseDistance > Number.EPSILON ? baseDeltaX / baseDistance : 0;
  const forwardZ = baseDistance > Number.EPSILON ? baseDeltaZ / baseDistance : -1;
  const rightX = -forwardZ;
  const rightZ = forwardX;
  const horizontalScale = clamp(input.horizontalAngle / FULL_ASSIST_MANUAL_ANGLE_LIMIT, -1, 1);
  const verticalScale = clamp(input.verticalAngle / FULL_ASSIST_MANUAL_ANGLE_LIMIT, -1, 1);
  const lateralOffset = input.residual.lateral * input.residualErrorScale
    - horizontalScale * input.manualCorrectionRange;
  const depthOffset = input.residual.depth * input.residualErrorScale
    + verticalScale * input.manualCorrectionRange;
  const requestedLanding = {
    x: input.target.x + rightX * lateralOffset + forwardX * depthOffset,
    z: input.target.z + rightZ * lateralOffset + forwardZ * depthOffset
  };
  const landing = clipToGoodLegalLanding(
    requestedLanding,
    input.target,
    input.legalLanding,
    input.goodScoreRadius
  );
  const velocity = createTargetedReceiveVelocity({
    ...input,
    target: landing,
    horizontalAngle: 0,
    verticalAngle: 0
  });

  return velocity === null ? null : { velocity, landing, requestedLanding };
};
```

Keep `createTargetedReceiveVelocity` as the low-level ballistic solver so existing call sites can migrate one at a time.

- [ ] **Step 4: Update the flow test to call the new solver**

In `src/game/FullReceiveAssistFlow.test.ts`, replace `createTargetedReceiveVelocity` with:

```ts
const targetSolution = solveAssistedReturnVelocity({
  origin: assistedOrigin,
  target: passingTrainingConfig.defaultTarget,
  legalLanding: passingTrainingConfig.legalLanding,
  goodScoreRadius: passingTrainingConfig.landing.goodScoreDistance,
  residual: { lateral: 0, depth: 0 },
  residualErrorScale: 0.65,
  manualCorrectionRange: 0.85,
  gravity: GRAVITY,
  linearDamping: DAMPING,
  ballRadius: BALL_RADIUS,
  horizontalAngle: 0,
  verticalAngle: 0
});
expect(targetSolution).not.toBeNull();
```

Pass `targetSolution!.velocity` as `assistedTargetVelocity`.

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run src/game/returnVelocity.test.ts src/game/FullReceiveAssistFlow.test.ts`

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/game/returnVelocity.ts src/game/returnVelocity.test.ts src/game/FullReceiveAssistFlow.test.ts
git commit -m "feat: solve full assist returns inside good area"
```

## Task 6: Scene Integration

**Files:**
- Modify: `src/app/SceneApp.ts`
- Modify: `src/game/TrajectoryAssistController.ts`
- Modify: `src/game/TrajectoryAssistController.test.ts`
- Modify: `src/game/FullReceiveAssistIntegration.ts`
- Modify: `src/game/FullReceiveAssistIntegration.test.ts`

- [ ] **Step 1: Write focused integration-helper tests**

Add this residual helper test to `src/game/FullReceiveAssistIntegration.test.ts`:

```ts
test('converts platform contact offset into target-relative residual error', () => {
  expect(createFullAssistResidualFromContact({ x: 0.5, y: -0.25 })).toEqual({
    lateral: 0.5,
    depth: -0.25
  });
  expect(createFullAssistResidualFromContact(null)).toEqual({ lateral: 0, depth: 0 });
});
```

Add `createFullAssistResidualFromContact` to the import list.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/game/FullReceiveAssistIntegration.test.ts src/game/TrajectoryAssistController.test.ts`

Expected: FAIL because `createFullAssistResidualFromContact` does not exist.

- [ ] **Step 3: Add residual helper**

In `src/game/FullReceiveAssistIntegration.ts`, import the contact type:

```ts
import type { NormalizedContact } from './TrainingAssessment';
```

Add:

```ts
export const createFullAssistResidualFromContact = (
  contact: NormalizedContact | null
): { lateral: number; depth: number } => ({
  lateral: contact?.x ?? 0,
  depth: contact?.y ?? 0
});
```

- [ ] **Step 4: Replace the full-assist activation wiring in SceneApp**

In `src/app/SceneApp.ts`, update imports:

```ts
import {
  adaptFullReceiveAssistCandidate,
  createFullAssistResidualFromContact,
  createVelocityBearingSamples,
  getFullReceiveAssistPredictionHorizon,
  getPlatformGroundCaptureExtent,
  getReceiveAssistStatus,
  isFullReceiveCollisionAssistActive,
  lockFullReceiveContactPoint,
  moveWithReceiveAssistPull,
  resolveFullReceiveAssistPlayerTarget,
  type AdaptedFullReceiveAssistCandidate
} from '../game/FullReceiveAssistIntegration';
```

Import the new solver:

```ts
import {
  createReceiveTargetVelocity,
  solveAssistedReturnVelocity,
  type AssistedReturnSolution
} from '../game/returnVelocity';
```

In the active-ball prediction block, replace:

```ts
this.trajectoryAssist.update(prediction, this.arms.getSurface().origin);
fullAssistResult = this.receiveAssistSystem.update({
  enabled: this.fullAssistEnabled,
  player: { x: this.camera.position.x, z: this.camera.position.z },
  candidates: this.createFullAssistCandidates(prediction),
  deltaSeconds: wallDeltaSeconds
});
```

with:

```ts
const fullAssistCandidates = this.createFullAssistCandidates(prediction);
const captureExtent = this.fullAssistEnabled
  ? getPlatformGroundCaptureExtent(
    this.createFullAssistSurfaceSnapshot(),
    this.ball.radius
  ) ?? 0
  : 0;
if (this.fullAssistEnabled) {
  this.trajectoryAssist.updateReachableCandidates({
    player: { x: this.camera.position.x, z: this.camera.position.z },
    candidates: fullAssistCandidates,
    maximumMoveSpeed: FULL_ASSIST_MAX_MOVE_SPEED,
    captureExtent
  });
} else {
  this.trajectoryAssist.update(prediction, this.arms.getSurface().origin);
}
fullAssistResult = this.receiveAssistSystem.update({
  enabled: this.fullAssistEnabled,
  bulletTimeActive: this.trajectoryAssist.isActive,
  captureExtent,
  player: { x: this.camera.position.x, z: this.camera.position.z },
  candidates: fullAssistCandidates,
  deltaSeconds: wallDeltaSeconds
});
```

Delete this activation shortcut:

```ts
if (fullAssistResult.requestTrajectoryAssist) {
  this.trajectoryAssist.requestPreparation();
}
```

After the scene no longer calls it, remove the `requestPreparation()` method from
`src/game/TrajectoryAssistController.ts` and delete the four
`src/game/TrajectoryAssistController.test.ts` tests that call it. This is where the
old full-assist activation shortcut leaves the source tree.

- [ ] **Step 5: Replace full-assist movement with slowed WASD plus pull**

Add this helper to `SceneApp` near `moveCamera`:

```ts
private resolveMovementDirection(movement: Vector3): Vector3 {
  const forward = new Vector3();
  this.camera.getWorldDirection(forward);
  forward.y = 0;
  safeNormalize(forward, createPlayerForward());

  const right = new Vector3().crossVectors(forward, new Vector3(0, 1, 0)).normalize();
  const direction = new Vector3()
    .addScaledVector(right, movement.x)
    .addScaledVector(forward, -movement.z);

  if (direction.lengthSq() > 0) {
    direction.normalize();
  }
  return direction;
}
```

Replace `moveCameraToFullAssistTarget` with:

```ts
private moveCameraWithFullAssistPull(
  movement: Vector3,
  result: ReceiveAssistResult,
  deltaSeconds: number
): void {
  if (result.movementTarget === null) {
    this.moveCamera(movement, deltaSeconds);
    return;
  }
  const platformOriginOffset = FULL_ASSIST_LOCAL_ORIGIN.clone()
    .applyQuaternion(this.camera.quaternion);
  const compensatedTarget = !result.isUnreachable && this.fullAssistContactPoint !== null
    ? resolveFullReceiveAssistPlayerTarget(
      {
        x: this.fullAssistContactPoint.x,
        y: this.fullAssistContactPoint.y,
        z: this.fullAssistContactPoint.z
      },
      { x: platformOriginOffset.x, z: platformOriginOffset.z },
      NEAR_COURT_BOUNDS
    )
    : null;
  const direction = this.resolveMovementDirection(movement);
  const next = moveWithReceiveAssistPull({
    player: { x: this.camera.position.x, z: this.camera.position.z },
    movementDirection: { x: direction.x, z: direction.z },
    target: compensatedTarget ?? result.movementTarget,
    moveSpeed: MOVE_SPEED,
    pullStrength: this.debugPanel.params.fullAssistPullStrength,
    deltaSeconds,
    courtBounds: NEAR_COURT_BOUNDS
  });
  this.camera.position.set(next.x, CAMERA_HEIGHT, next.z);
}
```

In `update`, replace:

```ts
if (fullAssistMoving && fullAssistResult !== null) {
  this.moveCameraToFullAssistTarget(fullAssistResult, simulationDeltaSeconds);
}
```

with:

```ts
if (fullAssistPreparing && fullAssistResult !== null) {
  this.moveCameraWithFullAssistPull(input.movement, fullAssistResult, simulationDeltaSeconds);
}
```

Replace:

```ts
if (!fullAssistMoving) {
  this.moveCamera(input.movement, wallDeltaSeconds);
}
```

with:

```ts
if (!fullAssistPreparing) {
  this.moveCamera(input.movement, wallDeltaSeconds);
}
```

- [ ] **Step 6: Reduce full-assist mouse sensitivity and remove early camera orientation**

In the full-assist preparing manual-control block, replace:

```ts
{ sensitivity: PLATFORM_LOOK_SENSITIVITY, maxAngle: fullAssistResult.manualAngleLimit }
```

with:

```ts
{
  sensitivity: PLATFORM_LOOK_SENSITIVITY * this.debugPanel.params.fullAssistMouseSensitivityScale,
  maxAngle: fullAssistResult.manualAngleLimit
}
```

In `toggleFullAssist`, remove the branch that calls `applyFullAssistCameraOrientation()` when a ball is active.

In `startFullReceiveAssistForBall`, remove the call to `applyFullAssistCameraOrientation()`.

Delete `applyFullAssistCameraOrientation()` and the unused `FULL_ASSIST_CAMERA_PITCH` and `FULL_ASSIST_CAMERA_YAW` constants.

- [ ] **Step 7: Share assisted return solving between preview and collision**

Add this method to `SceneApp`:

```ts
private createFullAssistReturnSolution(
  origin: { x: number; y: number; z: number },
  contact: NormalizedContact | null
): AssistedReturnSolution | null {
  return solveAssistedReturnVelocity({
    origin,
    target: this.targetSelection.target,
    legalLanding: passingTrainingConfig.legalLanding,
    goodScoreRadius: passingTrainingConfig.landing.goodScoreDistance,
    residual: createFullAssistResidualFromContact(contact),
    residualErrorScale: this.debugPanel.params.fullAssistResidualErrorScale,
    manualCorrectionRange: this.debugPanel.params.fullAssistManualCorrectionRange,
    gravity: this.debugPanel.params.gravity,
    linearDamping: this.debugPanel.params.linearDamping,
    ballRadius: this.ball.radius,
    horizontalAngle: this.manualReceiveControl.horizontalAngle,
    verticalAngle: this.manualReceiveControl.verticalAngle
  });
}
```

Replace `createFullAssistTargetVelocity` with:

```ts
private createFullAssistTargetVelocity(
  originOverride?: { x: number; y: number; z: number },
  contactOverride: NormalizedContact | null = null
): Vector3 | null {
  const surface = this.arms.getSurface();
  const origin = originOverride ?? surface.origin.clone()
    .addScaledVector(surface.normal, this.ball.radius);
  return this.createFullAssistReturnSolution(origin, contactOverride)
    ?.velocity ?? null;
}
```

In `updateReturnPreview`, keep using `findPredictedSurfacePlaneCrossing` against the current surface. The full-assist branch should call:

```ts
const previewContact = this.normalizePlatformContact(
  new Vector3(contact.contactPoint.x, contact.contactPoint.y, contact.contactPoint.z),
  surface
);
const targetVelocity = this.createFullAssistTargetVelocity(contact.centerPosition, previewContact);
```

In `resolveCollision`, compute the current frame's predicted platform contact before
the formal collision resolve. This gives the real collision path the same contact
residual shape that the preview path uses:

```ts
const surface = this.arms.getSurface();
const fullAssistPredictedContact = fullAssistCollisionActive
  ? findPredictedSurfacePlaneCrossing(
    [
      {
        timeSeconds: 0,
        position: {
          x: this.ball.previousPosition.x,
          y: this.ball.previousPosition.y,
          z: this.ball.previousPosition.z
        },
        velocity: {
          x: this.ball.velocity.x,
          y: this.ball.velocity.y,
          z: this.ball.velocity.z
        }
      },
      {
        timeSeconds: 1,
        position: {
          x: this.ball.position.x,
          y: this.ball.position.y,
          z: this.ball.position.z
        },
        velocity: {
          x: this.ball.velocity.x,
          y: this.ball.velocity.y,
          z: this.ball.velocity.z
        }
      }
    ],
    this.toPredictedSurfaceSnapshot(surface),
    this.ball.radius
  )
  : null;
const fullAssistPredictedContactPoint = fullAssistPredictedContact === null
  ? null
  : new Vector3(
    fullAssistPredictedContact.contactPoint.x,
    fullAssistPredictedContact.contactPoint.y,
    fullAssistPredictedContact.contactPoint.z
  );
const fullAssistPredictedContactNormal = this.normalizePlatformContact(
  fullAssistPredictedContactPoint,
  surface
);
const fullAssistTargetVelocity = fullAssistPredictedContact !== null
  ? this.createFullAssistTargetVelocity(
    fullAssistPredictedContact.centerPosition,
    fullAssistPredictedContactNormal
  )
  : null;
const useFullAssistCorrection = fullAssistCollisionActive && fullAssistTargetVelocity !== null;
const assistedTargetVelocity = fullAssistTargetVelocity
  ?? (receiveAssistActive && !fullAssistCollisionActive
    ? createReceiveTargetVelocity(
      this.platformControl,
      Math.max(1, this.ball.speed) * this.debugPanel.params.bounceStrength
    )
    : this.createAssistedTargetVelocity());
```

Use `surface` in the later `resolveBallSurfaceCollision` call so this method does
not call `this.arms.getSurface()` twice with two different snapshots. Use
`useFullAssistCorrection` in the collision params condition.

After `const result = resolveBallSurfaceCollision(...)`, add this guard so a failed
pre-contact prediction cannot create a full-assist hit:

```ts
if (!result.hit) {
  return;
}
if (fullAssistCollisionActive && fullAssistPredictedContact === null) {
  return;
}
```

- [ ] **Step 8: Run focused tests**

Run: `npx vitest run src/game/FullReceiveAssistIntegration.test.ts src/game/TrajectoryAssistController.test.ts src/game/ReceiveAssistSystem.test.ts src/game/returnVelocity.test.ts`

Expected: PASS.

- [ ] **Step 9: Run TypeScript build**

Run: `npm run build`

Expected: PASS with TypeScript compilation and Vite production build succeeding.

- [ ] **Step 10: Commit**

```bash
git add src/app/SceneApp.ts src/game/TrajectoryAssistController.ts src/game/TrajectoryAssistController.test.ts src/game/FullReceiveAssistIntegration.ts src/game/FullReceiveAssistIntegration.test.ts
git commit -m "feat: integrate bullet-time full assist control"
```

## Task 7: Full Flow Contract And Final Verification

**Files:**
- Modify: `src/game/FullReceiveAssistFlow.test.ts`
- Inspect: `src/app/SceneApp.ts`
- Inspect: `src/game/TrajectoryAssistController.ts`
- Inspect: `src/game/ReceiveAssistSystem.ts`
- Inspect: `src/game/returnVelocity.ts`

- [ ] **Step 1: Add flow coverage for residual error and manual correction**

In `src/game/FullReceiveAssistFlow.test.ts`, add this test after the preset loop:

```ts
test('residual return error is visible and manual adjustment can improve it', () => {
  const origin = { x: 0, y: 1.35, z: 0 };
  const target = passingTrainingConfig.defaultTarget;
  const base = solveAssistedReturnVelocity({
    origin,
    target,
    legalLanding: passingTrainingConfig.legalLanding,
    goodScoreRadius: passingTrainingConfig.landing.goodScoreDistance,
    residual: { lateral: 1, depth: 0 },
    residualErrorScale: 0.65,
    manualCorrectionRange: 0.85,
    gravity: GRAVITY,
    linearDamping: DAMPING,
    ballRadius: BALL_RADIUS,
    horizontalAngle: 0,
    verticalAngle: 0
  });
  const corrected = solveAssistedReturnVelocity({
    origin,
    target,
    legalLanding: passingTrainingConfig.legalLanding,
    goodScoreRadius: passingTrainingConfig.landing.goodScoreDistance,
    residual: { lateral: 1, depth: 0 },
    residualErrorScale: 0.65,
    manualCorrectionRange: 0.85,
    gravity: GRAVITY,
    linearDamping: DAMPING,
    ballRadius: BALL_RADIUS,
    horizontalAngle: 0.12,
    verticalAngle: 0
  });

  expect(base).not.toBeNull();
  expect(corrected).not.toBeNull();
  expect(Math.hypot(base!.landing.x - target.x, base!.landing.z - target.z))
    .toBeGreaterThan(0.35);
  expect(Math.hypot(corrected!.landing.x - target.x, corrected!.landing.z - target.z))
    .toBeLessThan(Math.hypot(base!.landing.x - target.x, base!.landing.z - target.z));
});
```

Ensure `solveAssistedReturnVelocity` is imported from `./returnVelocity`.

- [ ] **Step 2: Run the flow test**

Run: `npx vitest run src/game/FullReceiveAssistFlow.test.ts`

Expected: PASS.

- [ ] **Step 3: Run the full unit suite**

Run: `npm test`

Expected: PASS for all Vitest files.

- [ ] **Step 4: Run production build**

Run: `npm run build`

Expected: PASS.

- [ ] **Step 5: Manual browser validation**

Run: `npm run dev -- --port 5173`

Expected: Vite prints a local URL on `127.0.0.1:5173`.

Open the app and validate:

- With Full assist ON and Slow motion ON, serve a ball and move freely before bullet time starts.
- Confirm arms do not raise before bullet time.
- Confirm bullet time starts when the predicted receive is theoretically reachable, not only when the ball enters the old tray-radius trigger.
- During bullet time, WASD movement is visibly slower in world metres per wall-clock second.
- During bullet time, mouse/platform adjustment feels reduced to about `60%`.
- Opposite WASD can move away from the assist target.
- The existing outgoing return guide remains visible when the current platform can produce a predicted contact.
- No incoming-ball guide appears.
- Full-assist returns land legally and inside the Good-score region, but off-centre contact does not always land exactly on target centre.

- [ ] **Step 6: Inspect for removed old activation path**

Run: `rg -n "requestPreparation|Ready|FULL_ASSIST_CAMERA_PITCH|FULL_ASSIST_CAMERA_YAW" src`

Expected: no `requestPreparation` or full-assist camera constants remain. `Ready` may remain only in historical docs outside `src`.

- [ ] **Step 7: Commit final verification adjustments**

If Task 7 changed only tests:

```bash
git add src/game/FullReceiveAssistFlow.test.ts
git commit -m "test: cover bullet-time full assist flow"
```

If manual validation forced small fixes, include the exact touched source files in the same commit:

```bash
git add src/game/FullReceiveAssistFlow.test.ts src/app/SceneApp.ts src/game/returnVelocity.ts src/game/FullReceiveAssistIntegration.ts
git commit -m "test: cover bullet-time full assist flow"
```

## Self-Review Checklist

- Spec coverage: Tasks 1 and 2 implement mode-B reachability and platform capture; Task 3 removes pre-bullet assist ownership; Task 4 slows and bounds movement/mouse assistance; Task 5 implements legal Good-area returns with residual error; Task 6 wires preview/collision and removes early activation; Task 7 verifies the full flow.
- No source task asks for fabricated hits, teleportation, incoming-ball guides, mouse translation, target-centre auto-aim, or assist score penalties.
- Incremental verification commands are exact and scoped; final verification runs both `npm test` and `npm run build`.
