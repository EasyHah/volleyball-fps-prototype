import { describe, expect, test } from 'vitest';

import {
  createGravityTrajectoryPredictor,
  type TrajectoryPredictionInput
} from './TrajectoryPredictor';

const baseInput = (): TrajectoryPredictionInput => ({
  position: { x: 0, y: 2, z: 0 },
  velocity: { x: 1, y: 0, z: 0 },
  radius: 0.1,
  gravity: -10,
  linearDamping: 0.5,
  sampleIntervalSeconds: 1 / 60,
  maxTimeSeconds: 1,
  maxSamples: 10
});

describe('createGravityTrajectoryPredictor', () => {
  test('starts at t=0 and mirrors gravity then frame-rate damping integration', () => {
    const prediction = createGravityTrajectoryPredictor().predict(baseInput());

    expect(prediction.samples).toHaveLength(10);
    expect(prediction.samples[0]).toEqual({
      timeSeconds: 0,
      position: { x: 0, y: 2, z: 0 }
    });
    expect(prediction.samples[1]?.timeSeconds).toBeCloseTo(1 / 60);
    expect(prediction.samples[1]?.position).toEqual({
      x: 0.5 / 60,
      y: 2 - 1 / 720,
      z: 0
    });
  });

  test('interpolates the first crossing of the ball bottom with the ground', () => {
    const prediction = createGravityTrajectoryPredictor().predict({
      ...baseInput(),
      position: { x: 0, y: 0.3, z: 0 },
      velocity: { x: 2, y: -1, z: 0 },
      radius: 0.1,
      gravity: 0,
      linearDamping: 1,
      sampleIntervalSeconds: 0.5
    });

    expect(prediction.samples).toHaveLength(2);
    expect(prediction.groundLanding?.timeSeconds).toBeCloseTo(0.2);
    expect(prediction.groundLanding?.position).toEqual({ x: expect.closeTo(0.4), z: 0 });
  });

  test('stops at sample and time bounds when no ground crossing occurs', () => {
    const predictor = createGravityTrajectoryPredictor();
    const sampleBounded = predictor.predict({
      ...baseInput(),
      gravity: 0,
      linearDamping: 1,
      maxSamples: 3
    });
    const timeBounded = predictor.predict({
      ...baseInput(),
      gravity: 0,
      linearDamping: 1,
      sampleIntervalSeconds: 0.4,
      maxTimeSeconds: 1,
      maxSamples: 10
    });

    expect(sampleBounded.samples).toHaveLength(3);
    expect(sampleBounded.samples.at(-1)?.timeSeconds).toBeCloseTo(2 / 60);
    expect(timeBounded.samples.map((sample) => sample.timeSeconds)).toEqual([0, 0.4, 0.8, 1]);
    expect(sampleBounded.groundLanding).toBeUndefined();
    expect(timeBounded.groundLanding).toBeUndefined();
  });

  test('returns no prediction for invalid or non-finite state and parameters', () => {
    const predictor = createGravityTrajectoryPredictor();

    expect(predictor.predict({ ...baseInput(), position: { x: NaN, y: 2, z: 0 } }))
      .toEqual({ samples: [] });
    expect(predictor.predict({ ...baseInput(), radius: -0.1 })).toEqual({ samples: [] });
    expect(predictor.predict({ ...baseInput(), linearDamping: 0 })).toEqual({ samples: [] });
    expect(predictor.predict({ ...baseInput(), sampleIntervalSeconds: Infinity })).toEqual({ samples: [] });
    expect(predictor.predict({ ...baseInput(), maxSamples: 1.5 })).toEqual({ samples: [] });
  });

  test('aborts rather than returning partial samples when integration overflows', () => {
    const prediction = createGravityTrajectoryPredictor().predict({
      ...baseInput(),
      velocity: { x: Number.MAX_VALUE, y: 0, z: 0 },
      gravity: 0,
      linearDamping: 1,
      sampleIntervalSeconds: 2,
      maxTimeSeconds: 4,
      maxSamples: 3
    });

    expect(prediction).toEqual({ samples: [] });
  });

  test('does not report a ground crossing when starting at ground level while descending', () => {
    const prediction = createGravityTrajectoryPredictor().predict({
      ...baseInput(),
      position: { x: 0, y: 0.1, z: 0 },
      velocity: { x: 0, y: -1, z: 0 },
      gravity: 0,
      linearDamping: 1,
      maxSamples: 2
    });

    expect(prediction.groundLanding).toBeUndefined();
  });
});
