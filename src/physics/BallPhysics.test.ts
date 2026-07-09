import { afterEach, describe, expect, it, vi } from 'vitest';
import { Vector3 } from 'three';

import { BallPhysics } from './BallPhysics';

describe('BallPhysics', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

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

  it('serve trajectory reaches the arm platform height near the player', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);

    const ball = new BallPhysics();

    ball.serve(8.5);

    let heightNearPlatform: number | null = null;

    for (let i = 0; i < 160; i += 1) {
      ball.integrate(1 / 120, {
        gravity: -9.8,
        linearDamping: 0.9995
      });

      if (ball.position.z >= -0.3) {
        heightNearPlatform = ball.position.y;
        break;
      }
    }

    expect(heightNearPlatform).not.toBeNull();
    expect(heightNearPlatform).toBeGreaterThan(1.05);
    expect(heightNearPlatform).toBeLessThan(1.65);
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
