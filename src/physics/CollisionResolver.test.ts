import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';

import { resolveBallSurfaceCollision } from './CollisionResolver';
import type { CollisionInput, ContactSurface } from '../types/contact';

const createSurface = (overrides: Partial<ContactSurface> = {}): ContactSurface => ({
  active: true,
  origin: new Vector3(0, 0, 0),
  normal: new Vector3(0, 0, 1),
  right: new Vector3(1, 0, 0),
  up: new Vector3(0, 1, 0),
  width: 2,
  height: 2,
  ...overrides
});

const createInput = (overrides: Partial<CollisionInput> = {}): CollisionInput => ({
  previousPosition: new Vector3(0, 0, 1),
  nextPosition: new Vector3(0, 0, -1),
  velocity: new Vector3(0, 0, -4),
  radius: 0.1,
  surface: createSurface(),
  params: {
    bounceStrength: 1,
    assistCorrection: 0
  },
  assistedTargetVelocity: new Vector3(2, 3, 4),
  ...overrides
});

describe('resolveBallSurfaceCollision', () => {
  it('hits when the ball segment crosses an active contact surface inside bounds', () => {
    const result = resolveBallSurfaceCollision(createInput());

    expect(result.hit).toBe(true);
    expect(result.contactPoint).not.toBeNull();
    expect(result.contactPoint?.x).toBeCloseTo(0);
    expect(result.contactPoint?.y).toBeCloseTo(0);
    expect(result.contactPoint?.z).toBeCloseTo(0);
    expect(result.outgoingVelocity.x).toBeCloseTo(0);
    expect(result.outgoingVelocity.y).toBeCloseTo(0);
    expect(result.outgoingVelocity.z).toBeCloseTo(4);
    expect(result.penetrationCorrection.equals(new Vector3(0, 0, 1.1))).toBe(true);
    expect(result.incidenceAngleDeg).toBeCloseTo(0);
  });

  it('misses when the ball crosses from the back side of the plane', () => {
    const input = createInput({
      previousPosition: new Vector3(0, 0, -1),
      nextPosition: new Vector3(0, 0, 1),
      velocity: new Vector3(0, 0, 4)
    });
    const result = resolveBallSurfaceCollision(input);

    expect(result.hit).toBe(false);
    expect(result.contactPoint).toBeNull();
    expect(result.outgoingVelocity.equals(input.velocity)).toBe(true);
    expect(result.outgoingVelocity).not.toBe(input.velocity);
    expect(result.penetrationCorrection.equals(new Vector3(0, 0, 0))).toBe(true);
    expect(result.incidenceAngleDeg).toBeNull();
  });

  it('misses when the ball is on the normal side and moving away from the plane', () => {
    const input = createInput({
      previousPosition: new Vector3(0, 0, 0.2),
      nextPosition: new Vector3(0, 0, 0.6),
      velocity: new Vector3(0, 0, 4)
    });
    const result = resolveBallSurfaceCollision(input);

    expect(result.hit).toBe(false);
    expect(result.contactPoint).toBeNull();
    expect(result.outgoingVelocity.equals(input.velocity)).toBe(true);
    expect(result.outgoingVelocity).not.toBe(input.velocity);
    expect(result.penetrationCorrection.equals(new Vector3(0, 0, 0))).toBe(true);
    expect(result.incidenceAngleDeg).toBeNull();
  });

  it('misses when the crossing point is outside the rectangle', () => {
    const input = createInput({
      previousPosition: new Vector3(2, 0, 1),
      nextPosition: new Vector3(2, 0, -1)
    });
    const result = resolveBallSurfaceCollision(input);

    expect(result.hit).toBe(false);
    expect(result.contactPoint).toBeNull();
    expect(result.outgoingVelocity.equals(input.velocity)).toBe(true);
    expect(result.outgoingVelocity).not.toBe(input.velocity);
    expect(result.penetrationCorrection.equals(new Vector3(0, 0, 0))).toBe(true);
    expect(result.incidenceAngleDeg).toBeNull();
  });

  it('hits when the crossing point is within the radius-inflated rectangle but outside the bare one', () => {
    // width 2 -> bare half 1; radius 0.4 inflates to half 1.4. Cross at x 1.2.
    const input = createInput({
      previousPosition: new Vector3(1.2, 0, 1),
      nextPosition: new Vector3(1.2, 0, -1),
      radius: 0.4
    });
    const result = resolveBallSurfaceCollision(input);

    expect(result.hit).toBe(true);
  });

  it('hits when the ball is already within contact range at frame start and still approaching', () => {
    // center starts at z 0.05, radius 0.1 -> already touching; moving toward plane.
    const input = createInput({
      previousPosition: new Vector3(0, 0, 0.05),
      nextPosition: new Vector3(0, 0, -0.05),
      velocity: new Vector3(0, 0, -4)
    });
    const result = resolveBallSurfaceCollision(input);

    expect(result.hit).toBe(true);
  });

  it('misses when an approaching ball is already wholly behind the one-sided plane', () => {
    const input = createInput({
      previousPosition: new Vector3(0, 0, -1),
      nextPosition: new Vector3(0, 0, -1.1),
      velocity: new Vector3(0, 0, -4)
    });
    const result = resolveBallSurfaceCollision(input);

    expect(result.hit).toBe(false);
    expect(result.penetrationCorrection.equals(new Vector3(0, 0, 0))).toBe(true);
  });

  it('pushes the ball out by its full overlap when it ends deeply behind the plane', () => {
    const input = createInput({
      previousPosition: new Vector3(0, 0, 0.15),
      nextPosition: new Vector3(0, 0, -0.35),
      velocity: new Vector3(0, 0, -6)
    });
    const result = resolveBallSurfaceCollision(input);

    expect(result.hit).toBe(true);
    expect(result.penetrationCorrection.z).toBeCloseTo(0.45);
  });

  it('misses when the surface is inactive', () => {
    const input = createInput({
      surface: createSurface({ active: false })
    });
    const result = resolveBallSurfaceCollision(input);

    expect(result.hit).toBe(false);
    expect(result.contactPoint).toBeNull();
    expect(result.outgoingVelocity.equals(input.velocity)).toBe(true);
    expect(result.outgoingVelocity).not.toBe(input.velocity);
    expect(result.penetrationCorrection.equals(new Vector3(0, 0, 0))).toBe(true);
    expect(result.incidenceAngleDeg).toBeNull();
  });

  it('steers outgoing velocity exactly to assisted target velocity when assistCorrection is 1', () => {
    const targetVelocity = new Vector3(5, 6, 7);
    const result = resolveBallSurfaceCollision(createInput({
      params: {
        bounceStrength: 0.7,
        assistCorrection: 1
      },
      assistedTargetVelocity: targetVelocity
    }));

    expect(result.hit).toBe(true);
    expect(result.outgoingVelocity.equals(targetVelocity)).toBe(true);
    expect(result.outgoingVelocity).not.toBe(targetVelocity);
  });
});
