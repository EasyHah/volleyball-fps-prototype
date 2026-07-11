import { describe, expect, test } from 'vitest';

import { createReceiveTargetVelocity } from './returnVelocity';

describe('createReceiveTargetVelocity', () => {
  test('returns left-side platforms toward the opposite opponent side', () => {
    const velocity = createReceiveTargetVelocity({
      lateralOffset: -0.3,
      verticalOffset: 0,
      inwardRoll: 0,
      remotePitch: 0
    }, 8);

    expect(velocity.z).toBeLessThan(0);
    expect(velocity.y).toBeGreaterThan(0);
    expect(velocity.x).toBeGreaterThan(0);
  });

  test('mirrors the lateral return for a right-side platform', () => {
    const velocity = createReceiveTargetVelocity({
      lateralOffset: 0.3,
      verticalOffset: 0,
      inwardRoll: 0,
      remotePitch: 0
    }, 8);

    expect(velocity.x).toBeLessThan(0);
  });
});
