export interface ReceiveOffsets {
  lateralOffset: number;
  verticalOffset: number;
}

export interface ReceiveOffsetLimits {
  maxLateralOffset: number;
  maxVerticalOffset: number;
}

export interface SemiAssistedReceiveInput {
  current: ReceiveOffsets;
  target: ReceiveOffsets;
  limits: ReceiveOffsetLimits;
  smoothingPerSecond: number;
  deltaSeconds: number;
}

export interface SemiAssistedReceiveResult extends ReceiveOffsets {
  reachable: boolean;
}

const clamp = (value: number, maximum: number): number => Math.min(maximum, Math.max(-maximum, value));

const isFiniteOffsets = (value: ReceiveOffsets): boolean => (
  Number.isFinite(value.lateralOffset) && Number.isFinite(value.verticalOffset)
);

export const updateSemiAssistedReceive = (
  input: SemiAssistedReceiveInput
): SemiAssistedReceiveResult => {
  const { current, target, limits, smoothingPerSecond, deltaSeconds } = input;
  if (
    !isFiniteOffsets(current)
    || !isFiniteOffsets(target)
    || !Number.isFinite(limits.maxLateralOffset)
    || !Number.isFinite(limits.maxVerticalOffset)
    || limits.maxLateralOffset < 0
    || limits.maxVerticalOffset < 0
    || !Number.isFinite(smoothingPerSecond)
    || smoothingPerSecond < 0
    || !Number.isFinite(deltaSeconds)
    || deltaSeconds < 0
  ) {
    return { lateralOffset: 0, verticalOffset: 0, reachable: false };
  }

  const reachable = Math.abs(target.lateralOffset) <= limits.maxLateralOffset
    && Math.abs(target.verticalOffset) <= limits.maxVerticalOffset;
  const lateralTarget = clamp(target.lateralOffset, limits.maxLateralOffset);
  const verticalTarget = clamp(target.verticalOffset, limits.maxVerticalOffset);
  const alpha = 1 - Math.exp(-smoothingPerSecond * deltaSeconds);

  return {
    lateralOffset: current.lateralOffset + (lateralTarget - current.lateralOffset) * alpha,
    verticalOffset: current.verticalOffset + (verticalTarget - current.verticalOffset) * alpha,
    reachable
  };
};
