import { describe, expect, test } from 'vitest';

import {
  adaptFullReceiveAssistCandidate,
  createFullAssistResidualFromContact,
  getFullReceiveAssistPredictionHorizon,
  getPlatformGroundCaptureExtent,
  getReceiveAssistStatus,
  isFullReceiveCollisionAssistActive,
  isFullReceiveAssistTargetReachable,
  lockFullReceiveContactPoint,
  moveWithReceiveAssistPull,
  moveTowardReceiveAssistTarget,
  resolveFullReceiveAssistPlayerTarget
} from './FullReceiveAssistIntegration';
import type { ReceiveAssistResult } from './ReceiveAssistSystem';
import type { PredictedSurfaceSnapshot, PredictedTrajectorySample } from './PredictedPlatformContact';

const bounds = { minX: -4, maxX: 4, minZ: -3, maxZ: 3 };
const surface: PredictedSurfaceSnapshot = {
  origin: { x: 0.4, y: 1.3, z: -0.2 },
  normal: { x: 0, y: 1, z: 0 },
  right: { x: 1, y: 0, z: 0 },
  up: { x: 0, y: 0, z: 1 },
  width: 1.35,
  height: 0.52
};
const samples: PredictedTrajectorySample[] = [
  { timeSeconds: 0, position: { x: 2, y: 2, z: -1 }, velocity: { x: 0, y: -2, z: 0 } },
  { timeSeconds: 0.5, position: { x: 2, y: 1, z: -1 }, velocity: { x: 0, y: -2, z: 0 } }
];

const result = (overrides: Partial<ReceiveAssistResult>): ReceiveAssistResult => ({
  phase: 'idle',
  lockedTarget: null,
  movementTarget: null,
  isUnreachable: false,
  requestTrajectoryAssist: false,
  manualAngleLimit: 0,
  ...overrides
});

