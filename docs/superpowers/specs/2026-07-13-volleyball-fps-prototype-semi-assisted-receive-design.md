# Semi-Assisted Receive, Court Space, and Guide Visibility Design

## Goal

Make first-person passing easier to learn without removing the player's control over
where the ball is returned. Improve the visibility of the predicted return path and
allow movement throughout the near half of the court.

## Player Experience

- While not receiving, mouse look and WASD movement behave normally.
- Holding the left mouse button raises the arms and enters receive control. The
  camera orientation freezes until the button is released.
- During receive control, the predicted incoming contact point automatically moves
  the platform horizontally and vertically into a reachable receiving position.
  The movement is smoothed rather than teleported.
- Mouse X controls the left/right return angle and mouse Y controls the high/low
  return angle. Releasing the button resets both manual angles and the assisted
  platform offsets.
- The player can move across the entire near half of the court, from the near
  baseline to a small safety margin before the net, without crossing the net or
  side lines.
- The guide continues to show only a predicted pure-physics return, never the
  incoming path. It uses a high-contrast fluorescent yellow-orange path and a
  pulsing landing ring.

## Architecture

### Semi-Assisted Platform Controller

Add a pure game module that consumes a plain predicted contact point, player/platform
state, reach limits, and delta time. It returns a target lateral and vertical platform
offset plus whether a contact point is reachable. The module owns clamping and
exponential smoothing; it has no Three.js dependency.

`SceneApp` adapts the current arm surface and incoming trajectory to this module only
while the left button is held and receive mode is active. It applies the returned
offsets before `ArmContactSurface.update()` produces the live collision surface.

### Manual Return Direction

`SceneApp` maintains receive-only horizontal and vertical angle state. In receive
control, mouse deltas update this state rather than the camera. The horizontal angle
maps to platform roll/lateral return direction; the vertical angle maps to platform
pitch and return height. The values use explicit limits and reset on button release,
pointer-lock exit, target selection, and stopping a ball.

The existing collision resolver remains the authority for real collisions and scoring.
The pure return preview remains independent of aim assistance and `assistCorrection`.

### Court Movement

The visual court remains 9 by 18 metres. Camera movement limits change from the small
net-front practice strip to the near half-court: side-line safety margins on X, near
baseline through a net-front safety margin on Z. Movement speed increases moderately
so the larger area remains practical. The net stays an impassable forward boundary.

### Trajectory Guide

Keep the current reusable geometry and outgoing-only semantics. Change its line and
marker materials to fluorescent yellow-orange, make the nearest line segment wider
and brighter than the far segment, and animate the landing ring scale/opacity while
visible. The pulsing animation advances only while a valid outgoing prediction is
shown. Hiding the guide resets the visual state.

## State and Lifecycle

```text
free look + LMB held + ball in receive cone
  -> freeze camera, calculate assisted platform position, map mouse to return angles
  -> collision or release
  -> clear assisted offsets and manual angles, resume free look
```

If no predicted contact is reachable, the receive pose remains available but the
automatic offsets clamp at reach limits. This provides predictable feedback rather
than silently changing the player's camera or cancelling the hold.

## Verification

- Unit-test assisted target calculation, clamping, smoothing, and unreachable input.
- Unit-test receive input mode: camera remains unchanged while held and manual angles
  reset on release/exiting receive control.
- Extend movement tests for near-half-court limits and increased movement speed.
- Extend guide tests for yellow-orange materials, near/far contrast, pulsing landing
  reset, and outgoing-only visibility.
- Manual check: move from near baseline to net, receive serves from each preset,
  confirm smooth auto-alignment, steer high/low and left/right returns, and confirm
  the guide remains legible over sky, grass, and court lines.

## Non-Goals

- No crossing to the opponent half or full-court free-roam.
- No automatic return aiming or automatic scoring.
- No change to the actual collision resolver's assist blend in this iteration.
