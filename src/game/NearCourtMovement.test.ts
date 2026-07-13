import { describe, expect, test } from 'vitest';

import { clampToNearCourt, NEAR_COURT_BOUNDS } from './NearCourtMovement';

describe('NearCourtMovement', () => {
  test('defines the near half-court with line and net safety margins', () => {
    expect(NEAR_COURT_BOUNDS).toEqual({ minX: -4.25, maxX: 4.25, minZ: -3.5, maxZ: 4.5 });
  });

  test('keeps positions inside the near court unchanged', () => {
    expect(clampToNearCourt({ x: 1.5, z: 2 })).toEqual({ x: 1.5, z: 2 });
  });

  test('clamps all four court boundaries independently', () => {
    expect(clampToNearCourt({ x: 9, z: -9 })).toEqual({ x: 4.25, z: -3.5 });
    expect(clampToNearCourt({ x: -9, z: 9 })).toEqual({ x: -4.25, z: 4.5 });
  });

  test('uses a safe central position for non-finite input', () => {
    expect(clampToNearCourt({ x: Number.NaN, z: Infinity })).toEqual({ x: 0, z: 0.5 });
  });
});
