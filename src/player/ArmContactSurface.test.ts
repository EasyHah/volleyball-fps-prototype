import { Object3D, Vector3 } from 'three';
import { describe, expect, test } from 'vitest';

import type { TunableParams } from '../types/contact';
import { resolveBallSurfaceCollision } from '../physics/CollisionResolver';
import { BallPhysics } from '../physics/BallPhysics';
import { ArmContactSurface } from './ArmContactSurface';

const params: TunableParams = {
  gravity: -9.8,
  linearDamping: 0.9995,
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

  test('provides a surface that catches a ball entering the visible platform volume', () => {
    const anchor = new Object3D();
    const arms = new ArmContactSurface();

    anchor.position.set(0, 1.55, 0.25);
    anchor.rotation.order = 'YXZ';
    anchor.updateMatrixWorld(true);
    arms.update(true, params, anchor);

    const result = resolveBallSurfaceCollision({
      previousPosition: new Vector3(0, 1.34, -0.9),
      nextPosition: new Vector3(0, 1.34, -0.2),
      velocity: new Vector3(0, 0, 8.5),
      radius: 0.12,
      surface: arms.getSurface(),
      params,
      assistedTargetVelocity: new Vector3(0, 1, -7)
    });

    expect(result.hit).toBe(true);
  });

  test('catches the default served ball when platform stays active', () => {
    const originalRandom = Math.random;
    Math.random = () => 0.5;

    try {
      const anchor = new Object3D();
      const arms = new ArmContactSurface();
      const ball = new BallPhysics();

      anchor.position.set(0, 1.55, 0.25);
      anchor.rotation.order = 'YXZ';
      anchor.updateMatrixWorld(true);
      arms.update(true, params, anchor);
      ball.serve(params.serveSpeed);

      let hit = false;

      for (let i = 0; i < 180; i += 1) {
        ball.integrate(1 / 120, params);

        const result = resolveBallSurfaceCollision({
          previousPosition: ball.previousPosition,
          nextPosition: ball.position,
          velocity: ball.velocity,
          radius: ball.radius,
          surface: arms.getSurface(),
          params,
          assistedTargetVelocity: new Vector3(0, 1, -7)
        });

        if (result.hit) {
          hit = true;
          break;
        }
      }

      expect(hit).toBe(true);
    } finally {
      Math.random = originalRandom;
    }
  });
});
