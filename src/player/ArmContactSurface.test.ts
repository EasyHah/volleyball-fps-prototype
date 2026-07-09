import { Object3D, Vector3 } from 'three';
import { describe, expect, test } from 'vitest';

import type { TunableParams } from '../types/contact';
import { ArmContactSurface } from './ArmContactSurface';

const params: TunableParams = {
  gravity: -9.8,
  linearDamping: 0.995,
  bounceStrength: 0.85,
  assistCorrection: 0.35,
  liftBias: 1.6,
  surfacePitch: 18,
  surfaceWidth: 1.35,
  surfaceHeight: 0.52,
  serveSpeed: 8.5
};

describe('ArmContactSurface', () => {
  test('returns a cloned world-space contact surface transformed by the anchor', () => {
    const anchor = new Object3D();
    anchor.position.set(2, 1, -3);
    anchor.rotation.y = Math.PI / 2;
    anchor.updateMatrixWorld(true);

    const arms = new ArmContactSurface();
    arms.update(true, params, anchor);

    const surface = arms.getSurface();
    const repeatedSurface = arms.getSurface();

    expect(surface).not.toBe(repeatedSurface);
    expect(surface.origin.distanceTo(new Vector3(1.58, 0.78, -3))).toBeLessThan(0.001);
    expect(surface.active).toBe(true);
    expect(surface.width).toBe(params.surfaceWidth);
    expect(surface.height).toBe(params.surfaceHeight);

    surface.origin.set(99, 99, 99);
    expect(arms.getSurface().origin.x).not.toBe(99);
  });

  test('keeps the surface basis right-handed after pitch is applied', () => {
    const anchor = new Object3D();
    const arms = new ArmContactSurface();

    anchor.updateMatrixWorld(true);
    arms.update(true, params, anchor);

    const surface = arms.getSurface();

    expect(surface.right.clone().cross(surface.up).dot(surface.normal)).toBeGreaterThan(0);
  });

  test('orients the active surface toward an incoming served ball', () => {
    const anchor = new Object3D();
    const arms = new ArmContactSurface();

    anchor.updateMatrixWorld(true);
    arms.update(true, params, anchor);

    const surface = arms.getSurface();
    const servedBallVelocity = new Vector3(0, 0, 8);

    expect(servedBallVelocity.dot(surface.normal)).toBeLessThan(0);
  });
});
