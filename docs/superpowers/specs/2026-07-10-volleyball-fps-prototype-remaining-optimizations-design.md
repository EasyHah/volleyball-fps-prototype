# Volleyball FPS Prototype Remaining Optimizations Design

**Date:** 2026-07-10

## Goal

Finish the highest-value remaining prototype optimizations without expanding the work into a new gameplay loop. The result should have an end-to-end verified ball interaction, clearer volleyball court presentation, adjustable mouse look, and a visually calibrated first-person composition.

## Scope

This iteration includes:

- An end-to-end test covering serve, descent, platform contact, and rebound.
- Hemisphere lighting to improve arm and ball readability.
- A non-collidable volleyball net and court markings.
- Adjustable mouse sensitivity in the existing debug panel.
- Browser-based visual calibration after implementation.

This iteration excludes hit effects, pointer-hint animation, bundle chunking, ground bounce, and multi-rally gameplay. Those items are lower-value polish or require a separate game-state design.

## Architecture

### End-to-End Physics Verification

Add an integration-style Vitest case that uses the real `BallPhysics`, `ArmContactSurface`, and `resolveBallSurfaceCollision` implementations. The test will use a fixed camera, deterministic randomness, fixed simulation steps, and the normal collision cooldown behavior. It will assert that a served ball reaches the active platform and rebounds with positive vertical velocity and velocity directed back toward the server.

The test belongs in the physics test area and does not require production-only test hooks. Determinism will be controlled at the public API boundary by fixing randomness and simulation inputs.

### Scene Lighting and Court Geometry

Add a `HemisphereLight` alongside the existing ambient and directional lights. Its sky and ground colors will complement the outdoor court while keeping the existing directional light as the primary shape-defining source.

Build the court markings and net from Three.js primitives in `SceneApp`. Court lines will sit slightly above the floor to avoid z-fighting. The net will use simple posts, top tape, and a restrained translucent mesh or line grid. All court objects are visual only and will not enter collision resolution.

Scene geometry will be grouped and named so it can be inspected and adjusted independently. Stable world-space dimensions will preserve spatial reference while the player moves.

### Mouse Sensitivity

Add `lookSensitivity` to `TunableParams` and `DEFAULT_PARAMS`, with the existing hard-coded value as its default. The debug panel will expose a bounded slider suitable for common mouse DPI ranges.

`InputController` will continue accumulating raw mouse movement. Sensitivity will be applied when consuming look input so changing the value takes effect immediately and does not alter movement normalization or pointer-lock behavior. The controller API will accept the current sensitivity without depending directly on the debug panel.

## Data Flow

Each frame, `SceneApp` reads the debug parameters, asks `InputController` for a snapshot using the current sensitivity, updates camera movement and the arm platform, advances the ball, resolves collision, and then updates visuals and diagnostics. Court geometry and lighting remain static after scene construction.

The integration test follows the same physics order without creating a renderer: arm update, ball integration, collision resolution, and collision application.

## Error Handling and Boundaries

- Mouse sensitivity will be clamped through the debug controller's configured range.
- Court visuals will not affect collision or ball state.
- The integration test will have a fixed maximum simulation duration and fail with a clear unmet-hit assertion rather than loop indefinitely.
- Visual calibration may adjust constants and material/light intensities, but it will not change gameplay rules.

## Testing and Verification

Implementation will follow test-driven development:

1. Add the failing end-to-end physics test.
2. Add or update tests for configurable look sensitivity before changing input behavior.
3. Implement the minimum production changes needed to pass them.
4. Run the complete Vitest suite.
5. Run TypeScript checking and the Vite production build.
6. Start the local development server and inspect desktop and mobile-sized screenshots for arm pose, platform alignment, court framing, net placement, text fit, and visual overlap.

The build's existing Three.js chunk-size warning is accepted for this iteration because chunk splitting changes caching boundaries but does not materially reduce the prototype's initial dependency weight.

## Success Criteria

- The deterministic serve-to-rebound test passes using real production components.
- Mouse sensitivity can be adjusted at runtime while preserving the current default feel.
- The court reads immediately as a volleyball court and provides useful depth reference.
- Arms, platform, ball, net, court lines, and on-screen UI remain legible without incoherent overlap at checked desktop and mobile viewports.
- All tests, TypeScript checks, and the production build pass; only the documented chunk-size warning may remain.
