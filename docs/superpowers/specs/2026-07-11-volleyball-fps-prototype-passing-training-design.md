# Volleyball FPS Prototype Passing Training Design

**Date:** 2026-07-11

## Scoring Calibration — 2026-07-14

The current scoring implementation uses continuous two-segment component curves
(`100 -> 70 -> 0`) and supersedes older threshold examples below:

| Component | Full | Good (70) | Zero |
| --- | ---: | ---: | ---: |
| Landing distance | 0.75 m | 1.75 m | 3.25 m |
| Arrival speed | 2.0 m/s | 5.5 m/s | 10.0 m/s |
| Descent angle | 20° | 50° | 85° |
| Normalized contact distance | 0.35 | 0.80 | 1.30 |

Weights are landing 35%, speed 25%, descent 20%, and platform contact 20%.
Grade thresholds are SS 90, S 82, A 70, and B 55. The target renderer shows full,
good, and zero landing bands. A legal floor landing without a platform contact is
always `Miss`, so an untouched serve cannot earn a training score.

## Goal

Turn the current forearm-pass prototype into a repeatable passing-training loop. Each ball is evaluated when it first reaches the floor, with an adjustable target on the player's half of the court, clear score feedback, and no automatic next serve.

The scoring model must be reusable by later training modes, including a future spike-training configuration, without copying evaluation or result-display logic.

## Scope

This iteration includes:

- A playable passing-training configuration.
- A pure, configuration-driven assessment engine.
- Target-zone visuals on the court in first-person and target-selection views.
- A target-adjustment button, top-down target selection, and a modal confirmation step.
- First-floor-contact score settlement and a persistent result panel.
- Stopping the active ball whenever pointer lock exits.

This iteration excludes an active spike-training mode, a mode-selection screen, automatic serves, AI opponents, net collisions, rally scoring, persistence, and complex sound effects.

## Player Flow

The game begins in ordinary first-person view with no active ball. The player presses `Space` to serve. A new serve hides any previous assessment result only after `BallPhysics.serve` succeeds.

While a ball is active:

- Holding the existing platform-control input continues to control the forearm tray.
- The first touch of the ball with the floor locks the assessment result and marks the ball dead.
- The result remains visible until the player starts the next successful serve with `Space`.
- `Escape`, browser pointer-lock exit, or another ordinary pointer-lock exit stops the ball and returns to the normal unlocked view. It does not open target selection and does not produce a score.

The right-bottom `Stop serve` button is replaced with an `Adjust target` button. Selecting it is the only way to enter target selection:

1. It exits pointer lock and stops an active ball.
2. It switches to a top-down camera over the court and suspends movement, look, serving, platform control, collision, and score settlement.
3. The player clicks a legal point on their half of the court to make it the candidate target.
4. A modal dialog asks the player to confirm or cancel. It blocks all selection and gameplay input until one option is chosen.
5. Confirm stores the candidate target and returns to ordinary first-person view. Cancel restores the target that was active before target selection and remains in the top-down selection view so the player can choose again.

No path automatically serves a ball after returning to first-person view; the player must press `Space`.

## Court and Target Rules

The court is 9 m wide and 18 m long, centered at `z = -4`, with the net at `z = -4`. The player's half is the near half, from the net through the near end line. A legal passing target may be placed at any point inside that half and inside the sideline boundaries, subject to a small ball-radius inset so a target cannot visually or logically sit on a line.

The default target is between positions 2 and 3 near the one-metre line on the player's half. A `TargetZone` scene object renders the target center plus concentric score bands. It remains visible in both first-person view and top-down selection view. The bands communicate that the target center is best and score decreases outward; their exact radii are scoring configuration values rather than renderer constants.

Any ball that first lands outside the court or on the opponent's half always receives zero and the `Miss` grade, regardless of its velocity or contact quality.

## Assessment Model

`TrainingAssessment` is a pure game module that receives a training configuration and a completed-ball snapshot. It has no Three.js, DOM, scene, or physics lifecycle dependency.

The completed-ball snapshot includes:

- First floor-contact position.
- Velocity immediately before that floor contact.
- The final forearm-platform contact point expressed as a normalized position relative to the tray center.

For a legal landing, the assessment produces normalized values from 0 to 100 for four independent criteria:

