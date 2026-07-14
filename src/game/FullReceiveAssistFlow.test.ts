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
  createFullAssistPlatformPose
} from './ReceiveAssistPose';
import { FIXED_SERVE_PRESETS } from './ServePresets';
import { createGravityTrajectoryPredictor } from './TrajectoryPredictor';
import { createReceiveTargetVelocity } from './returnVelocity';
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
        new Vector3(surface.origin.x, surface.origin.y, surface.origin.z),
        midpointRandom
      );
      expect(serve).not.toBeNull();

      const prediction = createGravityTrajectoryPredictor().predict({
        position: serve!.start,
        velocity: serve!.velocity,
        radius: BALL_RADIUS,
        gravity: GRAVITY,
        linearDamping: DAMPING,
        sampleIntervalSeconds: 1 / 120,
        maxTimeSeconds: 2.5,
        maxSamples: 360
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
      const platformControl = createFullAssistPlatformPose({
        horizontalAngle: 0,
        verticalAngle: 0
      });
      const incomingSpeed = new Vector3(
        end.velocity.x,
        end.velocity.y,
        end.velocity.z
      ).length();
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
        params: { bounceStrength: 0.85, assistCorrection: 0.35 },
        assistedTargetVelocity: createReceiveTargetVelocity(
          platformControl,
          Math.max(1, incomingSpeed) * 0.85
        )
      });

      expect(collision.hit).toBe(true);
      expect(collision.outgoingVelocity.toArray().every(Number.isFinite)).toBe(true);
      expect(collision.outgoingVelocity.y).toBeGreaterThan(0);
    }
  );
});
