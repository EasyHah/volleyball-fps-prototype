# Volleyball FPS Prototype Bullet-Time Full Assist Redesign

Date: 2026-07-14

## Goal

Redesign full receive assist so it trains player prediction instead of replacing it.
Full assist must activate only after bullet time activates, preserve free player
pre-positioning before bullet time, and keep the final receive adjustment meaningful.
The system should make a legal, high-scoring return more likely without snapping the
player to the exact predicted destination or auto-aiming the target centre.

## Confirmed Decisions

- Full assist activates only when bullet time activates.
- Bullet time uses trigger mode B: a predicted receive becomes eligible when the
  future contact is theoretically reachable during the remaining simulated flight
  time:

  ```text
  normal player move speed * remaining flight time + real platform capture extent
  ```

- Bullet time must not increase world-space reach. The ball, WASD movement, and
  assist pull all use the same `slowMotionScale`, currently `0.35`.
- Before bullet time, the player keeps full normal WASD movement. Full assist does
  not auto-move the player and does not raise the arms early.
- During bullet time, arms raise automatically, WASD remains the only player-plane
  movement, and a mild pull nudges the player toward the locked receive. Player
  input wins over the pull.
- Mouse remains view, platform, and return-adjustment input only. It never translates
  the player. During bullet time its sensitivity is reduced to about `60%` for
  finer platform and aim adjustment.
- Preserve the existing predicted post-contact return trajectory guide. The guide
  should be refreshed from the current actual player/platform state during bullet
  time. Do not add an incoming-ball trajectory guide.
- Return assistance guarantees a legal landing and biases the result into the
  target's Good-score area, but it does not auto-aim the target centre.
- There is no explicit score penalty for using full assist. Existing landing,
  speed, descent, and contact-centredness scoring remain authoritative.

## Current Behaviour To Replace

The existing full-assist flow locks candidates early, enters a `Ready` phase, starts
finite-speed automatic movement before slow motion, then requests trajectory
preparation when the lock reaches the final preparation window. This is useful for
accessibility, but it consumes the player's pre-judgement movement and can make the
receive feel predetermined.

The redesign keeps the accessibility responsibility inside the full-assist module,
but moves its activation boundary later: bullet time is the gate. The trajectory
assist controller decides when the ball is reachable enough to slow down; full assist
then helps only with the last receive adjustment.

## Architecture

### Trajectory Assist Controller

`TrajectoryAssistController` becomes the only source of bullet-time activation. It
should replace the current fixed tray-radius trigger with the mode-B reachable
trigger while full assist is enabled.

For every predicted descending contact candidate, the controller compares the
player's current ground position to the compensated receive position. Eligibility is
true when the distance can be covered by normal movement over the candidate's
remaining simulated time plus the real capture extent of the platform. Segment
interpolation should still be used so eligibility is not dependent on coarse sample
spacing.

`requestPreparation()` must no longer be the way full assist turns on bullet time.
It can be removed or retained only for non-full-assist legacy callers, but the full
assist path must not call it as an activation shortcut.

### Receive Assist System

`ReceiveAssistSystem` should remain a pure state owner, but its responsibility
changes:

- It no longer owns a pre-bullet-time `eligible` movement phase.
- It receives the current bullet-time active state as an input gate.
- When bullet time is inactive, it returns idle and has no movement target.
- When bullet time is active and a reachable contact exists, it enters
  `preparing`, raises arms through the existing pose path, and exposes a best-effort
  receive target for mild pull.
- When bullet time is active but no physical current-platform contact can be
  predicted, it reports unavailable/unreachable feedback and does not fabricate a
  receive.

The locked receive should be stable enough that the assist does not flicker between
destinations, but it is not a hard destination. The actual platform contact remains
the collision resolver's real contact.

### Scene Integration

`SceneApp.update` should use this order:

1. Predict the active ball trajectory.
2. Evaluate bullet-time eligibility from mode-B reachability.
3. Compute `simulationDeltaSeconds = wallDeltaSeconds * effectiveTimeScale`.
4. Update full assist with the bullet-time active flag.
5. Apply player WASD movement using `simulationDeltaSeconds` while bullet time is
   active, so slowed play gives more wall-clock precision but no extra world reach.
6. Apply mild assist pull using the same scaled delta.
7. Update arms, collision, ball physics, scoring, and return preview from the same
   slowed simulation clock.

Pointer lock exit, stop ball, target selection, platform contact, floor landing, and
new serve still clear bullet time, full-assist state, guide state, and any locked
receive contact.

