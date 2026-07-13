import { describe, expect, test } from 'vitest';

import { updateSemiAssistedReceive } from './SemiAssistedReceiveController';

const limits = { maxLateralOffset: 0.42, maxVerticalOffset: 0.34 };

describe('updateSemiAssistedReceive', () => {
  test('smoothly approaches a reachable platform target', () => {
    const result = updateSemiAssistedReceive({
      current: { lateralOffset: 0, verticalOffset: 0 },
      target: { lateralOffset: 0.3, verticalOffset: -0.2 },
      limits,
      smoothingPerSecond: 10,
      deltaSeconds: 1 / 60
    });

    expect(result.reachable).toBe(true);
    expect(result.lateralOffset).toBeGreaterThan(0);
    expect(result.lateralOffset).toBeLessThan(0.3);
    expect(result.verticalOffset).toBeLessThan(0);
    expect(result.verticalOffset).toBeGreaterThan(-0.2);
  });

  test('clamps unreachable targets before smoothing', () => {
    const result = updateSemiAssistedReceive({
      current: { lateralOffset: 0.42, verticalOffset: -0.34 },
      target: { lateralOffset: 2, verticalOffset: -2 },
      limits,
      smoothingPerSecond: 100,
      deltaSeconds: 1
    });

    expect(result).toEqual({
      lateralOffset: 0.42,
      verticalOffset: -0.34,
      reachable: false
    });
  });

  test('keeps valid current offsets unchanged with a zero delta', () => {
    expect(updateSemiAssistedReceive({
      current: { lateralOffset: 0.1, verticalOffset: -0.2 },
      target: { lateralOffset: 0.3, verticalOffset: 0.2 },
      limits,
      smoothingPerSecond: 10,
      deltaSeconds: 0
    })).toEqual({ lateralOffset: 0.1, verticalOffset: -0.2, reachable: true });
  });

  test('resets invalid input to safe offsets', () => {
    expect(updateSemiAssistedReceive({
      current: { lateralOffset: Number.NaN, verticalOffset: 0 },
      target: { lateralOffset: 0, verticalOffset: 0 },
      limits,
      smoothingPerSecond: 10,
      deltaSeconds: 1 / 60
    })).toEqual({ lateralOffset: 0, verticalOffset: 0, reachable: false });
  });
});
