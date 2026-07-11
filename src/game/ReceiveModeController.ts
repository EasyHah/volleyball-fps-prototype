import type { Quaternion, Vector3 } from 'three';

export type ReceiveMode = 'freeLook' | 'receive';

export const MAX_HORIZONTAL_ANGLE_DEG = 25;
export const MAX_UPWARD_ANGLE_DEG = 30;
export const MAX_DOWNWARD_ANGLE_DEG = 5;

const DEG_TO_RAD = Math.PI / 180;
const MAX_HORIZONTAL_ANGLE = MAX_HORIZONTAL_ANGLE_DEG * DEG_TO_RAD;
const MAX_UPWARD_ANGLE = MAX_UPWARD_ANGLE_DEG * DEG_TO_RAD;
const MAX_DOWNWARD_ANGLE = MAX_DOWNWARD_ANGLE_DEG * DEG_TO_RAD;

export class ReceiveModeController {
  update(
    ballPosition: Vector3,
    cameraPosition: Vector3,
    cameraQuaternion: Quaternion
  ): ReceiveMode {
    const localDirection = ballPosition.clone().sub(cameraPosition);
    if (localDirection.lengthSq() === 0) {
      return 'freeLook';
    }

    localDirection.normalize().applyQuaternion(cameraQuaternion.clone().invert());
    if (localDirection.z >= 0) {
      return 'freeLook';
    }

    const horizontalAngle = Math.abs(Math.atan2(localDirection.x, -localDirection.z));
    const verticalAngle = Math.atan2(
      localDirection.y,
      Math.hypot(localDirection.x, localDirection.z)
    );

    return horizontalAngle < MAX_HORIZONTAL_ANGLE
      && verticalAngle <= MAX_UPWARD_ANGLE
      && verticalAngle >= -MAX_DOWNWARD_ANGLE
      ? 'receive'
      : 'freeLook';
  }
}
