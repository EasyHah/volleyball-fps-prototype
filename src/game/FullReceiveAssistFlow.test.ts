import { describe, expect, test } from 'vitest';
import { Vector3 } from 'three';

import { createConfiguredServe } from './ConfiguredServe';
import {
  adaptFullReceiveAssistCandidate,
  createVelocityBearingSamples
} from './FullReceiveAssistIntegration';
import { findPredictedPlatformContact, type PredictedSurfaceSnapshot } from './PredictedPlatformContact';
import {
  FULL_ASSIST_STANDARD_PITCH,
} from './ReceiveAssistPose';
import { passingTrainingConfig } from './passingTrainingConfig';
import { FIXED_SERVE_PRESETS } from './ServePresets';
import { createGravityTrajectoryPredictor } from './TrajectoryPredictor';
import { solveAssistedReturnVelocity } from './returnVelocity';
import { resolveBallSurfaceCollision } from '../physics/CollisionResolver';

const GRAVITY = -9.8;
const DAMPING = 0.9995;
const BALL_RADIUS = 0.12;
const CAMERA_POSITION = new Vector3(0, 1.55, 0.25);
const LOCAL_ORIGIN = new Vector3(0, -0.22, -0.42);
const midpointRandom = (): number => 0.5;

const createStandardSurface = (): PredictedSurfaceSnapshot => {
  const pitch = 18 * Math.PI / 180 + FULL_ASSIST_STANDARD_PITCH;
  const right = new Vector3(-1, 0, 0);
  const up = new Vector3(0, 0, 1).applyAxisAngle(right, pitch);
  const normal = right.clone().cross(up).normalize();
  const origin = CAMERA_POSITION.clone().add(LOCAL_ORIGIN);
  return {
    origin,
    normal,
    right,
    up,
    width: 1.35,
    height: 0.52
  };
};

