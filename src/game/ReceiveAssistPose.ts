export interface FullAssistManualAngles {
  horizontalAngle: number;
  verticalAngle: number;
}

// This is structurally compatible with the arm platform control without coupling game rules to Three.js.
export interface FullAssistPlatformPose {
  lateralOffset: number;
  verticalOffset: number;
  inwardRoll: number;
  remotePitch: number;
}

export const FULL_ASSIST_STANDARD_PITCH = 0.18;
export const FULL_ASSIST_MANUAL_ANGLE_LIMIT = 0.12;

const clampManualAngle = (value: number): number => Math.min(
  FULL_ASSIST_MANUAL_ANGLE_LIMIT,
  Math.max(-FULL_ASSIST_MANUAL_ANGLE_LIMIT, value)
);

const createStandardPose = (): FullAssistPlatformPose => ({
  lateralOffset: 0,
  verticalOffset: 0,
  inwardRoll: 0,
  remotePitch: FULL_ASSIST_STANDARD_PITCH
});

export const createFullAssistPlatformPose = (
  angles: FullAssistManualAngles
): FullAssistPlatformPose => {
  if (!Number.isFinite(angles.horizontalAngle) || !Number.isFinite(angles.verticalAngle)) {
    return createStandardPose();
  }

  const horizontalAngle = clampManualAngle(angles.horizontalAngle);
  const verticalAngle = clampManualAngle(angles.verticalAngle);

  return {
    lateralOffset: 0,
    verticalOffset: 0,
    inwardRoll: horizontalAngle,
    remotePitch: FULL_ASSIST_STANDARD_PITCH + verticalAngle
  };
};
