# Volleyball FPS Prototype Shoulder, Stop Serve, and Movement Assist Design

**Date:** 2026-07-11

## Goal

Keep the player's shoulder midpoint visually anchored on the camera center while the receiving tray moves, add an explicit way to stop an active ball, and provide a small lateral position assist while the ball is inside the confirmed view-angle receive window.

## Scope

This iteration includes:

- Fixed shoulder midpoint during platform lateral and vertical control.
- A visible right-bottom `Stop serve` button that marks the active ball dead.
- Slow horizontal camera-position assistance only while receive mode is active.
- Unit tests for shoulder anchoring, stop control behavior, and lateral assistance bounds.

This iteration excludes changing the existing `25`/`+30`/`-5` receive-window thresholds, changing the platform collision shape, automatic forward/back motion, or score/rally rules.

## Fixed Shoulder Anchor

The shoulder groups remain at their base camera-local positions `(-shoulderOffset, shoulderY, shoulderZ)` and `(shoulderOffset, shoulderY, shoulderZ)` for every `PlatformControl` value. Their midpoint therefore remains `(0, shoulderY, shoulderZ)` on the camera centerline.

The tray continues to move in the body-relative coordinate system. Rather than translating both shoulders with the tray, the converged-arm presentation adjusts only arm rotations to reach toward the selected tray direction. This is a visual approximation, not IK. The contact surface origin/basis and physical collision behavior remain unchanged.

## Stop Serve Button

`SceneApp` creates a semantic `button` with class `stop-serve-button`, text `Stop serve`, and placement beside the pointer hint in the right-bottom overlay. Clicking it calls a narrow scene method that invokes `ball.markDead()` only if the ball is active. The `Escape` key queues the same stop request through `InputController`; this deliberately coexists with the browser's normal pointer-lock exit behavior. Both paths clear last-hit diagnostics, but do not queue a serve or alter platform state.

The button is usable before pointer lock, and it must not cause pointer lock because it is outside the canvas. Once stopped by the button or `Escape`, the ball remains inactive until the player presses `Space`, which uses the existing serve path.

## Lateral Movement Assist

When `ReceiveModeController` returns `receive`, after manual WASD movement the camera position receives a small world-horizontal correction toward the ball's ground projection:

- Only `camera.position.x` changes; `z` and fixed camera height stay under the existing movement rules.
- The correction uses a rate-limited interpolation or max-speed step, so it cannot jump across the court or override manual motion.
- The existing `x` bounds of `[-4.6, 4.6]` always apply.
- When the ball leaves any angular boundary, receive mode becomes `freeLook` in the same frame and no movement assist is applied.

The initial implementation uses a max rate of `0.45 m/s`, making it clearly subordinate to WASD's `3.2 m/s` movement.

## Data Flow

1. `SceneApp` consumes input and classifies the current ball/camera view window once.
2. It routes mouse input to platform controls or free-look as already implemented.
3. It applies manual camera movement, then applies lateral assistance only for `receive` mode.
4. It updates arms, ball physics, collision, and overlays.
5. A `Stop serve` click or `Escape` request only marks the ball dead; next `Space` follows the ordinary serve branch.

## Testing and Verification

- Update arm tests to verify the average of left/right shoulder world positions remains centered when nonzero lateral/vertical control is supplied, while the tray still moves.
- Add a pure `applyLateralReceiveAssist` helper with tests for moving toward ball `x`, honoring rate and court bounds, and no movement outside receive mode.
- Test the `Escape` one-shot input alongside the existing `Space` input, then test the shared stop action so active ball becomes dead and an inactive ball remains inactive.
- Run the complete Vitest suite, TypeScript checking, and production build.
- Manually inspect that shoulder midpoint stays centered, button readability does not conflict with the pointer hint, stopped balls do not reset automatically, and lateral assist remains subtle.

## Success Criteria

- Shoulder midpoint remains on the camera centerline during all platform movement.
- Platform still responds to mouse controls without moving the player's shoulder anchor.
- `Stop serve` and `Escape` immediately stop an active ball, while `Space` can serve again.
- Receive mode gently corrects only lateral camera position and stops immediately outside the angular view window.
- Tests, type check, and production build pass.
