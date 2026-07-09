import { Vector3 } from 'three';

export interface BallIntegrationParams {
  gravity: number;
  linearDamping: number;
}

const DEFAULT_POSITION = new Vector3(0, 1.7, -8);
const DEFAULT_VELOCITY = new Vector3(0, 1.4, 8);
const COLLISION_COOLDOWN_SECONDS = 0.08;
const SERVE_GRAVITY = -9.8;

const randomBetween = (min: number, max: number): number => (
  min + Math.random() * (max - min)
);

export class BallPhysics {
  readonly radius = 0.12;
  readonly position = DEFAULT_POSITION.clone();
  readonly previousPosition = this.position.clone();
  readonly velocity = DEFAULT_VELOCITY.clone();

  private collisionCooldownSeconds = 0;

  get speed(): number {
    return this.velocity.length();
  }

  get isCoolingDown(): boolean {
    return this.collisionCooldownSeconds > 0;
  }

  reset(position = DEFAULT_POSITION, velocity = DEFAULT_VELOCITY): void {
    this.position.copy(position);
    this.previousPosition.copy(position);
    this.velocity.copy(velocity);
    this.collisionCooldownSeconds = 0;
  }

  serve(speed: number): void {
    const start = new Vector3(
      randomBetween(-0.7, 0.7),
      randomBetween(1.55, 2.05),
      -7.5
    );
    const target = new Vector3(
      randomBetween(-0.25, 0.25),
      randomBetween(1.22, 1.42),
      -0.22
    );

    const velocity = this.createServeVelocity(start, target, speed);

    this.position.copy(start);
    this.previousPosition.copy(start);
    this.velocity.copy(velocity);
  }

  integrate(deltaSeconds: number, params: BallIntegrationParams): void {
    this.previousPosition.copy(this.position);
    this.velocity.y += params.gravity * deltaSeconds;
    this.velocity.multiplyScalar(Math.pow(params.linearDamping, deltaSeconds * 60));
    this.position.addScaledVector(this.velocity, deltaSeconds);
    this.collisionCooldownSeconds = Math.max(0, this.collisionCooldownSeconds - deltaSeconds);
  }

  applyCollision(outgoingVelocity: Vector3, penetrationCorrection: Vector3): void {
    this.velocity.copy(outgoingVelocity);
    this.position.add(penetrationCorrection);
    this.startCollisionCooldown(COLLISION_COOLDOWN_SECONDS);
  }

  startCollisionCooldown(seconds: number): void {
    this.collisionCooldownSeconds = Math.max(this.collisionCooldownSeconds, seconds);
  }

  private createServeVelocity(start: Vector3, target: Vector3, speed: number): Vector3 {
    const displacement = target.clone().sub(start);
    const horizontalDistanceSq = displacement.x ** 2 + displacement.z ** 2;
    const a = 0.25 * SERVE_GRAVITY ** 2;
    const b = -displacement.y * SERVE_GRAVITY - speed ** 2;
    const c = horizontalDistanceSq + displacement.y ** 2;
    const discriminant = Math.max(0, b ** 2 - 4 * a * c);
    const flightTimeSq = (-b - Math.sqrt(discriminant)) / (2 * a);
    const flightTime = Math.sqrt(Math.max(flightTimeSq, Number.EPSILON));

    return new Vector3(
      displacement.x / flightTime,
      (displacement.y - 0.5 * SERVE_GRAVITY * flightTime ** 2) / flightTime,
      displacement.z / flightTime
    );
  }
}
