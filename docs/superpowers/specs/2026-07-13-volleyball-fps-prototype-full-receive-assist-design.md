# Full Receive Assist System Design

## Goal

Provide an optional full-assist receive mode that makes fast lateral serves readable
and recoverable. The system selects one stable, reachable receiving point, handles
movement and standard platform preparation automatically, and leaves the player a
small, deliberate window to adjust the return direction.

## Player Experience

- A `Full assist: ON/OFF` button appears with the existing training-assist buttons.
  It is off by default.
- When enabled, a serve with a predicted contact within 0.6 seconds starts a full
  receive sequence automatically; the player does not need to hold the left mouse
  button.
- The system locks one best receiving point for the current ball. It does not visibly
  render a receiving area and does not continually chase a changing target.
- It triggers slow motion and the existing outgoing-only fluorescent return guide,
  moves the player toward the locked point at a finite speed, raises the arms, and
  places the tray in a standard centered bump pose facing the incoming ball.
- Before contact, mouse input is accepted only as a small horizontal/vertical return
  angle adjustment. Without input, the ball follows the standard bump direction.
- If the selected point cannot be reached in time, the system moves toward the nearest
  clamped point and shows an explicit `Unreachable` receive status. It never marks an
  unreachable ball as successfully prepared.
- Turning Full assist off restores the current semi-assisted behavior: holding left
  mouse enters receive control, player movement remains manual, and mouse controls
  the return angle.

## Receive Assist System

Add a pure `ReceiveAssistSystem` in `src/game/`. It owns the receive-sequence state
machine and operates solely on plain values.

```text
idle
  -> eligible (incoming trajectory has a descending contact candidate)
  -> locked (candidate is within 0.6 s; select one receiving point)
  -> preparing (move and pose until contact/terminal event)
  -> resolved (contact, floor, stop, pointer exit, target selection, or new serve)
  -> idle
```

The system consumes player position, near-court bounds, predicted radius-offset plane
crossings, elapsed time, maximum player speed, and the standard tray pose. It returns:

- phase and `isUnreachable` feedback;
- an optional locked receiving point;
- an optional bounded movement target;
- a standard platform pose (automatic lateral/vertical offsets and default angles);
- whether slow motion and return guide should be requested;
- a small manual-angle limit during the preparing phase.

`SceneApp` adapts Three.js vectors, applies the output to the camera/arms, and keeps
the existing physics collision resolver authoritative. The system does not import
Three.js and does not calculate outgoing physics.

## Best Receiving Point

For each eligible descending crossing, derive a ground-space player point that puts
the centered standard platform beneath the contact. Clamp it to the near-half-court.
The selected point is the candidate with the smallest distance from the player that
can be covered before contact using the configured maximum assist speed. Tie-break by
earlier contact time.

When the selected point is not reachable, retain the same locked desired point for
feedback but output the nearest point the player can reach by contact time. The target
is locked until the ball reaches a terminal lifecycle event, eliminating rapid lateral
target swapping.

## Integration Rules

- Full assist is active only while its button is enabled and a ball is active.
- It begins preparation at 0.6 seconds before the locked contact. Slow motion and the
  return guide are requested by the same preparation phase rather than independent
  per-feature gates.
- The current `TrajectoryAssistController` remains responsible for time scaling and
  guide enablement. It receives an explicit full-assist preparation request so the
  0.6-second sequence can start independently of the existing tray-radius trigger.
- While full assist prepares, the camera tracks the locked incoming contact direction
  rather than allowing free mouse look. Mouse deltas update only bounded return angles.
- Standard pose resets manual platform offsets and uses a neutral roll plus a fixed
  upward bump pitch. Manual input adds only a smaller bounded delta to this pose.
- Real collision, floor landing, stop, pointer-lock exit, target selection, and a new
  serve clear the locked target, return angles, receive feedback, and full-assist
  preparation state.
- Existing semi-assisted receive remains unchanged when Full assist is off.

## UI and Feedback

- The Full assist button follows existing `aria-pressed` and disabled-state patterns.
- A compact receive status appears near the existing assessment/assist controls only
  while full assist has locked a ball: `Preparing`, `Ready`, or `Unreachable`.
- No ground zone, air ring, or additional receiving-area visualization is added.

## Verification

- Unit-test candidate selection, reachability, tie-breaking, lock stability, clamped
  unreachable movement target, 0.6-second activation, and every terminal reset.
- Unit-test standard pose plus bounded manual adjustment composition.
- Unit-test Full assist UI state and lifecycle helpers where DOM seams exist.
- Preserve regression coverage that slow motion/guide are only active in a valid
  preparation phase, while actual collision and scoring remain unchanged.
- Manual check with every serve preset, especially Left and Right: the target locks
  once, player movement is smooth and finite, pose is automatic, default bump works,
  micro-adjustment changes only return direction, and unreachable feedback is clear.

## Non-Goals

- No visible receiving region or continuously retargeted auto-run.
- No teleportation, full automatic return aiming, or bypass of actual collision.
- No changes to training score weights or the collision resolver's assist blend.
