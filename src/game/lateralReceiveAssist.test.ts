import { describe, expect, test } from 'vitest';

import { applyLateralReceiveAssist } from './lateralReceiveAssist';

describe('applyLateralReceiveAssist', () => {
  test('moves gently toward the ball lateral position', () => {
    expect(applyLateralReceiveAssist(0, 2, 1)).toBeCloseTo(0.45);
    expect(applyLateralReceiveAssist(0, -2, 1)).toBeCloseTo(-0.45);
  });

  test('honors the court lateral boundary', () => {
    expect(applyLateralReceiveAssist(4.5, 9, 1)).toBe(4.6);
  });
});
