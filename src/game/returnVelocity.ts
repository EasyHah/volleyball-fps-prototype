import { Vector3 } from 'three';

import type { PlatformControl } from '../player/ArmContactSurface';

const BASE_UPWARD_COMPONENT = 0.82;
const REMOTE_PITCH_LIFT = 1.4;
const FORWARD_COMPONENT = -1.9;
const LATERAL_COMPONENT = 1.8;

export const createReceiveTargetVelocity = (
  control: PlatformControl,
  speed: number
): Vector3 => new Vector3(
  -control.lateralOffset * LATERAL_COMPONENT,
  BASE_UPWARD_COMPONENT + control.remotePitch * REMOTE_PITCH_LIFT,
  FORWARD_COMPONENT
).normalize().multiplyScalar(speed);
