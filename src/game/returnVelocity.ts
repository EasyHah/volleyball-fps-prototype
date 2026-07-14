import { Vector3 } from 'three';

import type { PlatformControl } from '../player/ArmContactSurface';
import { FULL_ASSIST_MANUAL_ANGLE_LIMIT } from './ReceiveAssistPose';

const BASE_UPWARD_COMPONENT = 0.82;
const REMOTE_PITCH_LIFT = 1.4;
const FORWARD_COMPONENT = -1.9;
const LATERAL_COMPONENT = 1.8;
const MIN_TARGET_FLIGHT_SECONDS = 0.72;
const MAX_TARGET_FLIGHT_SECONDS = 1.15;
const BASE_TARGET_FLIGHT_SECONDS = 0.72;
const TARGET_FLIGHT_SECONDS_PER_METRE = 0.07;
const MAX_MANUAL_LANDING_OFFSET = 0.85;

export interface TargetedReceiveVelocityInput {
  origin: { x: number; y: number; z: number };
  target: { x: number; z: number };
  gravity: number;
  linearDamping: number;
  ballRadius: number;
  horizontalAngle: number;
  verticalAngle: number;
}

const clamp = (value: number, min: number, max: number): number => (
  Math.min(max, Math.max(min, value))
);

const isFinitePoint = (point: { x: number; z: number }): boolean => (
  Number.isFinite(point.x) && Number.isFinite(point.z)
);

const displacementFactor = (linearDamping: number, timeSeconds: number): {
  velocity: number;
  gravity: number;
} => {
  const dampingRate = -60 * Math.log(linearDamping);
  if (Math.abs(dampingRate) < 1e-8) {
    return { velocity: timeSeconds, gravity: timeSeconds ** 2 / 2 };
  }
  const velocity = (1 - Math.exp(-dampingRate * timeSeconds)) / dampingRate;
  return {
    velocity,
    gravity: (timeSeconds - velocity) / dampingRate
  };
};

export const createReceiveTargetVelocity = (
  control: PlatformControl,
  speed: number
): Vector3 => new Vector3(
  -control.inwardRoll * LATERAL_COMPONENT,
  BASE_UPWARD_COMPONENT + control.remotePitch * REMOTE_PITCH_LIFT,
  FORWARD_COMPONENT
).normalize().multiplyScalar(speed);

/**
 * Solves a damped ballistic return toward the active training target. Manual
 * angles shift the requested landing point in target-relative lateral/depth
 * directions, while zero input aims at the target centre.
 */
export const createTargetedReceiveVelocity = (
  input: TargetedReceiveVelocityInput
): Vector3 | null => {
  if (
    !isFinitePoint(input.origin)
    || !Number.isFinite(input.origin.y)
    || !isFinitePoint(input.target)
    || !Number.isFinite(input.gravity)
    || !Number.isFinite(input.linearDamping)
    || input.linearDamping <= 0
    || !Number.isFinite(input.ballRadius)
    || input.ballRadius < 0
    || !Number.isFinite(input.horizontalAngle)
    || !Number.isFinite(input.verticalAngle)
  ) {
    return null;
  }

  const baseDeltaX = input.target.x - input.origin.x;
  const baseDeltaZ = input.target.z - input.origin.z;
  const baseDistance = Math.hypot(baseDeltaX, baseDeltaZ);
  const forwardX = baseDistance > Number.EPSILON ? baseDeltaX / baseDistance : 0;
  const forwardZ = baseDistance > Number.EPSILON ? baseDeltaZ / baseDistance : -1;
  const rightX = -forwardZ;
  const rightZ = forwardX;
  const horizontalScale = clamp(
    input.horizontalAngle / FULL_ASSIST_MANUAL_ANGLE_LIMIT,
    -1,
    1
  );
  const verticalScale = clamp(
    input.verticalAngle / FULL_ASSIST_MANUAL_ANGLE_LIMIT,
    -1,
    1
  );
  const lateralOffset = -horizontalScale * MAX_MANUAL_LANDING_OFFSET;
  const depthOffset = verticalScale * MAX_MANUAL_LANDING_OFFSET;
  const adjustedTargetX = input.target.x + rightX * lateralOffset + forwardX * depthOffset;
  const adjustedTargetZ = input.target.z + rightZ * lateralOffset + forwardZ * depthOffset;
  const deltaX = adjustedTargetX - input.origin.x;
  const deltaZ = adjustedTargetZ - input.origin.z;
  const horizontalDistance = Math.hypot(deltaX, deltaZ);
  const flightTime = clamp(
    BASE_TARGET_FLIGHT_SECONDS + horizontalDistance * TARGET_FLIGHT_SECONDS_PER_METRE,
    MIN_TARGET_FLIGHT_SECONDS,
    MAX_TARGET_FLIGHT_SECONDS
  );
  const factor = displacementFactor(input.linearDamping, flightTime);
  if (
    !Number.isFinite(factor.velocity)
    || factor.velocity <= Number.EPSILON
    || !Number.isFinite(factor.gravity)
  ) {
    return null;
  }

  const targetY = input.ballRadius;
  const velocity = new Vector3(
    deltaX / factor.velocity,
    (targetY - input.origin.y - input.gravity * factor.gravity) / factor.velocity,
    deltaZ / factor.velocity
  );
  return velocity.toArray().every(Number.isFinite) ? velocity : null;
};
