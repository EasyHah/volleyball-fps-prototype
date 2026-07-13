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

  it('serve starts from front and above, descending toward the player', () => {
    const ball = new BallPhysics();

    ball.serve(9);

    expect(ball.position.z).toBeLessThan(-4);
    expect(ball.velocity.z).toBeGreaterThan(0);
    expect(ball.velocity.y).toBeLessThan(0);
    expect(ball.speed).toBeCloseTo(9);
  });

  it('serve trajectory reaches the default target area near the player', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const ball = new BallPhysics();

    ball.serve(8.5);

    let reached = false;
    for (let i = 0; i < 160; i += 1) {
      ball.integrate(1 / 120, { gravity: -9.8, linearDamping: 0.9995 });
      if (ball.position.z >= -0.3) {
        expect(ball.position.y).toBeGreaterThan(1.05);
        expect(ball.position.y).toBeLessThan(1.65);
        reached = true;
        break;
      }
    }
    expect(reached).toBe(true);
  });

  it('serve is ignored while the ball is already active', () => {
    const random = vi.spyOn(Math, 'random');
    random.mockReturnValue(0.5);
    const ball = new BallPhysics();

    expect(ball.serve(8.5)).toBe(true);
    const servedPosition = ball.position.clone();
    const servedVelocity = ball.velocity.clone();

    random.mockReturnValue(0.9);
    expect(ball.serve(8.5)).toBe(false);

    expect(ball.position.equals(servedPosition)).toBe(true);
    expect(ball.velocity.equals(servedVelocity)).toBe(true);
  });

  it('serveState starts only inactive balls and copies fresh physics state', () => {
    const ball = new BallPhysics();
    ball.integrate(0.1, { gravity: -9.8, linearDamping: 1 });
    ball.applyCollision(new Vector3(1, 2, 3), new Vector3());
    ball.markDead();
    const start = new Vector3(2, 3, 4);
    const velocity = new Vector3(-1, 5, 6);

    expect(ball.serveState(start, velocity)).toBe(true);
    expect(ball.isActive).toBe(true);
    expect(ball.position.equals(start)).toBe(true);
    expect(ball.previousPosition.equals(start)).toBe(true);
    expect(ball.velocity.equals(velocity)).toBe(true);
    expect(ball.isCoolingDown).toBe(false);

    start.set(99, 99, 99);
    velocity.set(99, 99, 99);
    expect(ball.position.equals(start)).toBe(false);
    expect(ball.velocity.equals(velocity)).toBe(false);
    expect(ball.serveState(new Vector3(), new Vector3())).toBe(false);
  });

  it('serve is allowed again after the ball is marked dead', () => {
    const random = vi.spyOn(Math, 'random');
    random.mockReturnValue(0.5);
    const ball = new BallPhysics();

    ball.serve(8.5);

    ball.markDead();

    expect(ball.isActive).toBe(false);

    const deadPosition = ball.position.clone();
    random.mockReturnValue(0.9);
    expect(ball.serve(8.5)).toBe(true);

    expect(ball.isActive).toBe(true);
    expect(ball.position.equals(deadPosition)).toBe(false);
  });

  it('serve targets a provided tray position instead of the default', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const ball = new BallPhysics();
    const movedTray = new Vector3(0.5, 1.15, -0.05);

    ball.serve(8.5, movedTray);

    // random=0.5 → start x = -0.6+0.5*1.2=0.0, y=2.6+0.5*0.6=2.9, z=-4.5
    // target x = -0.2+0.5*0.4=0.0, y=1.15, z=-0.05
    // ball moves +Z (toward -0.05 player-close target)
    expect(ball.velocity.z).toBeGreaterThan(0);
    expect(ball.speed).toBeCloseTo(8.5);

    let reachedTrayZ = false;
    for (let i = 0; i < 160; i++) {
      ball.integrate(1 / 120, { gravity: -9.8, linearDamping: 0.9995 });
      if (ball.position.z >= movedTray.z - 0.2) {
        expect(ball.position.y).toBeGreaterThan(movedTray.y - 0.15);
        expect(ball.position.y).toBeLessThan(movedTray.y + 0.15);
        reachedTrayZ = true;
        break;
      }
    }
    expect(reachedTrayZ).toBe(true);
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
