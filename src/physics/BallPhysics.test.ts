import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';

import { BallPhysics } from './BallPhysics';

describe('BallPhysics', () => {
  it('stores previousPosition before moving and gravity moves ball downward', () => {
    const ball = new BallPhysics();
    const startPosition = ball.position.clone();
    const startVelocityY = ball.velocity.y;

    ball.integrate(0.1, {
      gravity: -9.8,
      linearDamping: 1
    });

    expect(ball.previousPosition.equals(startPosition)).toBe(true);
    expect(ball.position.y).toBeLessThan(startPosition.y + startVelocityY * 0.1);
    expect(ball.velocity.y).toBeLessThan(startVelocityY);
  });

  it('serve starts from front and sends ball toward player', () => {
    const ball = new BallPhysics();

    ball.serve(9);

    expect(ball.position.z).toBeLessThan(-5);
    expect(ball.velocity.z).toBeGreaterThan(0);
    expect(ball.velocity.y).toBeGreaterThan(0);
    expect(ball.speed).toBeCloseTo(9);
  });

  it('collision cooldown counts down to zero', () => {
    const ball = new BallPhysics();

    ball.applyCollision(new Vector3(1, 2, 3), new Vector3(0.1, 0.2, 0.3));

    expect(ball.isCoolingDown).toBe(true);

    ball.integrate(0.04, {
      gravity: 0,
      linearDamping: 1
    });

    expect(ball.isCoolingDown).toBe(true);

    ball.integrate(0.04, {
      gravity: 0,
      linearDamping: 1
    });

    expect(ball.isCoolingDown).toBe(false);
  });
});
