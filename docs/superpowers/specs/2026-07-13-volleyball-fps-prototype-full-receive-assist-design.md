# Full Receive Assist System Design

## Goal

Provide an optional full-assist receive mode that can recover every configured serve
without teleporting or bypassing physical platform contact. The mode locks a stable
world contact early, moves the player to the centered receiving position at finite
speed, uses a repeatable camera/platform pose, and returns the ball toward the active
training target.

## Current Behaviour — 2026-07-14

- Full assist is off by default and is controlled by the existing accessible toggle.
- A descending candidate is locked as soon as it enters the full-assist prediction
  window, currently at least `1.5 s`. The complete Ready interval is available for
  movement; `0.6 s` is only the transition to arms-up preparation, slow motion, guide,
  and bounded manual adjustment.
- The camera uses the canonical first-person orientation (`pitch = 0`, `yaw = 0`) for
  full assist. It does not inherit an extreme player look angle or continuously turn
  while moving, so the locked platform offset and ground destination remain stable.
- The player moves toward one locked, court-bounded ground target at no more than
  `5 m/s`. Reachable targets finish at the centered platform position. Unreachable
  targets retain truthful feedback and use the nearest reachable bounded endpoint.
- During preparation the arms rise automatically and use the standard bump pose.
  Mouse movement is limited to `0.12 rad` in each axis and changes only the requested
  return landing offset.
- A zero-input full-assist contact solves a damped ballistic velocity to the current
  `TargetSelectionController` target. Horizontal and vertical manual angles produce
  small target-relative lateral/depth offsets instead of a fixed world-space return.
- Full assist uses collision correction `1`, while semi-assisted play keeps the
  configurable blended correction. Physical plane crossing, platform bounds,
  collision cooldown, floor landing, and assessment remain authoritative.
- While full assist prepares, the landing guide uses the same target-aware outgoing
  velocity as the real collision. Semi-assisted preview continues to show the pure
  reflected return.

## Lifecycle and State

`ReceiveAssistSystem` is a pure state owner and has three public phases:

```text
startBall -> idle
  -> eligible  (candidate locked; automatic finite-speed movement begins)
  -> preparing (remaining time <= 0.6 s; movement continues and arms/slowmo activate)
contact | floor | stop | target selection | endBall -> idle
```

The system receives plain player/candidate values and an optional frame delta. It
returns:

- the current phase;
- the stable desired lock and movement endpoint;
- reachability feedback;
- whether trajectory preparation is requested;
- the permitted manual adjustment angle.

When a current prediction temporarily has no candidate, the retained lock counts down
using the supplied frame delta. When a current candidate is available, only its time
is refreshed; its changing position cannot replace the locked world destination.

`startBall()` opens one receive lifecycle. Actual platform contact calls `endBall()`
even though the returned ball remains active, so the return cannot be misclassified as
a second incoming receive.

## Best Receiving Point

The adapter finds the first descending crossing at the standard platform origin's
world height. It derives the player ground target that puts the platform origin under
that world contact, rather than translating an arbitrary crossing of the platform's
old infinite plane.

The desired point is retained for honest reachability classification. Only the
movement endpoint is clamped to the near court. Candidate selection prefers reachable
points, then the shortest player distance, with earlier contact as the tie-breaker.
The current single-ball predictor supplies one candidate, but the pure system supports
multiple candidates.

The world contact and compensated player target are latched once. Full assist then
moves in a straight, stable path; it no longer recomputes a different destination from
camera yaw on every frame.

## Target-Aware Return

`createTargetedReceiveVelocity` receives the predicted/actual ball-centre origin, the
active ground target, gravity, damping, ball radius, and bounded manual angles. It
chooses a flight time from horizontal distance and solves the damped ballistic
velocity so the ball centre first reaches ground at `y = ballRadius` over the requested
target.

Zero manual input lands at target centre. Manual input shifts the landing request by
up to `0.85 m` in target-relative lateral/depth directions. Invalid numeric or physics
inputs return `null`, allowing the scene to fall back safely.

## Integration Rules

- Full-assist prediction samples are never coarser than `1/60 s`, even if the debug
  sample interval is increased.
- Automatic movement begins in both `eligible` and `preparing`; free movement and free
  look are suppressed while a lock owns movement.
- Slow motion, arms-up pose, landing guide, and manual micro-adjustment begin only in
  `preparing`.
- The collision resolver still must report a real platform hit. A full-assist hit uses
  the target-aware velocity with correction `1`; a miss receives no fabricated score.
- Turning full assist off, stopping the ball, entering target selection, floor landing,
  and successful contact clear the lock, pose, status, and guide lifecycle.
- Existing semi-assisted receiving remains unchanged while full assist is off.

## UI Feedback

- `Ready`: a candidate is locked and the player is already moving toward it.
- `Preparing`: the final `0.6 s` preparation window is active.
- `Unreachable`: the desired point is outside bounds or cannot be covered in time;
  this label overrides the phase label.

No additional receiving-area marker is rendered. The outgoing landing guide is the
visible confirmation of the target-aware return.

## Verification Contract

- Unit tests cover early locking, movement during Ready, lock stability, temporary
  prediction gaps, reachability, bounded movement, lifecycle resets, and numeric
  validation.
- A finite-speed functional test covers a `4 m` move that was impossible in the old
  `0.6 s`-only window but is reachable from the `1.2 s` Ready window.
- Return-velocity tests continue the real gravity/damping predictor to ground, assert
  target-centre accuracy, and verify target-relative manual directions.
- The six-preset flow contract predicts the incoming serve, centers the platform,
  resolves the real collision, continues the returned ball to ground, and asserts a
  legal landing within `0.15 m` of the active target at production prediction and
  maximum frame-step intervals.
- In-app browser checks cover Standard, Left, Right, Short, Deep, High, and Random.
  Every case must register a platform hit and a `100` landing-position component.

## Non-Goals

- No teleportation or direct conversion of a predicted contact into a hit.
- No player-relative serving.
- No per-frame relocking or camera-driven moving destination.
- No target-aware auto-aim in semi-assisted/manual receiving.