1. **Landing position (45%)**: Score decreases from the configured target center according to the target bands.
2. **Arrival speed (25%)**: Speed at or below a configurable full-score threshold earns 100. Higher speed falls off according to the configuration.
3. **Descent angle (20%)**: The velocity direction earns more as it approaches vertical downward. Larger horizontal velocity components reduce this score.
4. **Platform contact position (10%)**: A contact at the tray center earns more; a contact toward an edge earns less.

The total is the weighted sum of those values. All weights are configuration fields and must sum to 1 in validated configurations; the initial passing configuration uses `0.45`, `0.25`, `0.20`, and `0.10` respectively. These thresholds and curves are deliberately tunable after playtesting.

Scores map to grades as follows:

| Score | Grade |
| --- | --- |
| 95-100 | SS Perfect |
| 90-94 | S Perfect |
| 75-89 | A Good |
| 60-74 | B Normal |
| 1-59 | C Poor |
| 0 | Miss |

The result panel leads with the grade and total score, then displays the four component scores. It remains on screen until the next successful `Space` serve.

## Configurable Training Modes

The assessment engine receives a `TrainingConfig` describing legal landing regions, default target, target scoring radii, component weights, velocity and direction thresholds, contact-position curve, and grade bands. The passing mode is a concrete `passingTrainingConfig` that permits only the player's half.

The same public configuration types must support a future `spikeTrainingConfig`, which can permit the opponent half and assign different weights or scoring curves. This iteration exposes the interface only; it does not instantiate, select, or balance a spike mode.

## Scene Responsibilities

- `TrainingAssessment`: validates and evaluates snapshots into component scores, total, grade, and explanatory result data.
- `passingTrainingConfig`: supplies passing-specific legal region, default target, target bands, weights, and thresholds.
- `TargetZone`: owns court-space target and band meshes and updates their position from a target point.
- `SceneApp`: owns play/select/confirm state, camera save/restore, pointer-lock exit handling, floor-crossing detection, last platform-contact capture, DOM buttons/dialog, and presentation of assessment results.
- `BallPhysics`: remains responsible for integration, activity, and dead-state control; it does not calculate training scores.

## Floor Settlement

`SceneApp` detects the first crossing of the ball radius against the floor while the ball is active. It captures the previous-frame velocity before the ball is marked dead, evaluates that snapshot exactly once, and records the result. The ball is then hidden and cannot trigger further contact, assessment, or automatic re-serving.

No score is produced if a ball is stopped through pointer-lock exit or target adjustment. An unreturned serve that reaches the floor may still be evaluated with a zero platform-contact score, so the result exposes the failed receive rather than silently disappearing.

## Error Handling and Validation

- Illegal candidate points are clamped or rejected before the confirmation dialog; the rendered candidate always remains in the legal passing half.
- The assessment engine returns a zero `Miss` result for invalid landing regions before calculating weighted components.
- Configuration validation rejects weights that do not sum to 1 and invalid/negative thresholds or radii in tests and development code.
- Pointer-lock transitions are idempotent: a repeated exit cannot create duplicate state changes or score a stopped ball.
- Modal confirmation blocks gameplay and selection input so only its confirm/cancel actions can advance state.

## Testing and Verification

- Unit-test legal landing-region checks, target-distance bands, arrival-speed threshold/falloff, downward-angle scoring, platform-contact scoring, weighted totals, grade boundaries, and forced zero for opponent-half/out-of-bounds landings.
- Unit-test passing configuration validation and show that a spike-style configuration can be typed and evaluated without adding a playable spike mode.
- Unit-test top-down selection state: enter stops active ball, candidate confirmation saves target and returns to first person, cancellation restores the previous target and remains in selection, and modal state locks interaction.
- Unit-test first floor contact settles exactly once and `Space` hides the result only after a new serve starts.
- Run the full Vitest suite, TypeScript check, and production build; manually verify target-zone readability in both camera modes, pointer-lock exit behavior, and result persistence.

## Success Criteria

- Players can set a legal target anywhere on their half of the court using the top-down confirmation flow.
- A landing outside the court or on the opponent's half receives a zero `Miss` result.
- A legal landing gets an explainable weighted assessment for landing position, arrival speed, descent angle, and tray contact position.
- The ball settles and stops exactly once on first floor contact; the result stays visible until a successful next `Space` serve.
- Pointer-lock exit stops an active ball without entering selection or producing a score.
- Passing training is playable, while the assessment type can support a later spike configuration without duplicating core scoring code.