describe('full receive assist integration helpers', () => {
  test('adapts a centered predicted contact into a desired player target', () => {
    expect(adaptFullReceiveAssistCandidate({
      samples,
      surface,
      ballRadius: 0.2,
      player: { x: 0, z: 0 }
    })).toEqual({
      candidate: {
        timeSeconds: expect.closeTo(0.25),
        playerTarget: { x: 1.6, z: -0.8 }
      },
      contactPoint: { x: 2, y: 1.3, z: -1 }
    });
  });

  test('returns no candidate when the incoming path never reaches receive height', () => {
    expect(adaptFullReceiveAssistCandidate({
      samples: samples.map((sample) => ({
        ...sample,
        position: { ...sample.position, y: sample.position.y + 3 }
      })),
      surface,
      ballRadius: 0.2,
      player: { x: 0, z: 0 }
    })).toBeNull();
  });

  test('keeps the desired player target outside court bounds for unreachable classification', () => {
    const adapted = adaptFullReceiveAssistCandidate({
      samples: samples.map((sample) => ({
        ...sample,
        position: { ...sample.position, x: 8 }
      })),
      surface,
      ballRadius: 0.2,
      player: { x: 0, z: 0 }
    });

    expect(adapted?.candidate.playerTarget.x).toBeGreaterThan(bounds.maxX);
  });

  test('uses the full-assist look-ahead horizon so Ready precedes the 0.6 second lock', () => {
    expect(getFullReceiveAssistPredictionHorizon(0.5, true, 1.5)).toBe(1.5);
    expect(getFullReceiveAssistPredictionHorizon(2, true, 1.5)).toBe(2);
    expect(getFullReceiveAssistPredictionHorizon(0.5, false, 1.5)).toBe(0.5);
  });

  test('moves at finite speed without overshooting and clamps to court bounds', () => {
    expect(moveTowardReceiveAssistTarget({
      player: { x: 0, z: 0 },
      target: { x: 3, z: 0 },
      maximumMoveSpeed: 5,
      deltaSeconds: 0.1,
      courtBounds: bounds
    })).toEqual({ x: 0.5, z: 0 });
    expect(moveTowardReceiveAssistTarget({
      player: { x: 3.9, z: 0 },
      target: { x: 8, z: 0 },
      maximumMoveSpeed: 5,
      deltaSeconds: 1,
      courtBounds: bounds
    })).toEqual({ x: 4, z: 0 });
  });

  test('nudges toward the receive target with no player input', () => {
    expect(moveWithReceiveAssistPull({
      player: { x: 0, z: 0 },
      movementDirection: { x: 0, z: 0 },
      target: { x: 4, z: 0 },
      moveSpeed: 4.4,
      pullStrength: 0.35,
      deltaSeconds: 0.5,
      courtBounds: bounds
    })).toEqual({ x: 0.77, z: 0 });
  });

  test('lets opposite player input fully overcome the full-assist pull', () => {
    const next = moveWithReceiveAssistPull({
      player: { x: 0, z: 0 },
      movementDirection: { x: -1, z: 0 },
      target: { x: 4, z: 0 },
      moveSpeed: 4.4,
      pullStrength: 0.35,
      deltaSeconds: 0.5,
      courtBounds: bounds
    });

    expect(next.x).toBeCloseTo(-2.2);
    expect(next.z).toBeCloseTo(0);
  });

  test('keeps aligned input inside the normal movement budget', () => {
    const next = moveWithReceiveAssistPull({
      player: { x: 0, z: 0 },
      movementDirection: { x: 1, z: 0 },
      target: { x: 4, z: 0 },
      moveSpeed: 4.4,
      pullStrength: 0.35,
      deltaSeconds: 0.5,
      courtBounds: bounds
    });

    expect(next.x).toBeCloseTo(2.2);
    expect(next.z).toBeCloseTo(0);
  });

  test('recomputes the player target when camera yaw changes the platform origin offset', () => {
    const contactPoint = { x: 2, y: 1.3, z: -1 };
    const initial = resolveFullReceiveAssistPlayerTarget(contactPoint, { x: 0, z: -0.42 });
    const yawed = resolveFullReceiveAssistPlayerTarget(contactPoint, { x: -0.21, z: -0.36 });

    expect(initial?.x).toBeCloseTo(2);
    expect(initial?.z).toBeCloseTo(-0.58);
    expect(yawed?.x).toBeCloseTo(2.21);
    expect(yawed?.z).toBeCloseTo(-0.64);
    expect(yawed!.x - 0.21).toBeCloseTo(contactPoint.x);
    expect(yawed!.z - 0.36).toBeCloseTo(contactPoint.z);
  });

  test('rejects yaw compensation that would push a locked target outside the court', () => {
    expect(resolveFullReceiveAssistPlayerTarget(
      { x: 4.1, y: 1.3, z: 0 },
      { x: -0.2, z: 0 },
      bounds
    )).toBeNull();
    expect(resolveFullReceiveAssistPlayerTarget(
      { x: 3.8, y: 1.3, z: 0 },
      { x: -0.2, z: 0 },
      bounds
    )).toEqual({ x: 4, z: 0 });
  });

  test('accepts yaw compensation only while the adjusted ground target remains reachable', () => {
    expect(isFullReceiveAssistTargetReachable(
      { x: 0, z: 0 },
      { x: 2.5, z: 0 },
      0.5,
      5,
      bounds
    )).toBe(true);
    expect(isFullReceiveAssistTargetReachable(
      { x: 0, z: 0 },
      { x: 2.51, z: 0 },
      0.5,
      5,
      bounds
    )).toBe(false);
    expect(isFullReceiveAssistTargetReachable(
      { x: 3.9, z: 0 },
      { x: 4.1, z: 0 },
      1,
      5,
      bounds
    )).toBe(false);
  });

  test('includes platform capture extent in full-assist theoretical reach', () => {
    expect(isFullReceiveAssistTargetReachable(
      { x: 0, z: 0 },
      { x: 2.7, z: 0 },
      0.5,
      5,
      bounds,
      0.25
    )).toBe(true);
    expect(isFullReceiveAssistTargetReachable(
      { x: 0, z: 0 },
      { x: 2.76, z: 0 },
      0.5,
      5,
      bounds,
      0.25
    )).toBe(false);
  });

  test('computes ground capture extent from the real platform footprint plus ball radius', () => {
    expect(getPlatformGroundCaptureExtent(surface, 0.12)).toBeCloseTo(
      surface.width / 2
        + Math.hypot(surface.up.x, surface.up.z) * surface.height / 2
        + 0.12
    );
  });

  test('rejects invalid platform capture inputs', () => {
    expect(getPlatformGroundCaptureExtent({ ...surface, width: 0 }, 0.12)).toBeNull();
    expect(getPlatformGroundCaptureExtent(surface, Number.NaN)).toBeNull();
  });

  test('converts platform contact offset into target-relative residual error', () => {
    expect(createFullAssistResidualFromContact({ x: 0.5, y: -0.25 })).toEqual({
      lateral: 0.5,
      depth: -0.25
    });
    expect(createFullAssistResidualFromContact(null)).toEqual({ lateral: 0, depth: 0 });
  });

  test('enables collision assistance only for a ready full-assist platform', () => {
    expect(isFullReceiveCollisionAssistActive('preparing', true)).toBe(true);
    expect(isFullReceiveCollisionAssistActive('preparing', false)).toBe(false);
    expect(isFullReceiveCollisionAssistActive('eligible', true)).toBe(false);
  });

  test.each([
    [result({ phase: 'idle' }), null],
    [result({ phase: 'eligible' }), null],
    [result({ phase: 'preparing' }), 'Preparing'],
    [result({ phase: 'preparing', isUnreachable: true }), 'Unreachable']
  ])('maps receive state to its user-facing status', (output, expected) => {
    expect(getReceiveAssistStatus(output)).toBe(expected);
  });

  test('latches the first locked contact point until the receive sequence resets', () => {
    const preparing = result({ phase: 'preparing', lockedTarget: { x: 1, z: 0 } });
    const first = lockFullReceiveContactPoint(null, preparing, [{
      candidate: { timeSeconds: 0.5, playerTarget: { x: 1, z: 0 } },
      contactPoint: { x: 1, y: 1.3, z: 0 }
    }]);
    const retained = lockFullReceiveContactPoint(first, preparing, [{
      candidate: { timeSeconds: 0.4, playerTarget: { x: 1, z: 0 } },
      contactPoint: { x: 2, y: 1.3, z: 0 }
    }]);

    expect(retained).toEqual(first);
    expect(retained).not.toBe(first);
    expect(lockFullReceiveContactPoint(retained, result({ phase: 'idle' }), [])).toBeNull();
  });
});
