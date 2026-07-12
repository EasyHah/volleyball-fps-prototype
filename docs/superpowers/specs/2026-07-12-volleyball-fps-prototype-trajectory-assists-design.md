# Volleyball FPS Prototype Trajectory Assists Design

**Date:** 2026-07-12

## Goal

Make the current passing-training feedback reliably visible, replace automatic camera tracking with a player-controlled visual-lock button, and add reusable trajectory-driven slow motion and landing guidance for receiving practice. The trajectory rules must be reusable by a future spike-training mode and must allow a future spin-aware predictor without changing the trigger or UI contracts.

## Scope

This iteration includes:

- A visible assessment status and result panel that does not overlap the debug GUI.
- A persistent visual-lock toggle button and adjustable lock-follow strength.
- A parent/child slow-motion and landing-guide control pair.
- A pure trajectory prediction interface using the current gravity and damping model.
- A pure reusable trigger that starts slow motion when a predicted trajectory enters the receiving radius in time.
- A world-space predicted trajectory and landing marker while slow motion is active and the guide child toggle is enabled.
- Tests for prediction, trigger/latching, controls, and UI state boundaries.

This iteration excludes physical ball spin, Magnus force, a spike-training screen, a different scoring model, persistent user settings across browser reloads, and non-ball collision prediction such as net bounces.

## Assessment Visibility

The assessment panel moves away from the existing right-top debug GUI, using the left-top HUD area or another non-overlapping responsive position. It must show one of two explicit states:

- **Awaiting landing:** an active ball has not reached its first floor contact; no score is available yet.
- **Settled:** the existing grade, integer total, landing position, arrival speed, descent angle, and platform-contact component scores are shown after first floor contact.

The panel remains visible until a successful next `Space` serve, as before. A stopped ball that did not land shows no fabricated score; its state returns to the idle/awaiting-served-ball presentation. The debug GUI remains a developer tool and is not required to be visible for the assessment UI to work.

## Visual Lock

The existing automatic camera tracking during receiving is removed. A right-bottom `Visual lock` toggle button replaces it as an explicit player preference:

- Clicking once enables visual lock; clicking again disables it.
- When enabled and an active ball exists, the camera smoothly turns toward the ball. It does not alter player position, platform control, ball physics, slow-motion eligibility, or scoring.
- When disabled, no code automatically changes camera orientation toward the ball.
- A visible ON/OFF state is provided on the button.
- The lock's interpolation/follow strength is exposed in the debug panel, initially using the current `0.45` rate as the default.

Visual lock is independent from slow motion and the landing guide. Entering target selection suspends it with all other gameplay input, and returning to first person preserves the toggle preference.

## Reusable Trajectory Contract

The feature is split into three pure game boundaries plus a renderer:

1. `TrajectoryPredictor` accepts current ball position, velocity, radius, and simulation parameters and returns timestamped future samples plus the first predicted ground landing. The initial gravity/damping predictor uses the same integration semantics as `BallPhysics`.
2. `TrajectoryAssistTrigger` accepts predicted samples, a receiving-center point, a radius, and a maximum future time. It determines whether and when the path enters the receiving sphere/radius. It owns only eligibility and activation/latch state, never Three.js or DOM.
3. `SlowMotionController` turns the enabled parent preference and trigger activation into a simulation-time scale. It manages the active latch until an explicit terminal event.
4. `TrajectoryGuide` renders predictor samples as a world-space line and renders the predicted landing marker. It owns Three.js resources only.

The public predictor interface permits a later spin-aware implementation. Future Magnus/spin physics will supply its own sampled path through the same interface; the trigger, slow-motion controller, controls, and renderer will not need behavior changes.

## Slow Motion and Landing Guide Controls

The controls are a parent/child group in the right-bottom overlay:

- **Parent: `Slow motion`** — persistent ON/OFF preference. OFF means the automatic trigger is disabled and the child control is disabled. ON enables automatic trigger evaluation.
- **Child: `Landing guide`** — persistent ON/OFF preference. It can only be changed while the parent is ON. The default is ON. Turning it OFF does not turn off slow motion and the choice persists across future triggers during the session.

