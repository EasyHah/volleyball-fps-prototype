import { Object3D, Vector3 } from 'three';
import { describe, expect, test } from 'vitest';

import type { TunableParams } from '../types/contact';
import { resolveBallSurfaceCollision } from '../physics/CollisionResolver';
import { BallPhysics } from '../physics/BallPhysics';
import {
  ArmContactSurface,
  type PlatformControl
} from './ArmContactSurface';

const params: TunableParams = {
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
};

describe('ArmContactSurface', () => {
  test('returns a cloned world-space contact surface transformed by the anchor', () => {
    const anchor = new Object3D();
    anchor.position.set(2, 1, -3);
    anchor.rotation.y = Math.PI / 2;
    anchor.updateMatrixWorld(true);

    const arms = new ArmContactSurface();
    arms.update(true, params, anchor, 1);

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
    arms.update(true, params, anchor, 1);

    const surface = arms.getSurface();

    expect(surface.right.clone().cross(surface.up).dot(surface.normal)).toBeGreaterThan(0);
  });

  test('orients the active surface toward an incoming served ball', () => {
    const anchor = new Object3D();
    const arms = new ArmContactSurface();

    anchor.updateMatrixWorld(true);
    arms.update(true, params, anchor, 1);

    const surface = arms.getSurface();
    // Served ball descends from the front: moving +Z (toward player) and -Y.
    const servedBallVelocity = new Vector3(0, -3, 5);

    expect(servedBallVelocity.dot(surface.normal)).toBeLessThan(0);
  });

  test('points the contact normal upward so a bump lifts the ball instead of driving it down', () => {
    const anchor = new Object3D();
    anchor.position.set(0, 1.55, 0.25);
    anchor.rotation.order = 'YXZ';
    anchor.updateMatrixWorld(true);

    const arms = new ArmContactSurface();
    arms.update(true, params, anchor, 1);

    const surface = arms.getSurface();

    // The tray faces up: +Y is the dominant normal component, with a slight
    // forward tilt so a dropped ball is bumped up-and-forward.
    expect(surface.normal.y).toBeGreaterThan(Math.abs(surface.normal.z));
    expect(surface.normal.y).toBeGreaterThan(0);
  });

  test('provides a surface that catches a ball dropping onto the tray from above', () => {
    const anchor = new Object3D();
    const arms = new ArmContactSurface();

    anchor.position.set(0, 1.55, 0.25);
    anchor.rotation.order = 'YXZ';
    anchor.updateMatrixWorld(true);
    arms.update(true, params, anchor, 1);

    // Ball falls through the tray center (origin ~ (0, 1.33, -0.17)).
    const result = resolveBallSurfaceCollision({
      previousPosition: new Vector3(0, 1.5, -0.17),
      nextPosition: new Vector3(0, 1.15, -0.17),
      velocity: new Vector3(0, -4, 0),
      radius: 0.12,
      surface: arms.getSurface(),
      params,
      assistedTargetVelocity: new Vector3(0, 4, -3)
    });

    expect(result.hit).toBe(true);
    expect(result.outgoingVelocity.y).toBeGreaterThan(0);
  });

  test('moves and tilts the platform in body-relative coordinates', () => {
    const anchor = new Object3D();
    anchor.position.set(0, 1.55, 0.25);
    anchor.updateMatrixWorld(true);
    const arms = new ArmContactSurface();
    const control: PlatformControl = {
      lateralOffset: 0.3,
      verticalOffset: 0.2,
      inwardRoll: -0.2,
      remotePitch: 0.25
    };

    arms.update(true, params, anchor, 1, control);

    const surface = arms.getSurface();
    expect(surface.origin.x).toBeGreaterThan(0.2);
    expect(surface.origin.y).toBeGreaterThan(1.33);
    expect(surface.up.y).toBeGreaterThan(0);
    expect(surface.right.y).toBeLessThan(0);
  });

  test('keeps automatic position independent from manual return angles', () => {
    const anchor = new Object3D();
    anchor.position.set(0, 1.55, 0.25);
    anchor.updateMatrixWorld(true);
    const arms = new ArmContactSurface();

    arms.update(true, params, anchor, 1, {
      lateralOffset: 0.25,
      verticalOffset: 0.15,
      inwardRoll: 0,
      remotePitch: 0
    });
    const positioned = arms.getSurface();

    arms.update(true, params, anchor, 0, {
      lateralOffset: 0.25,
      verticalOffset: 0.15,
      inwardRoll: 0.3,
      remotePitch: -0.25
    });
    const aimed = arms.getSurface();

    expect(aimed.origin).toEqual(positioned.origin);
    expect(aimed.normal.equals(positioned.normal)).toBe(false);
  });

  test('moves the converged forearms with the controlled platform', () => {
    const anchor = new Object3D();
    anchor.updateMatrixWorld(true);
    const arms = new ArmContactSurface();

    arms.update(true, params, anchor, 1);
    const centeredRightForearm = arms.group
      .getObjectByName('RightForearm')
      ?.getWorldPosition(new Vector3());

    arms.update(true, params, anchor, 0, {
      lateralOffset: 0.35,
      verticalOffset: 0.2,
      inwardRoll: -0.25,
      remotePitch: 0.2
    });
    const controlledRightForearm = arms.group
      .getObjectByName('RightForearm')
      ?.getWorldPosition(new Vector3());

    expect(controlledRightForearm?.x).toBeGreaterThan((centeredRightForearm?.x ?? 0) + 0.1);
    expect(controlledRightForearm?.y).toBeGreaterThan((centeredRightForearm?.y ?? 0) + 0.05);
  });

  test('keeps the shoulder midpoint centered while the platform moves', () => {
    const anchor = new Object3D();
    anchor.updateMatrixWorld(true);
    const arms = new ArmContactSurface();

    arms.update(true, params, anchor, 1, {
      lateralOffset: 0.35,
      verticalOffset: 0.2,
      inwardRoll: -0.25,
      remotePitch: 0.2
    });

    const leftShoulder = arms.group
      .getObjectByName('LeftShoulder')
      ?.getWorldPosition(new Vector3());
    const rightShoulder = arms.group
      .getObjectByName('RightShoulder')
      ?.getWorldPosition(new Vector3());

    expect(((leftShoulder?.x ?? 0) + (rightShoulder?.x ?? 0)) / 2).toBeCloseTo(0);
    expect(((leftShoulder?.y ?? 0) + (rightShoulder?.y ?? 0)) / 2).toBeCloseTo(-0.2);
    expect(arms.getSurface().origin.x).toBeGreaterThan(0.2);
  });

  test('fades tray opacity with blend and lets hit flash override it briefly', () => {
    const anchor = new Object3D();
    anchor.updateMatrixWorld(true);

    const arms = new ArmContactSurface();
    arms.update(false, params, anchor, 0);

    expect(arms.surfaceMesh.visible).toBe(true);
    expect(arms.surfaceMesh.material.opacity).toBe(0.18);

    arms.update(true, params, anchor, 0.1);
    const fadedOpacity = arms.surfaceMesh.material.opacity;

    expect(arms.surfaceMesh.visible).toBe(true);
    expect(fadedOpacity).toBeGreaterThan(0.18);
    expect(fadedOpacity).toBeLessThan(0.34);

    arms.flashHit();
    expect(arms.surfaceMesh.material.opacity).toBe(0.68);

    arms.update(true, params, anchor, 0.2);
    expect(arms.surfaceMesh.material.opacity).toBeGreaterThan(0.18);
    expect(arms.surfaceMesh.material.opacity).toBeLessThan(0.34);
  });

  test('serves, catches, and rebounds the ball through the production physics path', () => {
    const originalRandom = Math.random;
    Math.random = () => 0.5;

    try {
      const anchor = new Object3D();
      const arms = new ArmContactSurface();
      const ball = new BallPhysics();

      anchor.position.set(0, 1.55, 0.25);
      anchor.rotation.order = 'YXZ';
      anchor.updateMatrixWorld(true);
      arms.update(true, params, anchor, 1);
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
          ball.applyCollision(result.outgoingVelocity, result.penetrationCorrection);
          hit = true;
          break;
        }
      }

      expect(hit).toBe(true);
      expect(ball.velocity.y).toBeGreaterThan(0);
      expect(ball.velocity.z).toBeLessThan(0);
      expect(ball.isCoolingDown).toBe(true);
    } finally {
      Math.random = originalRandom;
    }
  });

  test('uses hysteresis to keep collision active until the blend drops below the off threshold', () => {
    const anchor = new Object3D();
    anchor.updateMatrixWorld(true);
    const arms = new ArmContactSurface();

    arms.update(true, params, anchor, 1);
    expect(arms.isReady).toBe(true);
    expect(arms.getSurface().active).toBe(true);

    arms.update(false, params, anchor, 0.01);
    expect(arms.isReady).toBe(true);
    expect(arms.getSurface().active).toBe(true);

    arms.update(false, params, anchor, 1);
    expect(arms.isReady).toBe(false);
    expect(arms.getSurface().active).toBe(false);
  });

  test('does not enable collision when the blend is still below the on threshold', () => {
    const anchor = new Object3D();
    anchor.updateMatrixWorld(true);
    const arms = new ArmContactSurface();

    arms.update(true, params, anchor, 0.05);

    expect(arms.isReady).toBe(false);
    expect(arms.getSurface().active).toBe(false);
  });

  test('keeps the rest pose forearms naturally lowered', () => {
    const anchor = new Object3D();
    anchor.updateMatrixWorld(true);

    const arms = new ArmContactSurface();
    arms.update(false, params, anchor, 0);

    const leftForearm = arms.group.getObjectByName('LeftForearm');
    const rightForearm = arms.group.getObjectByName('RightForearm');

    expect(leftForearm?.getWorldPosition(new Vector3()).y).toBeLessThan(-0.25);
    expect(rightForearm?.getWorldPosition(new Vector3()).y).toBeLessThan(-0.25);
  });
});