## Movement And Player Freedom

Before bullet time, the player has complete responsibility for reading the serve and
pre-positioning. This is the main training freedom.

During bullet time, full assist is intentionally weak:

- No input: the assist can pull the player toward the locked receive, but only as a
  nudge over time.
- Input aligned with the target: the player receives the normal slowed WASD movement,
  and the pull may add a small helping component within the existing movement budget.
- Input perpendicular or opposite the target: the input suppresses or fully overcomes
  the pull.
- The pull cannot teleport, cannot exceed court bounds, and cannot use an unscaled
  wall-clock delta.

This makes the last receive adjustment necessary: the player can still choose a
better body/platform position, and bad or late input can still produce a worse
contact.

## Return Solver

The return solver should become a shared pure function used by both the visual guide
and the real collision response. The old zero-input full-assist behaviour, which
lands directly at target centre, should be replaced.

Inputs:

- actual or predicted contact origin;
- current platform/surface state;
- active target centre;
- legal landing bounds;
- Good-score radius from `passingTrainingConfig` (`1.75 m`);
- residual contact/position error;
- manual mouse/platform adjustment;
- gravity, damping, and ball radius.

Process:

1. Predict the actual current-platform contact. If none exists, return `null`.
2. Convert residual contact/position error into a target-relative landing offset.
   Initial tuning: an edge contact contributes up to about `0.65 m` of landing
   error.
3. Apply manual mouse/platform adjustment in target-relative lateral/depth
   directions. Preserve the existing full-range correction feel, about `0.85 m`.
4. Clip the requested landing to the intersection of legal landing bounds and the
   Good-score circle.
5. Solve the current damped ballistic trajectory to that landing point.

The clipping step guarantees a legal, Good-area landing when the physics solve is
valid, but it preserves residual error wherever possible. Zero input should therefore
be good, not perfect. The player uses platform/mouse adjustment to correct closer to
centre and recover the best score.

## Return Guide

The existing guide remains a predicted post-contact return guide. It is not an
incoming-ball guide.

During bullet time, if the guide preference is enabled and the current platform state
can produce a predicted contact, the guide renders the outgoing trajectory generated
by the same shared return solver that collision will use. If the solver returns
`null`, the guide hides rather than showing a misleading path.

Because preview and collision share the same velocity output, a visible guide and the
actual hit should agree unless the player changes the platform before contact.

## Scoring Semantics

Scoring should continue to assess the result, not the mode:

- landing position rewards closer target landings;
- contact-centredness still rewards better platform contact;
- speed and descent-angle components remain unchanged;
- full assist adds no hidden penalty or bonus.

The intended training loop is: read the serve freely, trigger bullet time only once
the receive is theoretically reachable, use slowed WASD and platform/mouse control
to refine the last contact, then use the return guide to understand how the current
contact will score.

## Configuration And Tuning

Initial values:

- `slowMotionScale`: keep `0.35`.
- Mouse sensitivity during bullet time: about `0.6` of normal.
- Good-score radius: use the existing `1.75 m` target config.
- Residual contact landing error: tune around `0.65 m` at platform edge.
- Manual landing correction: preserve around `0.85 m`.

The debug panel should continue to expose the values already used for playtesting.
Any new full-assist pull strength or residual-error scale should be tunable there
until the feel is settled.

## Testing Contract

Unit tests should cover:

- mode-B bullet-time eligibility using movement reach plus platform capture extent;
- no full-assist movement or arms-up preparation before bullet time;
- ball, WASD movement, and assist pull using the same slowed simulation delta;
- player input suppressing or overcoming the pull when moving perpendicular or
  opposite the assist target;
- mouse sensitivity reduction during bullet time without mouse-driven player
  translation;
- current-platform contact prediction returning `null` when no physical contact is
  possible;
- shared return solver producing legal Good-area landings, residual error causing
  visible off-centre landings, and manual adjustment correcting the error;
- return preview and collision using identical velocity output;
- terminal events clearing bullet time, receive assist, locked contact, and guide.

Existing full-assist flow tests that assert zero input lands within `0.15 m` of
target centre should be replaced with assertions for legal landing, Good-area
landing, residual-error propagation, and manual correction.

## Non-Goals

- No teleportation or fabricated platform hits.
- No incoming-ball trajectory guide.
- No slow-motion reach advantage in game-world metres.
- No mouse-driven player translation.
- No automatic target-centre aiming.
- No explicit score penalty for using full assist.
