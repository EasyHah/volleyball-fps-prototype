import { describe, expect, test } from 'vitest';

import type { PredictedContact } from './PredictedPlatformContact';
import { predictPureReturn, type PureReturnPhysics } from './PureReturnPredictor';
import { createGravityTrajectoryPredictor, type TrajectoryPredictor } from './TrajectoryPredictor';

const contact = (overrides: Partial<PredictedContact> = {}): PredictedContact => ({
  timeSeconds: 0.5,
  centerPosition: { x: 0, y: 0.12, z: 0 },
  contactPoint: { x: 0, y: 0, z: 0 },
  incomingVelocity: { x: 2, y: -4, z: 1 },
  radius: 0.12,
  surface: {
    origin: { x: 0, y: 0, z: 0 },
    normal: { x: 0, y: 1, z: 0 },
    right: { x: 1, y: 0, z: 0 },
    up: { x: 0, y: 0, z: 1 },
    width: 1,
    height: 0.5
  },
  ...overrides
});

const physics = (overrides: Partial<PureReturnPhysics> = {}): PureReturnPhysics => ({
  radius: 0.12,
  gravity: -9.8,
  linearDamping: 0.99,
  sampleIntervalSeconds: 0.05,
  maxTimeSeconds: 4,
  maxSamples: 100,
  ...overrides
});

describe('predictPureReturn', () => {
  test('reflects the incoming velocity around the surface normal and scales it', () => {
    const result = predictPureReturn(contact(), 0.75, physics(), createGravityTrajectoryPredictor());

    expect(result?.outgoingVelocity).toEqual({ x: 1.5, y: 3, z: 0.75 });
  });

  test('does not use unrelated assisted correction data', () => {
    const baseline = predictPureReturn(contact(), 0.8, physics(), createGravityTrajectoryPredictor());
    const irrelevantFixture = {
      ...contact(),
      assistCorrection: 999,
      assistedTargetVelocity: { x: -100, y: 200, z: 300 }
    };
    const withIrrelevantAssistFixture = predictPureReturn(irrelevantFixture, 0.8, physics(), createGravityTrajectoryPredictor());

    expect(withIrrelevantAssistFixture).toEqual(baseline);
  });

  test('starts the outgoing trajectory with the runtime minimum depenetration and predicts a gravity/damping ground landing', () => {
    const result = predictPureReturn(contact(), 0.5, physics(), createGravityTrajectoryPredictor());

    expect(result?.prediction.samples[0]?.position).toEqual({ x: 0, y: expect.closeTo(0.14), z: 0 });
    expect(result?.prediction.groundLanding).toMatchObject({
      timeSeconds: expect.any(Number),
      position: { x: expect.any(Number), z: expect.any(Number) }
    });
  });

  test('uses the supplied platform pose when choosing the reflected output', () => {
    const horizontal = predictPureReturn(contact(), 1, physics(), createGravityTrajectoryPredictor());
    const movedAndRotated = predictPureReturn(contact({
      centerPosition: { x: 1.12, y: 0, z: 0 },
      contactPoint: { x: 1, y: 0, z: 0 },
      incomingVelocity: { x: -4, y: 2, z: 1 },
      surface: {
        origin: { x: 1, y: 0, z: 0 },
        normal: { x: 1, y: 0, z: 0 },
        right: { x: 0, y: 1, z: 0 },
        up: { x: 0, y: 0, z: 1 },
        width: 1,
        height: 0.5
      }
    }), 1, physics(), createGravityTrajectoryPredictor());

    expect(movedAndRotated?.outgoingVelocity).toEqual({ x: 4, y: 2, z: 1 });
    expect(movedAndRotated?.outgoingVelocity).not.toEqual(horizontal?.outgoingVelocity);
    expect(movedAndRotated?.prediction.samples[0]?.position).toEqual({ x: expect.closeTo(1.14), y: 0, z: 0 });
  });

  test('returns null for invalid contact, bounce strength, or prediction physics', () => {
    const predictor: TrajectoryPredictor = createGravityTrajectoryPredictor();

    expect(predictPureReturn(contact({ incomingVelocity: { x: Number.NaN, y: 0, z: 0 } }), 1, physics(), predictor)).toBeNull();
    expect(predictPureReturn(contact(), -1, physics(), predictor)).toBeNull();
    expect(predictPureReturn(contact(), 1, physics({ maxSamples: 0 }), predictor)).toBeNull();
  });
});
