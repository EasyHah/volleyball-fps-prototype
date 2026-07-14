# Full Receive Assist System Design

## Goal

Provide an optional full-assist receive mode that makes fast lateral serves readable
and recoverable. The system locks one stable world contact, classifies whether it is
reachable, handles movement and standard platform preparation automatically, and
leaves the player a small, deliberate window to adjust the return direction.

## Player Experience

- A `Full assist: ON/OFF` button appears with the existing training-assist buttons.
  It is off by default.
- When enabled, a serve with a predicted contact within 0.6 seconds starts a full
  receive sequence automatically; the player does not need to hold the left mouse
  button.
- The system locks one best world contact for the current ball. It does not visibly
  render a receiving area or select a new trajectory contact each frame. The camera
  ground target may shift slightly only to compensate for the camera-attached platform
  origin while yaw changes.
- It requests the configured slow motion and existing outgoing-only fluorescent return
  guide, moves the player toward the compensated ground target at a finite speed,
  raises the arms, and places the tray in a standard centered bump pose facing the
  incoming ball.
- For reachable targets, the camera smoothly yaws toward the locked contact while
  retaining the pitch present at lock time. Because the platform is camera-attached,
  each yaw step recomputes the camera ground target from the fixed world contact and
  rotated platform-origin offset; a step is rejected if that correction would leave
  the near court or could not be reached before the current predicted contact time.
- Before contact, mouse input is accepted only as a small horizontal/vertical return
  angle adjustment. Without input, the ball follows the standard bump direction.
- If the selected point cannot be reached in time or lies beyond the near court, the
  system moves toward the nearest bounded endpoint and shows an explicit
  `Unreachable` receive status. Its UI label never changes to `Preparing` for that
  lock, although the internal preparing phase still requests slow motion, raises the
  arms, and accepts bounded micro-adjustment.
- Turning Full assist off restores the current semi-assisted behavior: holding left
  mouse enters receive control, player movement remains manual, and mouse controls
  the return angle.

## Receive Assist System

Add a pure `ReceiveAssistSystem` in `src/game/`. It owns the receive-sequence state
machine and operates solely on plain values.

The public phase is deliberately small; target locking and the resolved latch are
internal lifecycle state rather than extra UI phases.

```text
startBall -> idle
  -> eligible (incoming trajectory has a descending contact candidate after 0.6 s)
  -> preparing (candidate reaches 0.6 s; lock once, move and pose)
endBall -> idle output with relocking disabled until the next startBall
```

The system consumes player position, near-court bounds, candidate contact times, and
maximum player speed. Candidate times already represent time remaining, so it does not
consume a separate elapsed-time value. Standard-pose composition remains in the pure
`ReceiveAssistPose` module rather than the state machine. The system returns:

- phase and `isUnreachable` feedback;
- an optional locked receiving point;
- an optional bounded movement target;
- whether slow motion and return guide should be requested;
- a small manual-angle limit during the preparing phase.

`startBall()` and `endBall()` gate the lifecycle. In particular, actual contact calls
`endBall()` even though the returned ball remains physically active, preventing its
later descending path from being mistaken for a second incoming receive.

`SceneApp` adapts Three.js vectors, applies the output to the camera/arms, and keeps
the existing physics collision resolver authoritative. The system does not import
Three.js and does not calculate outgoing physics.

## Best Receiving Point

For the current single-ball ballistic predictor, adapt the first eligible descending
crossing into a ground-space player point that puts the centered standard platform
beneath the contact. The reusable state machine accepts multiple candidates for future
predictors, but the current scene supplies one crossing per frame.

Candidate adaptation uses a centered-contact crossing at the standard platform
origin's fixed world height. This matters for a tilted tray: translating an arbitrary
crossing from the tray's old infinite plane changes that plane and can turn the locked
point into a physical miss. The centered crossing remains valid after horizontal
player movement. Preserve the raw desired point for reachability classification: a
point beyond the near-half-court is unreachable even if its clamped boundary point is
close enough. Clamp only the movement endpoint. The selected point is the candidate
with the smallest distance from the player that can be covered before contact using
the configured maximum assist speed. Tie-break by earlier contact time.

