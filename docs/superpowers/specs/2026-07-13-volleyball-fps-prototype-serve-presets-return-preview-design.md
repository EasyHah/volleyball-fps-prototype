# Volleyball FPS Prototype Serve Presets and Return Preview Design

**Date:** 2026-07-13

## Goal

Expand passing practice with player-selected serve patterns and replace the current incoming-ball trajectory guide with a clearer, real-time preview of the ball's pure physical rebound from the forearm platform. Slow motion remains the presentation gate for the preview, while its trigger lead time becomes independently adjustable.

## Scope

This iteration includes:

- Six fixed serve presets plus a random preset.
- A player-controlled serve-preset panel and current-preset feedback.
- Configuration-driven serving that applies a new preset only to the next serve.
- A reusable predicted platform-contact calculation.
- A pure-physics post-contact trajectory and landing preview during slow motion.
- More readable trajectory rendering with strong near-path emphasis, faded far path, sample markers, and a stronger landing marker.
- An adjustable slow-motion trigger lead time with default `0.25 s` and range `0.10-0.40 s`.

This iteration excludes physical ball spin, Magnus force, assisted return correction in the preview, automatic serve-pattern rotation, training courses, persistent settings, and spike-training gameplay.

## Serve Presets

The selectable presets are:

1. **Standard middle** — the existing central, medium-speed serve baseline.
2. **Left receive** — approaches the player from the left-side receive lane.
3. **Right receive** — approaches from the right-side receive lane.
4. **Short body ball** — targets a closer receiving point with a shorter flight.
5. **Deep long ball** — targets a deeper receiving point with greater horizontal travel.
6. **High slow arc** — uses a longer flight time and higher apex at a lower approach speed.
7. **Random** — selects one of the six fixed presets independently for each new serve.

Each fixed preset is a plain configuration containing an identifier, display name, serve origin range, receiving-target offset/range, speed range, and arc/flight-time constraints. Presets do not contain DOM, Three.js, or scene references.

The player chooses a preset from a dedicated serve-settings panel. The selected preset remains highlighted. Changing it while a ball is active does not alter that ball; the next successful `Space` serve reads the current selection. In Random mode, the panel continues to show `Random` as the selected preference and separately displays the fixed preset actually chosen for the active ball.

The existing `BallPhysics.serve` API is extended through a configuration-driven serving boundary rather than adding preset branches to `SceneApp`. Future configurations may add spin metadata or spike-feeding parameters without changing preset selection UI.

## Slow-Motion Trigger Lead Time

The trigger continues to require a predicted incoming path that reaches the tray-centered receiving radius. It now calculates or exposes the predicted time of entry/contact rather than returning only a boolean.

Slow motion starts when the predicted contact time becomes less than or equal to the configured trigger lead time:

- Default: `0.25 s`.
- Adjustable range: `0.10-0.40 s`.
- The debug panel exposes this as one continuous `Trigger lead time` parameter.
- Receiving radius, slow-motion scale, and trajectory sample interval remain independently adjustable.

Once activated, slow motion remains latched until the actual ball contacts the platform, reaches the floor, is stopped, enters target selection, loses pointer lock, or a new serve begins. It does not stop merely because a later prediction changes.

## Predicted Platform Contact

During an active incoming ball, the reusable contact predictor evaluates the sampled incoming trajectory against the current platform plane and rectangular surface bounds:

1. Locate the first trajectory segment that crosses the radius-offset platform plane while moving toward the platform normal.
2. Interpolate the predicted ball-center position and contact time on that segment.
3. Convert the predicted contact point into platform right/up coordinates and require it to lie inside the platform dimensions expanded consistently for ball radius.
4. Return predicted contact time, ball-center position, surface contact point, incoming velocity at contact, and the platform surface snapshot.

The calculation is pure and depends only on trajectory samples, ball radius, and a plain platform-surface snapshot. It can be reused by passing and future spike-training assistance.

## Pure Physical Return Preview

The visual preview begins only after slow motion activates. Before activation, no trajectory line is displayed.

For a predicted valid platform contact:

1. Reflect the predicted incoming velocity around the current platform normal.
2. Multiply the reflected velocity by the configured `bounceStrength`.
3. Do not apply `assistCorrection`, camera aim, receive target velocity, lateral receive assistance, or any other steering correction.
4. Start a new gravity/damping trajectory prediction from the depenetrated predicted contact position.
5. Display the predicted return path and predicted ground landing.

