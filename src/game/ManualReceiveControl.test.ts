import { describe, expect, test } from 'vitest';

import {
  resetManualReceiveControl,
  updateManualReceiveControl
} from './ManualReceiveControl';

describe('manual receive control', () => {
  test('maps mouse deltas to bounded horizontal and vertical return angles', () => {
    expect(updateManualReceiveControl(
      { horizontalAngle: 0, verticalAngle: 0 },
      { x: 100, y: -50 },
      { sensitivity: 0.0022, maxAngle: 0.42 }
    )).toEqual({ horizontalAngle: 0.22, verticalAngle: 0.11 });
  });

  test('clamps changes and ignores invalid deltas', () => {
    expect(updateManualReceiveControl(
      { horizontalAngle: 0.4, verticalAngle: -0.4 },
      { x: 1000, y: Number.NaN },
      { sensitivity: 0.0022, maxAngle: 0.42 }
    )).toEqual({ horizontalAngle: 0.42, verticalAngle: -0.4 });
  });

  test('resets both manual angles', () => {
    expect(resetManualReceiveControl()).toEqual({ horizontalAngle: 0, verticalAngle: 0 });
  });
});
