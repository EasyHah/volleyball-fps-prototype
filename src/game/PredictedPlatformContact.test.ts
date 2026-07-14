import { describe, expect, test } from 'vitest';

import {
  findPredictedCenteredPlatformContact,
  findPredictedSurfacePlaneCrossing,
  findPredictedPlatformContact,
  type PredictedSurfaceSnapshot,
  type PredictedTrajectorySample
} from './PredictedPlatformContact';

const surface = (overrides: Partial<PredictedSurfaceSnapshot> = {}): PredictedSurfaceSnapshot => ({
  origin: { x: 0, y: 0, z: 0 },
  normal: { x: 0, y: 1, z: 0 },
  right: { x: 1, y: 0, z: 0 },
  up: { x: 0, y: 0, z: 1 },
  width: 2,
  height: 1,
  ...overrides
});

const samples = (...values: PredictedTrajectorySample[]): PredictedTrajectorySample[] => values;

describe('findPredictedPlatformContact', () => {
  test('interpolates the first radius-offset plane crossing in time and space', () => {
    const contact = findPredictedPlatformContact(samples(
      { timeSeconds: 1, position: { x: 0, y: 1.2, z: 0 }, velocity: { x: 2, y: -2, z: 0 } },
      { timeSeconds: 2, position: { x: 2, y: -0.8, z: 0 }, velocity: { x: 4, y: -4, z: 0 } }
    ), surface(), 0.2);

    expect(contact?.timeSeconds).toBeCloseTo(1.5);
    expect(contact?.centerPosition).toEqual({ x: 1, y: expect.closeTo(0.2), z: 0 });
    expect(contact?.contactPoint).toEqual({ x: 1, y: expect.closeTo(0), z: 0 });
    expect(contact?.incomingVelocity).toEqual({ x: 3, y: -3, z: 0 });
  });

  test('only accepts trajectories approaching the platform', () => {
    const departing = findPredictedPlatformContact(samples(
      { timeSeconds: 0, position: { x: 0, y: 0.2, z: 0 }, velocity: { x: 0, y: 1, z: 0 } },
      { timeSeconds: 1, position: { x: 0, y: -0.2, z: 0 }, velocity: { x: 0, y: 1, z: 0 } }
    ), surface(), 0.1);
    const parallel = findPredictedPlatformContact(samples(
      { timeSeconds: 0, position: { x: 0, y: 0.2, z: 0 }, velocity: { x: 1, y: 0, z: 0 } },
      { timeSeconds: 1, position: { x: 0, y: -0.2, z: 0 }, velocity: { x: 1, y: 0, z: 0 } }
    ), surface(), 0.1);

    expect(departing).toBeNull();
    expect(parallel).toBeNull();
  });

  test('accepts an approaching ball already touching the radius-offset plane', () => {
    const contact = findPredictedPlatformContact(samples(
      { timeSeconds: 3, position: { x: 0, y: 0.2, z: 0 }, velocity: { x: 0, y: -2, z: 0 } },
      { timeSeconds: 4, position: { x: 0, y: -1.8, z: 0 }, velocity: { x: 0, y: -2, z: 0 } }
    ), surface(), 0.2);

    expect(contact).toMatchObject({
      timeSeconds: 3,
      centerPosition: { x: 0, y: 0.2, z: 0 },
      contactPoint: { x: 0, y: 0, z: 0 }
    });
  });

  test('accepts contact inside radius-expanded platform bounds', () => {
    const contact = findPredictedPlatformContact(samples(
      { timeSeconds: 0, position: { x: 1.1, y: 0.3, z: 0.6 }, velocity: { x: 0, y: -1, z: 0 } },
      { timeSeconds: 1, position: { x: 1.1, y: -0.7, z: 0.6 }, velocity: { x: 0, y: -1, z: 0 } }
    ), surface(), 0.2);

    expect(contact?.contactPoint).toEqual({ x: 1.1, y: 0, z: 0.6 });
  });

  test('rejects crossings outside the radius-expanded platform bounds', () => {
    const contact = findPredictedPlatformContact(samples(
      { timeSeconds: 0, position: { x: 1.21, y: 0.3, z: 0 }, velocity: { x: 0, y: -1, z: 0 } },
      { timeSeconds: 1, position: { x: 1.21, y: -0.7, z: 0 }, velocity: { x: 0, y: -1, z: 0 } }
    ), surface(), 0.2);

    expect(contact).toBeNull();
  });

  test('finds an out-of-bounds plane crossing for semi-assisted positioning', () => {
    const contact = findPredictedSurfacePlaneCrossing(samples(
      { timeSeconds: 0, position: { x: 3, y: 0.3, z: 0 }, velocity: { x: 0, y: -1, z: 0 } },
      { timeSeconds: 1, position: { x: 3, y: -0.7, z: 0 }, velocity: { x: 0, y: -1, z: 0 } }
    ), surface(), 0.2);

    expect(contact?.contactPoint).toEqual({ x: 3, y: 0, z: 0 });
  });

  test('finds a centered contact that remains valid after translating a tilted platform', () => {
    const tilted = surface({
      normal: { x: 0, y: Math.SQRT1_2, z: -Math.SQRT1_2 },
      up: { x: 0, y: Math.SQRT1_2, z: Math.SQRT1_2 }
    });
    const trajectory = samples(
      { timeSeconds: 0, position: { x: 2, y: 1, z: -1 }, velocity: { x: 0, y: -1, z: 0 } },
      { timeSeconds: 1, position: { x: 2, y: -1, z: -1 }, velocity: { x: 0, y: -1, z: 0 } }
    );

    const centered = findPredictedCenteredPlatformContact(trajectory, tilted, 0.2);
    expect(centered).not.toBeNull();
    expect(centered?.contactPoint.y).toBeCloseTo(tilted.origin.y);

    const movedSurface = surface({
      ...tilted,
      origin: centered!.contactPoint
    });
    const physicalContact = findPredictedPlatformContact(trajectory, movedSurface, 0.2);

    expect(physicalContact).not.toBeNull();
    expect(physicalContact?.contactPoint).toEqual({
      x: expect.closeTo(movedSurface.origin.x),
      y: expect.closeTo(movedSurface.origin.y),
      z: expect.closeTo(movedSurface.origin.z)
    });
  });

  test('returns null for non-finite paths and invalid surface geometry', () => {
    const validSamples = samples(
      { timeSeconds: 0, position: { x: 0, y: 0.3, z: 0 }, velocity: { x: 0, y: -1, z: 0 } },
      { timeSeconds: 1, position: { x: 0, y: -0.7, z: 0 }, velocity: { x: 0, y: -1, z: 0 } }
    );

    expect(findPredictedPlatformContact([
      { ...validSamples[0]!, position: { x: Number.NaN, y: 0.3, z: 0 } },
      validSamples[1]!
    ], surface(), 0.2)).toBeNull();
    expect(findPredictedPlatformContact(validSamples, surface({ normal: { x: 0, y: 0, z: 0 } }), 0.2)).toBeNull();
    expect(findPredictedPlatformContact(validSamples, surface({ right: { x: 0, y: 1, z: 0 } }), 0.2)).toBeNull();
    expect(findPredictedPlatformContact(validSamples, surface({ up: { x: 1, y: 0, z: 1 } }), 0.2)).toBeNull();
  });

  test('uses the supplied moving and rotated surface snapshot', () => {
    const rotatedSurface = surface({
      origin: { x: 2, y: 1, z: 0 },
      normal: { x: 1, y: 0, z: 0 },
      right: { x: 0, y: 1, z: 0 },
      up: { x: 0, y: 0, z: 1 }
    });
    const contact = findPredictedPlatformContact(samples(
      { timeSeconds: 0, position: { x: 3, y: 1, z: 0 }, velocity: { x: -2, y: 0, z: 0 } },
      { timeSeconds: 1, position: { x: 1, y: 1, z: 0 }, velocity: { x: -2, y: 0, z: 0 } }
    ), rotatedSurface, 0.2);

    expect(contact).toMatchObject({
      timeSeconds: 0.4,
      centerPosition: { x: 2.2, y: 1, z: 0 },
      contactPoint: { x: 2, y: 1, z: 0 },
      surface: rotatedSurface
    });
  });
});