The preview is recalculated every frame while slow motion is active. Moving or rotating the platform therefore updates the predicted contact, rebound direction, path, and landing marker immediately. The real collision code remains unchanged; the preview explicitly represents the no-assist physical rebound, while actual scoring continues to use real floor-contact data.

If no valid platform contact can be predicted, no return path or landing marker is shown. Slow motion may remain active because its incoming-path trigger is a separate concern.

## Visual Treatment

The trajectory guide is upgraded for readability:

- The near/contact portion is bright and strongly opaque.
- The path fades toward the predicted landing.
- Small sample markers or moving dots make the curve readable against the court.
- The predicted landing uses a larger, higher-contrast ground ring.
- The guide remains non-collidable and disposes all generated geometry/material resources.

The landing-guide child preference remains subordinate to the slow-motion parent. If the player disabled it, slow motion still activates but the return preview remains hidden; the preference persists across serves and triggers.

## Architecture

- `ServePresetConfig` and `servePresets` define the six fixed patterns.
- `ServePresetController` owns selected preference, Random resolution, and active-preset reporting.
- `ConfiguredServe` converts a chosen preset plus current tray reference into a concrete ball start/velocity request.
- `TrajectoryPredictor` continues to predict gravity/damping samples and remains the future spin-aware seam.
- `PredictedPlatformContact` finds the first valid platform crossing from incoming samples.
- `PureReturnPredictor` computes reflected velocity and invokes `TrajectoryPredictor` for the outgoing path.
- `TrajectoryAssistController` exposes predicted entry time and compares it against the adjustable lead time while preserving its latch rules.
- `TrajectoryGuide` renders the outgoing preview, sample markers, and landing ring.
- `SceneApp` connects preferences, actual ball state, platform snapshots, prediction, controls, and rendering without owning preset or prediction formulas.

## Data Flow

```text
Selected preset + tray reference
  -> ServePresetController / ConfiguredServe
  -> next successful Space serve

Incoming ball state
  -> TrajectoryPredictor
  -> incoming samples
  -> TrajectoryAssistController + tray receive radius
  -> predicted entry time <= adjustable lead time
  -> slow motion latch

incoming samples + current platform snapshot
  -> PredictedPlatformContact
  -> pure reflected velocity * bounceStrength
  -> TrajectoryPredictor
  -> outgoing samples / landing
  -> TrajectoryGuide
```

## Error Handling and Edge Cases

- Invalid or incomplete preset configurations fail validation in tests/development rather than silently serving an undefined ball.
- Random mode always resolves to one of the six fixed configurations and never recursively selects Random.
- Switching presets during a ball preserves the active ball's reported preset and behavior.
- Invalid/non-finite incoming samples or platform surface data produce no predicted contact or preview.
- Parallel, departing, or out-of-bounds platform-plane paths produce no predicted contact.
- Preview disappearance never changes actual ball physics or assessment results.
- Platform/floor contact immediately ends slow motion and hides preview for the remainder of that ball, as fixed in the current ball lifecycle.

## Testing and Verification

- Unit-test all preset configurations, validation, Random resolution, and active-vs-next preset state.
- Unit-test concrete serve generation for left/right, short/deep, high-arc, and speed distinctions.
- Unit-test predicted plane crossing, rectangle bounds, ball-radius edge handling, no-contact cases, and contact-time interpolation.
- Unit-test pure reflected velocity and prove `assistCorrection` cannot affect preview output.
- Unit-test trigger lead-time boundaries at `0.10`, `0.25`, and `0.40 s`, plus latch and end-of-ball behavior.
- Add structural/geometry tests for faded path segments, sample markers, landing-ring visibility, and disposal.
- Run the complete Vitest suite, TypeScript check, and production build.
- Manually verify that each serve preset feels distinct, Random reports its actual choice, platform motion updates the return preview, and the line is clearly visible during slow motion only.

## Success Criteria

- Players can select any fixed serve preset or Random, and the choice affects only the next serve.
- The six presets produce visibly distinct approach patterns.
- Slow motion starts at an adjustable lead time, defaulting to `0.25 s` within the allowed `0.10-0.40 s` range.
- During slow motion, a valid predicted platform contact produces a clearly visible pure-physics return curve and landing marker that respond to platform motion.
- The preview never includes assisted steering and never influences actual scoring or physics.
- Contact/floor terminal behavior remains stable, and the prediction contracts can later accept spin-aware trajectories.
