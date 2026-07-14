import { describe, expect, test } from 'vitest';

import { createReceiveTargetVelocity, createTargetedReceiveVelocity } from './returnVelocity';
import { createGravityTrajectoryPredictor } from './TrajectoryPredictor';

const BALL_RADIUS = 0.12;
const GRAVITY = -9.8;
const DAMPING = 0.9995;
const ORIGIN = { x: 0, y: 1.35, z: 0 };
const TARGET = { x: 0.75, z: -3 };

const landingFor = (horizontalAngle = 0, verticalAngle = 0) => {
  const velocity = createTargetedReceiveVelocity({
    origin: ORIGIN,
    target: TARGET,
    gravity: GRAVITY,
    linearDamping: DAMPING,
    ballRadius: BALL_RADIUS,
    horizontalAngle,
    verticalAngle
  });
  expect(velocity).not.toBeNull();
  return createGravityTrajectoryPredictor().predict({
    position: ORIGIN,
    velocity: velocity!,
    radius: BALL_RADIUS,
    gravity: GRAVITY,
    linearDamping: DAMPING,
    sampleIntervalSeconds: 1 / 240,
    maxTimeSeconds: 2,
    maxSamples: 600
  }).groundLanding;
};

describe('createReceiveTargetVelocity', () => {
  test('returns a manually rolled platform toward the opposite opponent side', () => {
    const velocity = createReceiveTargetVelocity({
      lateralOffset: 0,
      verticalOffset: 0,
      inwardRoll: -0.3,
      remotePitch: 0
    }, 8);

    expect(velocity.z).toBeLessThan(0);
    expect(velocity.y).toBeGreaterThan(0);
    expect(velocity.x).toBeGreaterThan(0);
  });

  test('does not let automatic lateral position change the return direction', () => {
    const velocity = createReceiveTargetVelocity({
      lateralOffset: 0.3,
      verticalOffset: 0,
      inwardRoll: 0,
      remotePitch: 0
    }, 8);

    expect(velocity.x).toBeCloseTo(0);
  });

  test('aims zero-input full assist at the active target centre', () => {
    const landing = landingFor();

    expect(landing).toBeDefined();
    expect(landing!.position.x).toBeCloseTo(TARGET.x, 1);
    expect(landing!.position.z).toBeCloseTo(TARGET.z, 1);
  });

  test('maps bounded manual angles to target-relative lateral and depth adjustments', () => {
    const base = landingFor()!.position;
    const horizontal = landingFor(0.12, 0)!.position;
    const vertical = landingFor(0, 0.12)!.position;
    const forwardLength = Math.hypot(TARGET.x - ORIGIN.x, TARGET.z - ORIGIN.z);
    const forward = {
      x: (TARGET.x - ORIGIN.x) / forwardLength,
      z: (TARGET.z - ORIGIN.z) / forwardLength
    };
    const right = { x: -forward.z, z: forward.x };

    expect((horizontal.x - base.x) * right.x + (horizontal.z - base.z) * right.z)
      .toBeLessThan(-0.7);
    expect((vertical.x - base.x) * forward.x + (vertical.z - base.z) * forward.z)
      .toBeGreaterThan(0.7);
  });

  test('rejects invalid targeted-return physics', () => {
    expect(createTargetedReceiveVelocity({
      origin: ORIGIN,
      target: TARGET,
      gravity: GRAVITY,
      linearDamping: 0,
      ballRadius: BALL_RADIUS,
      horizontalAngle: 0,
      verticalAngle: 0
    })).toBeNull();
  });
});
