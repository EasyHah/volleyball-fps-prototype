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

const createNullContactPoint = (): Vector3 => null as unknown as Vector3;

const createNullIncidenceAngle = (): number => null as unknown as number;

const createMissResult = (velocity: Vector3): CollisionResult => ({
  hit: false,
  contactPoint: createNullContactPoint(),
  outgoingVelocity: velocity.clone(),
  penetrationCorrection: new Vector3(0, 0, 0),
  incidenceAngleDeg: createNullIncidenceAngle()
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
  const startDistance = previousPosition.clone().sub(surface.origin).dot(normal);
  const endDistance = nextPosition.clone().sub(surface.origin).dot(normal);
  const crossingDistance = Math.max(radius, 0);
  const adjustedStartDistance = startDistance - crossingDistance;
  const adjustedEndDistance = endDistance - crossingDistance;
  const distanceDelta = adjustedEndDistance - adjustedStartDistance;

  if (Math.abs(distanceDelta) < Number.EPSILON || adjustedStartDistance * adjustedEndDistance > 0) {
    return createMissResult(velocity);
  }

  const crossingAlpha = -adjustedStartDistance / distanceDelta;

  if (crossingAlpha < 0 || crossingAlpha > 1) {
    return createMissResult(velocity);
  }

  const centerAtCrossing = previousPosition.clone().lerp(nextPosition, crossingAlpha);
  const contactPoint = centerAtCrossing.clone().sub(normal.clone().multiplyScalar(crossingDistance));
  const relativeContactPoint = contactPoint.clone().sub(surface.origin);
  const right = safeNormalize(surface.right, createPlayerForward());
  const up = safeNormalize(surface.up, createWorldUp());
  const horizontalOffset = relativeContactPoint.dot(right);
  const verticalOffset = relativeContactPoint.dot(up);

  if (Math.abs(horizontalOffset) > surface.width / 2 || Math.abs(verticalOffset) > surface.height / 2) {
    return createMissResult(velocity);
  }

  const reflectedVelocity = reflectVector(velocity, normal)
    .multiplyScalar(params.bounceStrength)
    .add(new Vector3(0, params.liftBias, 0));
  const outgoingVelocity = lerpVector(
    reflectedVelocity,
    assistedTargetVelocity,
    params.assistCorrection
  );

  return {
    hit: true,
    contactPoint,
    outgoingVelocity,
    penetrationCorrection: normal.clone().multiplyScalar(Math.max(radius, MIN_PENETRATION_CORRECTION)),
    incidenceAngleDeg: angleBetweenDeg(velocity, normal)
  };
}