The parent starts enabled with a default time scale of `0.35`. Debug controls expose the time scale, maximum prediction time (`1.5 s`), receiving radius (`1.0 m`), predictor sample interval, and visual-lock follow strength for playtesting.

## Trigger and Latch Rules

For each active ball while the slow-motion parent toggle is ON:

1. The scene obtains a predicted trajectory from the current ball state.
2. The trigger evaluates whether a sample or interpolated segment enters a radius of `1.0 m` around the current forearm tray center within `1.5 s` of game/simulation time.
3. If eligible, slow motion activates with scale `0.35`; if the landing-guide child preference is ON, the same prediction renders a guide line and predicted landing marker.
4. Once activated, slow motion is latched. A trajectory that later leaves the radius does not stop it.
5. The latch and all guide rendering end immediately when the ball contacts the forearm platform or reaches its first floor contact. Stopping a ball, target selection, pointer-lock exit, and a new serve also clear the latch and hide the guide.

The receiving center is the actual current tray/contact-surface origin, not the camera center or player feet. The trigger uses the predicted ball-center path and may account for ball radius by expanding the receiving radius consistently in its configuration; the choice is documented in the helper and covered by tests.

## Time and Physics Integration

`SceneApp` continues to use wall-clock time for rendering and UI. Only ball/receiving simulation steps use the effective delta:

```text
effectiveDelta = wallDelta * (slowMotionActive ? configuredScale : 1)
```

Movement, mouse look, and UI remain responsive at wall-clock rate so slow motion improves reaction time rather than making controls sluggish. Ball integration, platform animation, receive classification, collision cooldown, trajectory evaluation, and camera lock interpolation use the effective delta where they reflect the slowed ball simulation. The predictor uses the same simulation parameters and timestep convention as ball integration.

## Data Flow

```text
Ball state + physics parameters
  -> TrajectoryPredictor
  -> predicted samples / landing
  -> TrajectoryAssistTrigger + current tray origin
  -> SlowMotionController
  -> effective simulation delta
  -> BallPhysics / collision / receive state

predicted samples + guide preference
  -> TrajectoryGuide
  -> world-space line + landing marker
```

Visual lock consumes the ball position independently. Assessment consumes actual first-floor-contact data, not the prediction, so guide inaccuracies cannot affect scoring.

## Error Handling and Edge Cases

- Inactive balls, invalid/non-finite ball state, no predicted samples, or no eligible trajectory leave slow motion inactive and hide the guide.
- A guide is never displayed unless slow motion is active and the child preference is ON.
- Target-selection and confirmation states freeze simulation and clear any active trajectory assistance.
- The predictor has a bounded horizon and bounded sample count to avoid frame-time spikes.
- `TrajectoryGuide` is marked non-collidable and its geometry/materials are disposed with the scene.
- Parent and child preferences are session-only; no browser storage is introduced.

## Testing and Verification

- Unit-test gravity/damping trajectory prediction, predicted ground landing, bounded horizon, and invalid-state handling.
- Unit-test trigger eligibility for entry within/outside the radius and horizon, tray-center changes, and activation latching until explicit platform/floor/reset events.
- Unit-test parent/child preference rules: child cannot enable under disabled parent, child preference persists across triggers, and parent disable clears active assistance.
- Unit-test visual-lock preference independent of receive mode and verify disabled lock produces no camera tracking request.
- Unit-test assessment status formatting/state so awaiting and settled states are distinct.
- Add structural tests for guide scene objects and disposal behavior where possible.
- Run the full Vitest suite, TypeScript check, production build, and manual browser validation for panel readability, lock toggling, slow-motion activation, persistent guide preference, and terminal cancellation.

## Success Criteria

- Players can always see whether a ball is awaiting landing or has a settled score, without debug-GUI overlap.
- Visual lock only tracks a ball when its explicit button is ON and its strength is adjustable.
- Slow motion automatically starts only when an active predicted path reaches the tray-centered radius within `1.5 s` and the parent preference is ON.
- Landing guide display is independently toggleable only under enabled slow motion and preserves the session preference across activations.
- Slow motion and guide remain active after triggering until platform contact, floor contact, stop, selection, pointer-lock exit, or next serve.
- Pure trigger/predictor contracts can be reused by future spike training and a spin-aware predictor.
