import type { Vector3 } from 'three';

export interface ContactSurface {
  active: boolean;
  origin: Vector3;
  normal: Vector3;
  right: Vector3;
  up: Vector3;
  width: number;
  height: number;
}

export interface CollisionParams {
  bounceStrength: number;
  assistCorrection: number;
}

export interface CollisionInput {
  previousPosition: Vector3;
  nextPosition: Vector3;
  velocity: Vector3;
  radius: number;
  surface: ContactSurface;
  params: CollisionParams;
  assistedTargetVelocity: Vector3;
}

export interface CollisionResult {
  hit: boolean;
  contactPoint: Vector3 | null;
  outgoingVelocity: Vector3;
  penetrationCorrection: Vector3;
  incidenceAngleDeg: number | null;
}

export interface DebugState {
  isPlatformReady: boolean;
  lastHit: boolean;
  ballSpeed: number;
  incidenceAngleDeg: number | null;
  outgoingSpeed: number;
  contactPoint: Vector3 | null;
}

export interface TunableParams extends CollisionParams {
  gravity: number;
  linearDamping: number;
  lookSensitivity: number;
  visualLockStrength: number;
  surfacePitch: number;
  surfaceWidth: number;
  surfaceHeight: number;
  serveSpeed: number;
  slowMotionScale: number;
  fullAssistPullStrength: number;
  fullAssistMouseSensitivityScale: number;
  fullAssistResidualErrorScale: number;
  fullAssistManualCorrectionRange: number;
  trajectoryAssistRadius: number;
  trajectoryTriggerLeadTime: number;
  /** @deprecated Kept until SceneApp switches its prediction horizon in Task 5. */
  trajectoryAssistTime: number;
  trajectorySampleInterval: number;
}

export interface ContactSurfaceProvider {
  getSurface(): ContactSurface;
}
