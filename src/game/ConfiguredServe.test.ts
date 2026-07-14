import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';

import { createConfiguredServe } from './ConfiguredServe';
import { NEAR_COURT_BOUNDS } from './NearCourtMovement';
import { FIXED_SERVE_PRESETS, getServePreset, type ServePresetConfig } from './ServePresets';
import { createGravityTrajectoryPredictor } from './TrajectoryPredictor';

const GRAVITY = -9.8;
const LINEAR_DAMPING = 0.9995;
const BALL_RADIUS = 0.12;
const midpointRandom = (): number => 0.5;

const createSequenceRandom = (values: readonly number[]): (() => number) => {
  let index = 0;
  return () => values[index++] ?? 0.5;
};

const rangeEndpointSequences = Array.from({ length: 2 ** 8 }, (_, mask) => (
  Array.from({ length: 8 }, (__, index) => (mask & (1 << index)) === 0 ? 0 : 1)
));

const sampledRangeSequences = [
  ...rangeEndpointSequences,
  Array(8).fill(0.25),
  Array(8).fill(0.5),
  Array(8).fill(0.75)
];

const expectedPositionAt = (serve: NonNullable<ReturnType<typeof createConfiguredServe>>): Vector3 => (
  serve.start.clone()
    .addScaledVector(serve.velocity, serve.flightTime)
    .add(new Vector3(0, 0.5 * GRAVITY * serve.flightTime ** 2, 0))
);

describe('createConfiguredServe', () => {
  it('creates finite state that reaches its fixed world target at the sampled flight time', () => {
    const serve = createConfiguredServe(getServePreset('standard'), midpointRandom);

    expect(serve).not.toBeNull();
    expect(serve?.start.toArray().every(Number.isFinite)).toBe(true);
    expect(serve?.velocity.toArray().every(Number.isFinite)).toBe(true);
    expect(serve?.target.toArray().every(Number.isFinite)).toBe(true);
    expect(serve?.flightTime).toBeCloseTo(1);
    expect(serve?.requestedSpeed).toBeCloseTo(8);
    expect(serve?.target).toEqual(new Vector3(0, 2, 0));
    expect(expectedPositionAt(serve!).distanceTo(serve!.target)).toBeLessThan(1e-8);
  });

  it('keeps target arrival and flight time authoritative when requested speed conflicts with them', () => {
    const serve = createConfiguredServe(
      getServePreset('standard'),
      midpointRandom
    );

    expect(serve).not.toBeNull();
    expect(serve!.velocity.length()).not.toBeCloseTo(serve!.requestedSpeed);
    expect(expectedPositionAt(serve!).distanceTo(serve!.target)).toBeLessThan(1e-8);
  });

  it('does not accept or derive a player-relative target', () => {
    const serve = createConfiguredServe(getServePreset('standard'), midpointRandom);

    expect(serve!.target).toEqual(new Vector3(0, 2, 0));
    expect(expectedPositionAt(serve!).distanceTo(serve!.target)).toBeLessThan(1e-8);
  });

  it('samples visibly distinct left and right starts', () => {
    const left = createConfiguredServe(getServePreset('left'), midpointRandom);
    const right = createConfiguredServe(getServePreset('right'), midpointRandom);

    expect(left!.start.x).toBeLessThan(right!.start.x);
  });

  it('samples visibly distinct short and deep targets', () => {
    const short = createConfiguredServe(getServePreset('short'), midpointRandom);
    const deep = createConfiguredServe(getServePreset('deep'), midpointRandom);

    expect(short!.target.z).toBeLessThan(deep!.target.z);
  });

  it('gives the high preset a longer flight and greater initial vertical velocity than standard', () => {
    const standard = createConfiguredServe(getServePreset('standard'), midpointRandom);
    const high = createConfiguredServe(getServePreset('high'), midpointRandom);

    expect(high!.flightTime).toBeGreaterThan(standard!.flightTime);
    expect(high!.velocity.y).toBeGreaterThan(standard!.velocity.y);
  });

  it('returns null for malformed finite-range input', () => {
    const invalid = {
      ...getServePreset('standard'),
      flightTime: { min: 0, max: 1 }
    } as ServePresetConfig;

    expect(createConfiguredServe(invalid, midpointRandom)).toBeNull();
  });

  it.each(FIXED_SERVE_PRESETS)(
    'keeps every sampled $displayName no-contact ground landing inside the near court',
    (preset) => {
      const predictor = createGravityTrajectoryPredictor();

      for (const samples of sampledRangeSequences) {
        const serve = createConfiguredServe(preset, createSequenceRandom(samples));
        expect(serve).not.toBeNull();

        for (const sampleIntervalSeconds of [1 / 30, 1 / 120]) {
          const prediction = predictor.predict({
            position: serve!.start,
            velocity: serve!.velocity,
            radius: BALL_RADIUS,
            gravity: GRAVITY,
            linearDamping: LINEAR_DAMPING,
            sampleIntervalSeconds,
            maxTimeSeconds: 4,
            maxSamples: Math.ceil(4 / sampleIntervalSeconds) + 1
          });
          const landing = prediction.groundLanding;

          expect(landing).toBeDefined();
          expect(landing!.position.x).toBeGreaterThanOrEqual(NEAR_COURT_BOUNDS.minX);
          expect(landing!.position.x).toBeLessThanOrEqual(NEAR_COURT_BOUNDS.maxX);
          expect(landing!.position.z).toBeGreaterThanOrEqual(NEAR_COURT_BOUNDS.minZ);
          expect(landing!.position.z).toBeLessThanOrEqual(NEAR_COURT_BOUNDS.maxZ);
        }
      }
    }
  );

  it('returns null when the random source is non-finite', () => {
    expect(createConfiguredServe(getServePreset('standard'), () => Number.NaN)).toBeNull();
  });
});
