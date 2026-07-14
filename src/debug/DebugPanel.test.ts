import { Vector3 } from 'three';
import { describe, expect, test } from 'vitest';

import { DEFAULT_PARAMS, formatDebugPoint } from './DebugPanel';

describe('DebugPanel helpers', () => {
  test('exports shared default tuning params', () => {
    expect(DEFAULT_PARAMS).toMatchObject({
      gravity: -9.8,
      linearDamping: 0.9995,
      lookSensitivity: 0.002,
      visualLockStrength: 0.45,
      bounceStrength: 0.85,
      assistCorrection: 0.35,
      surfacePitch: 18,
      surfaceWidth: 1.35,
      surfaceHeight: 0.52,
      serveSpeed: 8.5,
      slowMotionScale: 0.35,
      fullAssistPullStrength: 0.35,
      fullAssistMouseSensitivityScale: 0.6,
      fullAssistResidualErrorScale: 0.65,
      fullAssistManualCorrectionRange: 0.85,
      trajectoryAssistRadius: 1,
      trajectoryTriggerLeadTime: 0.25,
      trajectoryAssistTime: 0.5,
      trajectorySampleInterval: 1 / 30
    });
  });

  test('formats contact point coordinates for the HUD', () => {
    expect(formatDebugPoint(null)).toBe('-');
    expect(formatDebugPoint(new Vector3(1, 2.345, -0.004))).toBe('1.00, 2.35, -0.00');
  });
});