When the selected point is not reachable, retain the same locked desired point for
feedback but output the nearest point the player can reach by contact time. The scene
also locks the corresponding world contact until a terminal lifecycle event. For a
reachable lock, yaw compensation derives a camera ground target from that fixed world
contact and the current platform-origin offset; a yaw step is accepted only while the
derived target remains inside court and reachable at maximum assist speed within the
current predicted contact time. This is pose compensation around one contact, not
trajectory retargeting, and eliminates rapid lateral target swapping.

## Integration Rules

- Full assist is active only while its button is enabled and a ball is active.
- While Full assist is enabled, incoming candidate prediction uses a `1.5 s`
  look-ahead even if the shorter return-preview horizon is configured. This makes the
  pre-lock `Ready` state observable before the `0.6 s` preparation threshold.
- It begins preparation at 0.6 seconds before the locked contact. Slow motion and the
  return guide are requested by the same preparation phase rather than independent
  per-feature gates.
- The current `TrajectoryAssistController` remains responsible for time scaling and
  guide enablement. It receives an explicit full-assist preparation request so the
  0.6-second sequence can start independently of the existing tray-radius trigger.
- While a reachable full assist prepares, the camera tracks the locked incoming
  contact in yaw and freezes its lock-time pitch rather than allowing free mouse look.
  The integration compensates the camera ground target for the rotated local platform
  origin and suppresses a yaw step if the compensated target would cross court bounds
  or exceed the remaining movement budget. Mouse deltas update only bounded return
  angles. Unreachable locks keep their bounded movement endpoint without introducing
  additional camera rotation.
- Standard pose resets manual platform offsets and uses a neutral roll plus a fixed
  upward bump pitch. Manual input adds only a smaller bounded delta to this pose.
- Real collision, floor landing, stop, pointer-lock exit, and target selection end the
  current receive lifecycle and immediately clear the locked target, return angles,
  automatic pose, receive feedback, and preparation state. A successful new serve
  starts a fresh lifecycle.
- Existing semi-assisted receive remains unchanged when Full assist is off.

## UI and Feedback

- The Full assist button follows existing `aria-pressed` and disabled-state patterns.
- A compact receive status appears near the existing assessment/assist controls while
  a candidate exists: `Ready` means eligible but not yet locked; `Preparing` is the UI
  label for a reachable lock with automatic movement/pose active; `Unreachable`
  overrides that label for an unreachable lock even though its internal preparing
  behavior still moves toward the bounded endpoint and raises the arms.
- No ground zone, air ring, or additional receiving-area visualization is added.

## Verification

- Unit-test candidate selection, reachability, tie-breaking, lock stability, clamped
  unreachable movement target, 0.6-second activation, and every terminal reset.
- Unit-test standard pose plus bounded manual adjustment composition.
- Unit-test pure Full assist integration, status, target-compensation, and lifecycle
  helpers. `SceneApp` WebGL/DOM orchestration is partially verified in the in-app
  browser rather than claimed as a direct unit test; live pointer movement during
  preparation preserves contact, while forced-unreachable gameplay and explicit
  left/right/high/low landing response remain manual follow-ups.
- Contract-test every fixed serve preset through prediction, centered candidate
  adaptation, the production standard pose/return target, physical platform contact,
  and collision resolution.
- Preserve regression coverage that slow motion/guide are only active in a valid
  preparation phase, while actual collision and scoring remain unchanged.
- Manual check with every serve preset, especially Left and Right: the target locks
  once, player movement is smooth and finite, pose is automatic, default bump works,
  micro-adjustment changes only return direction, and unreachable feedback is clear.

## Non-Goals

- No visible receiving region or auto-run that selects a new trajectory contact after
  lock; small ground-target changes are limited to reachable camera-yaw compensation.
- No teleportation, full automatic return aiming, or bypass of actual collision.
- No changes to training score weights or the collision resolver's assist blend.
