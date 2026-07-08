import { Vector3 } from 'three';

export interface BallIntegrationParams {
  gravity: number;
  linearDamping: number;
}

const DEFAULT_POSITION = new Vector3(0, 1.7, -8);
const DEFAULT_VELOCITY = new Vector3(0, 1.4, 8);
const COLLISION_COOLDOWN_SECONDS = 0.08;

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
      randomBetween(1.6, 2.3),
      -8.5
    );
    const target = new Vector3(
      randomBetween(-0.25, 0.25),
      randomBetween(1, 1.35),
      -0.8
    );

    const direction = target.sub(start);
    direction.y = Math.abs(direction.y);

    this.position.copy(start);
    this.previousPosition.copy(start);
    this.velocity.copy(direction.normalize().multiplyScalar(speed));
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
}
