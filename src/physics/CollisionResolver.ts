import { Vector3 } from 'three';

import type { CollisionInput, CollisionResult } from '../types/contact';
import {
  angleBetweenDeg,
  createPlayerForward,
  createWorldUp,
  lerpVector,
  reflectVector,
  safeNormalize
} from '../math/vector';

const MIN_PENETRATION_CORRECTION = 0.02;

const createMissResult = (velocity: Vector3): CollisionResult => ({
  hit: false,
  contactPoint: null,
  outgoingVelocity: velocity.clone(),
  penetrationCorrection: new Vector3(0, 0, 0),
  incidenceAngleDeg: null
});

export function resolveBallSurfaceCollision(input: CollisionInput): CollisionResult {
  const {
    previousPosition,
    nextPosition,
    velocity,
    radius,
    surface,
    params,
    assistedTargetVelocity
  } = input;

  if (!surface.active) {
    return createMissResult(velocity);
  }

  const normal = safeNormalize(surface.normal, createWorldUp());
  const normalVelocity = velocity.dot(normal);

  if (normalVelocity >= 0) {
    return createMissResult(velocity);
  }

  const startDistance = previousPosition.clone().sub(surface.origin).dot(normal);
  const endDistance = nextPosition.clone().sub(surface.origin).dot(normal);
  const adjustedStartDistance = startDistance - radius;
  const adjustedEndDistance = endDistance - radius;

  // The center must reach the radius-offset plane (just touching) this frame.
  // The relaxed branch also catches a platform that sweeps onto an already-close
  // ball — where the center starts the frame already within contact range — so
  // moving the platform with the view no longer silently drops the contact.
  let crossingAlpha: number;
  if (adjustedStartDistance >= 0 && adjustedEndDistance <= 0) {
    const distanceDelta = adjustedEndDistance - adjustedStartDistance;
    crossingAlpha = Math.abs(distanceDelta) < Number.EPSILON
      ? 0
      : -adjustedStartDistance / distanceDelta;
  } else if (adjustedStartDistance < 0 && startDistance >= 0) {
    crossingAlpha = 0;
  } else {
    return createMissResult(velocity);
  }

  if (crossingAlpha < 0 || crossingAlpha > 1) {
    return createMissResult(velocity);
  }

  const centerAtCrossing = previousPosition.clone().lerp(nextPosition, crossingAlpha);
  const contactPoint = centerAtCrossing.clone().sub(normal.clone().multiplyScalar(radius));
  const relativeContactPoint = contactPoint.clone().sub(surface.origin);
  const right = safeNormalize(surface.right, createPlayerForward());
  const up = safeNormalize(surface.up, createWorldUp());
  const horizontalOffset = relativeContactPoint.dot(right);
  const verticalOffset = relativeContactPoint.dot(up);

  // Inflate the rectangle by the ball radius: a sphere touches an edge while its
  // center is still up to one radius outside it. Without this, near-edge contacts
  // tunnel through the plane and never register as a hit.
  const halfWidth = surface.width / 2 + radius;
  const halfHeight = surface.height / 2 + radius;
  if (Math.abs(horizontalOffset) > halfWidth || Math.abs(verticalOffset) > halfHeight) {
    return createMissResult(velocity);
  }

  // Simple bounce: mirror the velocity about the contact normal (angle of
  // incidence = angle of reflection), scaled by bounceStrength for energy loss.
  // With the tray facing up, this naturally lifts a dropping ball — no extra
  // upward bias needed. The assist then steers it toward the gaze direction.
  const reflectedVelocity = reflectVector(velocity, normal)
    .multiplyScalar(params.bounceStrength);
  const outgoingVelocity = lerpVector(
    reflectedVelocity,
    assistedTargetVelocity,
    params.assistCorrection
  );

  // Depenetrate by the actual overlap (radius - endDistance). Do not cap at one
  // radius: deep frame steps can leave the ball center behind the plane, and a
  // capped push keeps it embedded for the next frame.
  const penetrationDepth = Math.max(MIN_PENETRATION_CORRECTION, radius - endDistance);

  return {
    hit: true,
    contactPoint,
    outgoingVelocity,
    penetrationCorrection: normal.clone().multiplyScalar(penetrationDepth),
    incidenceAngleDeg: angleBetweenDeg(velocity.clone().negate(), normal)
  };
}
