import { describe, expect, test } from 'vitest';

import { findFloorLanding } from './floorLanding';

describe('findFloorLanding', () => {
  test('interpolates the ball center location at a downward floor crossing', () => {
    expect(findFloorLanding(
      { x: 1, y: 2, z: -4 },
      { x: 5, y: -2, z: 4 },
      0.5
    )).toEqual({ x: 2.5, z: -1 });
  });

  test('returns null when the previous frame is already at or below the floor', () => {
    expect(findFloorLanding(
      { x: 1, y: 0.5, z: 2 },
      { x: 3, y: -1, z: 4 },
      0.5
    )).toBeNull();
  });

  test('returns null for an upward movement that does not cross downward', () => {
    expect(findFloorLanding(
      { x: 1, y: 1, z: 2 },
      { x: 3, y: 2, z: 4 },
      0.5
    )).toBeNull();
  });

  test('reports a crossing when the next frame is exactly on the floor', () => {
    expect(findFloorLanding(
      { x: 0, y: 1.5, z: 0 },
      { x: 4, y: 0.5, z: 8 },
      0.5
    )).toEqual({ x: 4, z: 8 });
  });
});
