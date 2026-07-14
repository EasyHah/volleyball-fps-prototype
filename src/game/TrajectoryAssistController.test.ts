import { describe, expect, test } from 'vitest';

import { TrajectoryAssistController } from './TrajectoryAssistController';
import type { TrajectoryPrediction } from './TrajectoryPredictor';

const prediction = (samples: TrajectoryPrediction['samples']): TrajectoryPrediction => ({ samples });
const trayCenter = { x: 0, y: 0, z: 0 };

describe('TrajectoryAssistController', () => {
  test.each([0.10, 0.25, 0.40])(
    'activates when the interpolated radius entry is at or below a %s second lead',
    (triggerLeadTime) => {
      const controller = new TrajectoryAssistController({
        slowMotionScale: 0.35,
        receivingRadius: 1,
        maxFutureSeconds: 1.5,
        triggerLeadTime
      });

      controller.update(prediction([
        { timeSeconds: 0, position: { x: -(triggerLeadTime + 1), y: 0, z: 0 } },
        { timeSeconds: triggerLeadTime + 1, position: { x: 0, y: 0, z: 0 } }
      ]), trayCenter);

      expect(controller.earliestRadiusEntryTime).toBeCloseTo(triggerLeadTime);
      expect(controller.isActive).toBe(true);
      expect(controller.effectiveTimeScale).toBe(0.35);
      expect(controller.shouldShowGuide).toBe(true);
    }
  );

  test.each([0.10, 0.25, 0.40])(
    'does not activate when the interpolated radius entry is later than a %s second lead',
    (triggerLeadTime) => {
      const controller = new TrajectoryAssistController({
        slowMotionScale: 0.35,
        receivingRadius: 1,
        maxFutureSeconds: 1.5,
        triggerLeadTime
      });

      controller.update(prediction([
        { timeSeconds: 0, position: { x: -(triggerLeadTime + 1.01), y: 0, z: 0 } },
        { timeSeconds: triggerLeadTime + 1.01, position: { x: 0, y: 0, z: 0 } }
      ]), trayCenter);

      expect(controller.earliestRadiusEntryTime).toBeCloseTo(triggerLeadTime + 0.01);
      expect(controller.isActive).toBe(false);
    }
  );

  test('does not activate for a path outside the exact receiving radius', () => {
    const controller = new TrajectoryAssistController();

    controller.update(prediction([
      { timeSeconds: 0, position: { x: -2, y: 1.01, z: 0 } },
      { timeSeconds: 1, position: { x: 2, y: 1.01, z: 0 } }
    ]), trayCenter);

    expect(controller.earliestRadiusEntryTime).toBeNull();
    expect(controller.isActive).toBe(false);
    expect(controller.effectiveTimeScale).toBe(1);
  });

  test('reports immediate entry when the first valid sample is already inside the exact receiving sphere', () => {
    const controller = new TrajectoryAssistController();

    controller.update(prediction([
      { timeSeconds: 0, position: { x: 0.99, y: 0, z: 0 } }
    ]), trayCenter);

    expect(controller.earliestRadiusEntryTime).toBe(0);
    expect(controller.isActive).toBe(true);
  });

  test('does not activate for an otherwise intersecting path after the future horizon', () => {
    const controller = new TrajectoryAssistController();

    controller.update(prediction([
      { timeSeconds: 1.6, position: { x: -2, y: 0, z: 0 } },
      { timeSeconds: 2, position: { x: 2, y: 0, z: 0 } }
    ]), trayCenter);

    expect(controller.isActive).toBe(false);
  });

  test('clips a horizon-straddling segment before checking its receiving-range entry', () => {
    const controller = new TrajectoryAssistController();

    controller.update(prediction([
      { timeSeconds: 1, position: { x: -4, y: 0, z: 0 } },
      { timeSeconds: 2, position: { x: 0, y: 0, z: 0 } }
    ]), trayCenter);

    expect(controller.isActive).toBe(false);
  });

  test('rejects an invalid slow-motion scale rather than activating with an unsafe time scale', () => {
    const controller = new TrajectoryAssistController({
      slowMotionScale: 0,
      receivingRadius: 1,
      maxFutureSeconds: 1.5,
      triggerLeadTime: 0.25
    });

    controller.update(prediction([
      { timeSeconds: 0, position: { x: -2, y: 0, z: 0 } },
      { timeSeconds: 1, position: { x: 2, y: 0, z: 0 } }
    ]), trayCenter);

    expect(controller.isActive).toBe(false);
    expect(controller.effectiveTimeScale).toBe(1);
  });

  test('latches after activation even when later predictions miss', () => {
    const controller = new TrajectoryAssistController();
    controller.update(prediction([
      { timeSeconds: 0, position: { x: -2, y: 0, z: 0 } },
      { timeSeconds: 1, position: { x: 2, y: 0, z: 0 } }
    ]), trayCenter);

    controller.update(prediction([
      { timeSeconds: 0, position: { x: -2, y: 2, z: 0 } },
      { timeSeconds: 1, position: { x: 2, y: 2, z: 0 } }
    ]), trayCenter);

    expect(controller.isActive).toBe(true);
  });

  test('preserves the guide preference while parent slow motion is disabled and clears terminal state', () => {
    const controller = new TrajectoryAssistController();
    controller.setLandingGuideEnabled(false);
    controller.setSlowMotionEnabled(false);

    expect(controller.shouldShowGuide).toBe(false);
    controller.setLandingGuideEnabled(true);
    expect(controller.shouldShowGuide).toBe(false);

    controller.setSlowMotionEnabled(true);
    controller.update(prediction([
      { timeSeconds: 0, position: { x: -2, y: 0, z: 0 } },
      { timeSeconds: 1, position: { x: 2, y: 0, z: 0 } }
    ]), trayCenter);
    expect(controller.isActive).toBe(true);
    expect(controller.shouldShowGuide).toBe(false);

    controller.clear();
    expect(controller.isActive).toBe(false);
    expect(controller.effectiveTimeScale).toBe(1);
    expect(controller.shouldShowGuide).toBe(false);
  });

  test('starts with both preferences enabled and allows the child only while parent is enabled', () => {
    const controller = new TrajectoryAssistController();

    expect(controller.isSlowMotionEnabled).toBe(true);
    expect(controller.isLandingGuideEnabled).toBe(true);
    controller.setLandingGuideEnabled(false);
    expect(controller.isLandingGuideEnabled).toBe(false);
  });

  test('activates full-assist bullet time when a candidate is theoretically reachable', () => {
    const controller = new TrajectoryAssistController({
      slowMotionScale: 0.35,
      receivingRadius: 1,
      maxFutureSeconds: 1.5,
      triggerLeadTime: 0.25
    });
    controller.startBall();

    controller.updateReachableCandidates({
      player: { x: 0, z: 0 },
      candidates: [{ timeSeconds: 0.5, playerTarget: { x: 2.7, z: 0 } }],
      maximumMoveSpeed: 5,
      captureExtent: 0.25
    });

    expect(controller.earliestReachableCandidateTime).toBeCloseTo(0.5);
    expect(controller.isActive).toBe(true);
    expect(controller.effectiveTimeScale).toBe(0.35);
  });

  test('does not activate full-assist bullet time when the candidate is beyond move reach plus capture extent', () => {
    const controller = new TrajectoryAssistController();
    controller.startBall();

    controller.updateReachableCandidates({
      player: { x: 0, z: 0 },
      candidates: [{ timeSeconds: 0.5, playerTarget: { x: 2.76, z: 0 } }],
      maximumMoveSpeed: 5,
      captureExtent: 0.25
    });

    expect(controller.earliestReachableCandidateTime).toBeNull();
    expect(controller.isActive).toBe(false);
  });

  test('full-assist reachable trigger respects horizon, parent preference, and ball lifecycle', () => {
    const controller = new TrajectoryAssistController({
      slowMotionScale: 0.35,
      receivingRadius: 1,
      maxFutureSeconds: 1.5
    });

    controller.updateReachableCandidates({
      player: { x: 0, z: 0 },
      candidates: [{ timeSeconds: 0.5, playerTarget: { x: 1, z: 0 } }],
      maximumMoveSpeed: 5,
      captureExtent: 0
    });
    expect(controller.isActive).toBe(false);

    controller.startBall();
    controller.updateReachableCandidates({
      player: { x: 0, z: 0 },
      candidates: [{ timeSeconds: 1.6, playerTarget: { x: 1, z: 0 } }],
      maximumMoveSpeed: 5,
      captureExtent: 0
    });
    expect(controller.isActive).toBe(false);

    controller.setSlowMotionEnabled(false);
    controller.updateReachableCandidates({
      player: { x: 0, z: 0 },
      candidates: [{ timeSeconds: 0.5, playerTarget: { x: 1, z: 0 } }],
      maximumMoveSpeed: 5,
      captureExtent: 0
    });
    expect(controller.isActive).toBe(false);
  });

  test('does not reactivate after the ball ends until a new ball starts', () => {
    const controller = new TrajectoryAssistController();
    const incoming = prediction([
      { timeSeconds: 0, position: { x: -2, y: 0, z: 0 } },
      { timeSeconds: 1, position: { x: 2, y: 0, z: 0 } }
    ]);

    controller.update(incoming, trayCenter);
    expect(controller.isActive).toBe(true);

    controller.endBall();
    controller.update(incoming, trayCenter);
    expect(controller.isActive).toBe(false);

    controller.startBall();
    controller.update(incoming, trayCenter);
    expect(controller.isActive).toBe(true);
  });

  test('prepares trajectory assistance on an explicit full-assist request without a radius update', () => {
    const controller = new TrajectoryAssistController();

    controller.startBall();
    controller.requestPreparation();

    expect(controller.isActive).toBe(true);
    expect(controller.effectiveTimeScale).toBe(0.35);
    expect(controller.shouldShowGuide).toBe(true);
  });

  test.each([
    ['slow motion is disabled', (controller: TrajectoryAssistController) => controller.setSlowMotionEnabled(false)],
    ['the time scale is invalid', () => undefined],
    ['the ball has ended', (controller: TrajectoryAssistController) => controller.endBall()]
  ])('ignores an explicit preparation request when %s', (_reason, prepare) => {
    const controller = new TrajectoryAssistController({
      slowMotionScale: _reason === 'the time scale is invalid' ? 0 : 0.35,
      receivingRadius: 1,
      maxFutureSeconds: 1.5
    });

    controller.startBall();
    prepare(controller);
    controller.requestPreparation();

    expect(controller.isActive).toBe(false);
    expect(controller.effectiveTimeScale).toBe(1);
  });

  test('resets an earlier explicit preparation when a new ball starts', () => {
    const controller = new TrajectoryAssistController();

    controller.startBall();
    controller.requestPreparation();
    expect(controller.isActive).toBe(true);

    controller.startBall();

    expect(controller.isActive).toBe(false);
    expect(controller.effectiveTimeScale).toBe(1);
  });

  test('ignores an explicit preparation request before a ball starts', () => {
    const controller = new TrajectoryAssistController();

    controller.requestPreparation();

    expect(controller.isActive).toBe(false);
    expect(controller.effectiveTimeScale).toBe(1);
  });

  test('prepares slow motion without showing a disabled landing guide', () => {
    const controller = new TrajectoryAssistController();
    controller.setLandingGuideEnabled(false);
    controller.startBall();

    controller.requestPreparation();

    expect(controller.isActive).toBe(true);
    expect(controller.effectiveTimeScale).toBe(0.35);
    expect(controller.shouldShowGuide).toBe(false);
  });
});