describe('full receive assist prediction-to-collision contract', () => {
  test.each(FIXED_SERVE_PRESETS)(
    'centres and physically resolves the $displayName preset',
    (preset) => {
      const surface = createStandardSurface();
      const serve = createConfiguredServe(
        preset,
        midpointRandom
      );
      expect(serve).not.toBeNull();

      const prediction = createGravityTrajectoryPredictor().predict({
        position: serve!.start,
        velocity: serve!.velocity,
        radius: BALL_RADIUS,
        gravity: GRAVITY,
        linearDamping: DAMPING,
        sampleIntervalSeconds: 1 / 60,
        maxTimeSeconds: 2.5,
        maxSamples: 180
      });
      const velocitySamples = createVelocityBearingSamples(
        prediction,
        serve!.velocity,
        GRAVITY,
        DAMPING
      );
      const adapted = adaptFullReceiveAssistCandidate({
        samples: velocitySamples,
        surface,
        ballRadius: BALL_RADIUS,
        player: { x: CAMERA_POSITION.x, z: CAMERA_POSITION.z }
      });
      expect(adapted).not.toBeNull();

      const movedSurface = {
        ...surface,
        origin: adapted!.contactPoint
      };
      const physicalContact = findPredictedPlatformContact(
        velocitySamples,
        movedSurface,
        BALL_RADIUS
      );
      expect(physicalContact).not.toBeNull();

      const endIndex = velocitySamples.findIndex(
        (sample) => sample.timeSeconds >= physicalContact!.timeSeconds
      );
      expect(endIndex).toBeGreaterThan(0);
      const start = velocitySamples[endIndex - 1]!;
      const end = velocitySamples[endIndex]!;
      const assistedOrigin = new Vector3(
        movedSurface.origin.x,
        movedSurface.origin.y,
        movedSurface.origin.z
      ).addScaledVector(
        new Vector3(movedSurface.normal.x, movedSurface.normal.y, movedSurface.normal.z),
        BALL_RADIUS
      );
      const targetSolution = solveAssistedReturnVelocity({
        origin: assistedOrigin,
        target: passingTrainingConfig.defaultTarget,
        legalLanding: passingTrainingConfig.legalLanding,
        goodScoreRadius: passingTrainingConfig.landing.goodScoreDistance,
        residual: { lateral: 0, depth: 0 },
        residualErrorScale: 0.65,
        manualCorrectionRange: 0.85,
        gravity: GRAVITY,
        linearDamping: DAMPING,
        ballRadius: BALL_RADIUS,
        horizontalAngle: 0,
        verticalAngle: 0
      });
      expect(targetSolution).not.toBeNull();
      const collision = resolveBallSurfaceCollision({
        previousPosition: new Vector3(start.position.x, start.position.y, start.position.z),
        nextPosition: new Vector3(end.position.x, end.position.y, end.position.z),
        velocity: new Vector3(end.velocity.x, end.velocity.y, end.velocity.z),
        radius: BALL_RADIUS,
        surface: {
          active: true,
          origin: new Vector3(movedSurface.origin.x, movedSurface.origin.y, movedSurface.origin.z),
          normal: new Vector3(movedSurface.normal.x, movedSurface.normal.y, movedSurface.normal.z),
          right: new Vector3(movedSurface.right.x, movedSurface.right.y, movedSurface.right.z),
          up: new Vector3(movedSurface.up.x, movedSurface.up.y, movedSurface.up.z),
          width: movedSurface.width,
          height: movedSurface.height
        },
        params: { bounceStrength: 0.85, assistCorrection: 1 },
        assistedTargetVelocity: targetSolution!.velocity
      });

      expect(collision.hit).toBe(true);
      expect(collision.outgoingVelocity.toArray().every(Number.isFinite)).toBe(true);
      expect(collision.outgoingVelocity.y).toBeGreaterThan(0);

      const postCollisionPosition = new Vector3(
        end.position.x,
        end.position.y,
        end.position.z
      ).add(collision.penetrationCorrection);
      const returnPrediction = createGravityTrajectoryPredictor().predict({
        position: postCollisionPosition,
        velocity: collision.outgoingVelocity,
        radius: BALL_RADIUS,
        gravity: GRAVITY,
        linearDamping: DAMPING,
        sampleIntervalSeconds: 1 / 30,
        maxTimeSeconds: 2,
        maxSamples: 61
      });
      const landing = returnPrediction.groundLanding;
      expect(landing).toBeDefined();
      expect(landing!.position.x).toBeGreaterThanOrEqual(passingTrainingConfig.legalLanding.minX);
      expect(landing!.position.x).toBeLessThanOrEqual(passingTrainingConfig.legalLanding.maxX);
      expect(landing!.position.z).toBeGreaterThanOrEqual(passingTrainingConfig.legalLanding.minZ);
      expect(landing!.position.z).toBeLessThanOrEqual(passingTrainingConfig.legalLanding.maxZ);
      const targetDistance = Math.hypot(
        landing!.position.x - passingTrainingConfig.defaultTarget.x,
        landing!.position.z - passingTrainingConfig.defaultTarget.z
      );
      expect(targetDistance).toBeLessThanOrEqual(passingTrainingConfig.landing.goodScoreDistance);
    }
  );

  test('residual return error is visible and manual adjustment can improve it', () => {
    const origin = { x: 0, y: 1.35, z: 0 };
    const target = passingTrainingConfig.defaultTarget;
    const base = solveAssistedReturnVelocity({
      origin,
      target,
      legalLanding: passingTrainingConfig.legalLanding,
      goodScoreRadius: passingTrainingConfig.landing.goodScoreDistance,
      residual: { lateral: 1, depth: 0 },
      residualErrorScale: 0.65,
      manualCorrectionRange: 0.85,
      gravity: GRAVITY,
      linearDamping: DAMPING,
      ballRadius: BALL_RADIUS,
      horizontalAngle: 0,
      verticalAngle: 0
    });
    const corrected = solveAssistedReturnVelocity({
      origin,
      target,
      legalLanding: passingTrainingConfig.legalLanding,
      goodScoreRadius: passingTrainingConfig.landing.goodScoreDistance,
      residual: { lateral: 1, depth: 0 },
      residualErrorScale: 0.65,
      manualCorrectionRange: 0.85,
      gravity: GRAVITY,
      linearDamping: DAMPING,
      ballRadius: BALL_RADIUS,
      horizontalAngle: 0.12,
      verticalAngle: 0
    });

    expect(base).not.toBeNull();
    expect(corrected).not.toBeNull();
    expect(Math.hypot(base!.landing.x - target.x, base!.landing.z - target.z))
      .toBeGreaterThan(0.35);
    expect(Math.hypot(corrected!.landing.x - target.x, corrected!.landing.z - target.z))
      .toBeLessThan(Math.hypot(base!.landing.x - target.x, base!.landing.z - target.z));
  });
});
