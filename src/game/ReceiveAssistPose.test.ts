import { describe, expect, test } from 'vitest';

import {
  FULL_ASSIST_MANUAL_ANGLE_LIMIT,
  FULL_ASSIST_STANDARD_PITCH,
  createFullAssistPlatformPose
} from './ReceiveAssistPose';

describe('full assist platform pose', () => {
  test('uses the standard bump pose without manual input', () => {
    expect(createFullAssistPlatformPose({ horizontalAngle: 0, verticalAngle: 0 })).toEqual({
      lateralOffset: 0,
      verticalOffset: 0,
      inwardRoll: 0,
      remotePitch: FULL_ASSIST_STANDARD_PITCH
    });
  });

  test('clamps valid manual angles around the standard bump pose', () => {
    expect(createFullAssistPlatformPose({ horizontalAngle: 0.4, verticalAngle: -0.4 })).toEqual({
      lateralOffset: 0,
      verticalOffset: 0,
      inwardRoll: FULL_ASSIST_MANUAL_ANGLE_LIMIT,
      remotePitch: 0.06
    });
  });

  test('falls back to the standard pose for invalid manual angles', () => {
    expect(createFullAssistPlatformPose({ horizontalAngle: Number.NaN, verticalAngle: 0 })).toEqual({
      lateralOffset: 0,
      verticalOffset: 0,
      inwardRoll: 0,
      remotePitch: FULL_ASSIST_STANDARD_PITCH
    });
  });

  test('clamps both adjustment directions symmetrically', () => {
    expect(createFullAssistPlatformPose({ horizontalAngle: -1, verticalAngle: 1 })).toEqual({
      lateralOffset: 0,
      verticalOffset: 0,
      inwardRoll: -FULL_ASSIST_MANUAL_ANGLE_LIMIT,
      remotePitch: FULL_ASSIST_STANDARD_PITCH + FULL_ASSIST_MANUAL_ANGLE_LIMIT
    });
  });

  test('treats infinite adjustment as invalid', () => {
    expect(createFullAssistPlatformPose({ horizontalAngle: 0, verticalAngle: Infinity })).toEqual({
      lateralOffset: 0,
      verticalOffset: 0,
      inwardRoll: 0,
      remotePitch: FULL_ASSIST_STANDARD_PITCH
    });
  });
});
