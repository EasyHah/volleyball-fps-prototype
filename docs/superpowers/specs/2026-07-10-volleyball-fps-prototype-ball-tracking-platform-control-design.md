# Volleyball FPS Prototype Ball Tracking and Platform Control Design

**Date:** 2026-07-10

## Goal

Make receiving an approaching ball readable and intentional: when a ball enters a narrow window around the current view, the camera applies a very slow assist toward it while mouse and wheel input place and orient the forearm platform. Outside that window, normal mouse-look returns immediately. The inactive arms must rest in a natural, lowered pose instead of an outward-raised pose.

## Scope

This iteration includes:

- A view-angle receive mode with strict exit boundaries.
- Very slow camera assistance only while the ball remains inside the receive window.
- Mouse-driven platform lateral position, lateral inward tilt, and front/back pitch.
- Wheel-driven platform height.
- A deterministic return target that sends the ball across the net, with lateral direction derived from the platform's body-relative position.
- A lowered, relaxed inactive-arm pose.
- Unit coverage for mode switching, input wheel accumulation, platform basis/origin, return direction, and inactive pose.

This iteration excludes scoring, ground/net collision, opponent behavior, mobile touch controls, hand IK, and new rendering effects.

## View-Angle Receive Mode

The ball must be inside the player's current view cone before receive mode activates. The controller evaluates the camera-to-ball direction against the camera's forward, right, and up vectors:

- Horizontal angle: strictly less than `25` degrees left or right of the view center.
- Upward angle: at most `30` degrees above the view center.
- Downward angle: at most `5` degrees below the view center.
- The ball must be in front of the camera; a ball behind the player never activates the mode.
- The window has no hysteresis: if the ball leaves any boundary, receive mode stops during that same frame and mouse-look resumes immediately.

This makes the feature a small aiming assist instead of a camera mode imposed by court position. The mode check is pure and performs no allocation, scene changes, materials, or draw calls.

## Platform-Ready Assist Gate

The view window alone only identifies a candidate ball. Camera assistance, lateral movement assistance, platform mouse control, and receive return targeting activate only when all three conditions are true:

1. The ball is inside the strict view-angle window.
2. The player is still holding the left mouse button (`platformReady` input is true).
3. The arm blend has completed enough to report `arms.isReady`.

While arms are still moving together, mouse input remains free-look. Releasing the left button immediately disables all assistance even if arm-collision hysteresis keeps `arms.isReady` true for a short time.

## Controls

### Outside the Receive Window / Free-Look

- Mouse: rotate camera exactly as today.
- Wheel: no platform change; wheel retains normal page prevention while pointer lock is active.
- Left mouse: bring arms together, as today.

### Inside the Receive Window / Receive

- Camera: apply a very slow rotation assist toward the ball each frame. It preserves camera position and never snaps or attempts to center a ball that is already outside the window. The assist is intentionally much slower than the previous tracking speed.
- Mouse horizontal: move the platform left/right within a body-relative bound. It also applies an inward roll: a platform moved left has its left/outside edge raised and its right/inside edge lowered; the direction reverses on the right. The platform therefore always slopes toward the body center.
- Mouse vertical: control front/back pitch, not height. Moving the mouse upward raises the remote edge (the edge closer to the net) and lowers the body-side edge; moving down reverses it.
- Wheel: move the whole platform up/down within a bounded vertical range. Wheel changes are accumulated as input and consumed once per frame.
- Left mouse: continues to gate whether the platform can collide. While released, the visual arms use their natural rest pose and collision remains disabled, even though placement input is remembered.

Platform controls are body-relative, so the small camera correction does not change the platform's local position or inward tilt coordinate system.

## Return Direction

Collision reflection remains the physical base response, but the existing camera-forward assist cannot define a reliable return while the camera is tracking a ball near the player. Receive mode will therefore provide a dedicated assisted target velocity:

- Its forward component always points toward the opponent half (world negative `z`) so a successful bump travels back over the net.
- Its upward component remains positive and is increased by the remote-edge-raised pitch, producing a higher arc when the mouse is moved upward.
- Its lateral component is opposite the platform's body-relative horizontal offset: platform left returns right-forward; platform right returns left-forward; a centered platform returns straight forward.
- The existing `bounceStrength` and `assistCorrection` still scale and blend this target with the reflected velocity.

The free-look mode keeps the existing camera-forward assisted target behavior, preserving the current sandbox feel when no receive camera is active.

## Architecture

### `ReceiveModeController`

Add a small pure module responsible for the `freeLook` / `receive` decision from camera and ball transforms. It receives ball position, camera position, and camera orientation; it has no renderer or DOM dependency. It exposes the strict angular thresholds as named constants for test coverage.

### `InputController`

Continue exposing raw locked mouse deltas, then also accumulate locked wheel input. It remains unaware of game mode: `SceneApp` decides whether the mouse delta is routed to camera look or platform control.

### `ArmContactSurface`

Accept a body-relative `PlatformControl` object with lateral offset, vertical offset, inward-roll amount, and remote-edge pitch. It derives the contact origin and an orthonormal right/up/normal basis from that state, then uses the same basis to orient the translucent tray. The arm rig pose blends between a low relaxed rest pose and a controllable converged pass pose. It will not attempt full skeletal IK.

### `SceneApp`

Each frame it will:

1. Consume input and evaluate the strict view-angle receive window.
2. Derive the platform-ready assist gate. In free-look or before arms are ready, apply mouse to camera; only when the gate is true, apply mouse/wheel to platform state and smooth the camera toward the ball.
3. Move the camera, update arm/platform geometry, advance ball physics, and resolve collision.
4. Select the receive return target or existing free-look target before resolving collision.

## Error Handling and Bounds

- All platform offsets and angles are clamped to a deliberately modest reach area so the arms cannot leave the viewport or invert the tray.
- Camera assistance ignores zero-length camera-to-ball vectors and retains the existing orientation in that degenerate frame.
- Exiting any angular boundary immediately restores free-look; platform placement remains intact so re-entry does not cause a control jump.
- Pointer-lock loss clears held buttons as today; no stale wheel movement is carried into the next frame.

## Testing and Verification

Follow test-driven development:

1. Add failing pure-mode tests for each horizontal, upper, lower, and behind-camera boundary, including immediate exit after a valid entry.
2. Add failing input tests proving wheel delta accumulates only under pointer lock and is consumed once.
3. Add failing arm tests for platform local offsets, remote-edge-up pitch, inward lateral tilt, and the lowered rest-pose endpoints.
4. Add a failing collision/integration assertion that a left/right placed receiving platform produces a return toward the opposite lateral side and opponent half.
5. Implement the minimum production code for each test, then run the complete suite and production build.
6. Inspect the running prototype at desktop size: the assist must activate only around a visible ball, stop the moment the ball leaves the window, remain noticeably slower than manual camera rotation, and leave platform movement readable with inactive arms at the lower view edges.

## Success Criteria

- The camera assists only while the ball is within the exact `25`/`30`/`5` degree view window, left mouse remains held, and arms are fully ready; it stops immediately when any condition becomes false.
- Receive-mode mouse and wheel input control the exact four agreed platform degrees of freedom.
- Mouse-up raises the net-side platform edge.
- A left/right platform placement sends assisted returns right/left respectively toward the opponent half.
- Releasing the platform input leaves natural lowered arms with collision disabled.
- All existing and new tests, TypeScript checking, and production build pass.
