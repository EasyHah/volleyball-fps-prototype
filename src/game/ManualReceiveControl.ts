export interface ManualReceiveControl {
  horizontalAngle: number;
  verticalAngle: number;
}

export interface ManualReceiveControlOptions {
  sensitivity: number;
  maxAngle: number;
}

export interface ReceiveLookDelta {
  x: number;
  y: number;
}

const clamp = (value: number, maximum: number): number => Math.min(maximum, Math.max(-maximum, value));

export const resetManualReceiveControl = (): ManualReceiveControl => ({
  horizontalAngle: 0,
  verticalAngle: 0
});

export const updateManualReceiveControl = (
  current: ManualReceiveControl,
  delta: ReceiveLookDelta,
  options: ManualReceiveControlOptions
): ManualReceiveControl => {
  if (
    !Number.isFinite(current.horizontalAngle)
    || !Number.isFinite(current.verticalAngle)
    || !Number.isFinite(options.sensitivity)
    || !Number.isFinite(options.maxAngle)
    || options.sensitivity < 0
    || options.maxAngle < 0
  ) {
    return resetManualReceiveControl();
  }

  return {
    horizontalAngle: clamp(
      current.horizontalAngle + (Number.isFinite(delta.x) ? delta.x * options.sensitivity : 0),
      options.maxAngle
    ),
    verticalAngle: clamp(
      current.verticalAngle - (Number.isFinite(delta.y) ? delta.y * options.sensitivity : 0),
      options.maxAngle
    )
  };
};
