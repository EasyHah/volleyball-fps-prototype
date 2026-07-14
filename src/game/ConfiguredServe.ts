import { Vector3 } from 'three';

import type { ServePresetConfig, ServeRange } from './ServePresets';

const SERVE_GRAVITY = -9.8;

export interface ConfiguredServe {
  readonly start: Vector3;
  readonly target: Vector3;
  readonly velocity: Vector3;
  readonly flightTime: number;
  readonly requestedSpeed: number;
}

const isValidRange = (range: ServeRange, requirePositive = false): boolean => (
  Number.isFinite(range.min)
  && Number.isFinite(range.max)
  && range.min <= range.max
  && (!requirePositive || range.min > 0)
);

const isValidConfig = (config: ServePresetConfig): boolean => (
  isValidRange(config.originX)
  && isValidRange(config.originY)
  && isValidRange(config.originZ)
  && isValidRange(config.targetX)
  && isValidRange(config.targetY)
  && isValidRange(config.targetZ)
  && isValidRange(config.speed, true)
  && isValidRange(config.flightTime, true)
);

const sampleRange = (range: ServeRange, random: () => number): number | null => {
  const sample = random();
  if (!Number.isFinite(sample)) {
    return null;
  }
  return range.min + Math.min(1, Math.max(0, sample)) * (range.max - range.min);
};

/**
 * Creates an exact constant-gravity trajectory to a fixed world-space target.
 * The serve policy is deliberately independent of the player's current tray
 * position. The target and sampled flight time are authoritative: normalizing
 * velocity to a requested speed would move the arrival point. `requestedSpeed`
 * remains on the result so callers can expose or retune that preset policy
 * independently.
 */
export const createConfiguredServe = (
  config: ServePresetConfig,
  random: () => number = Math.random
): ConfiguredServe | null => {
  if (!isValidConfig(config)) {
    return null;
  }

  const values = [
    sampleRange(config.originX, random),
    sampleRange(config.originY, random),
    sampleRange(config.originZ, random),
    sampleRange(config.targetX, random),
    sampleRange(config.targetY, random),
    sampleRange(config.targetZ, random),
    sampleRange(config.speed, random),
    sampleRange(config.flightTime, random)
  ];
  if (values.some((value) => value === null)) {
    return null;
  }

  const [originX, originY, originZ, targetX, targetY, targetZ, requestedSpeed, flightTime] = values as number[];
  const start = new Vector3(originX, originY, originZ);
  const target = new Vector3(targetX, targetY, targetZ);
  const displacement = target.clone().sub(start);
  const velocity = new Vector3(
    displacement.x / flightTime,
    (displacement.y - 0.5 * SERVE_GRAVITY * flightTime ** 2) / flightTime,
    displacement.z / flightTime
  );

  return {
    start,
    target,
    velocity,
    flightTime,
    requestedSpeed
  };
};
