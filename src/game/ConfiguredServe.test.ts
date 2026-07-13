import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';

import { createConfiguredServe } from './ConfiguredServe';
import { getServePreset, type ServePresetConfig } from './ServePresets';

const GRAVITY = -9.8;
const midpointRandom = (): number => 0.5;

const expectedPositionAt = (serve: NonNullable<ReturnType<typeof createConfiguredServe>>): Vector3 => (
  serve.start.clone()
    .addScaledVector(serve.velocity, serve.flightTime)
    .add(new Vector3(0, 0.5 * GRAVITY * serve.flightTime ** 2, 0))
);

describe('createConfiguredServe', () => {
  it('creates finite copied state that reaches its offset tray target at the sampled flight time', () => {
    const trayTarget = new Vector3(0.4, 1.2, -0.1);
    const serve = createConfiguredServe(getServePreset('standard'), trayTarget, midpointRandom);

    expect(serve).not.toBeNull();
    expect(serve?.start.toArray().every(Number.isFinite)).toBe(true);
    expect(serve?.velocity.toArray().every(Number.isFinite)).toBe(true);
    expect(serve?.target.toArray().every(Number.isFinite)).toBe(true);
    expect(serve?.flightTime).toBeCloseTo(1);
    expect(serve?.requestedSpeed).toBeCloseTo(8);
    expect(expectedPositionAt(serve!).distanceTo(serve!.target)).toBeLessThan(1e-8);

    trayTarget.set(99, 99, 99);
    expect(serve!.target.equals(trayTarget)).toBe(false);
  });

  it('keeps target arrival and flight time authoritative when requested speed conflicts with them', () => {
    const serve = createConfiguredServe(
      getServePreset('standard'),
      new Vector3(0, 1.2, 0),
      midpointRandom
    );

    expect(serve).not.toBeNull();
    expect(serve!.velocity.length()).not.toBeCloseTo(serve!.requestedSpeed);
    expect(expectedPositionAt(serve!).distanceTo(serve!.target)).toBeLessThan(1e-8);
  });

  it('applies all sampled target offsets to a moved tray reference', () => {
    const trayTarget = new Vector3(4, 1.6, -2);
    const serve = createConfiguredServe(getServePreset('standard'), trayTarget, midpointRandom);

    expect(serve!.target).toEqual(new Vector3(4, 2.3, -2));
    expect(expectedPositionAt(serve!).distanceTo(serve!.target)).toBeLessThan(1e-8);
  });

  it('samples visibly distinct left and right starts', () => {
    const trayTarget = new Vector3(0, 1.2, 0);
    const left = createConfiguredServe(getServePreset('left'), trayTarget, midpointRandom);
    const right = createConfiguredServe(getServePreset('right'), trayTarget, midpointRandom);

    expect(left!.start.x).toBeLessThan(right!.start.x);
  });

  it('samples visibly distinct short and deep targets', () => {
    const trayTarget = new Vector3(0, 1.2, 0);
    const short = createConfiguredServe(getServePreset('short'), trayTarget, midpointRandom);
    const deep = createConfiguredServe(getServePreset('deep'), trayTarget, midpointRandom);

    expect(short!.target.z).toBeLessThan(deep!.target.z);
  });

  it('gives the high preset a longer flight and greater initial vertical velocity than standard', () => {
    const trayTarget = new Vector3(0, 1.2, 0);
    const standard = createConfiguredServe(getServePreset('standard'), trayTarget, midpointRandom);
    const high = createConfiguredServe(getServePreset('high'), trayTarget, midpointRandom);

    expect(high!.flightTime).toBeGreaterThan(standard!.flightTime);
    expect(high!.velocity.y).toBeGreaterThan(standard!.velocity.y);
  });

  it('returns null for malformed finite-range input', () => {
    const invalid = {
      ...getServePreset('standard'),
      flightTime: { min: 0, max: 1 }
    } as ServePresetConfig;

    expect(createConfiguredServe(invalid, new Vector3(), midpointRandom)).toBeNull();
  });
});
