import { describe, expect, test } from 'vitest';

import { TargetSelectionController } from './TargetSelectionController';
import { passingTrainingConfig } from './passingTrainingConfig';

describe('TargetSelectionController', () => {
  test('clamps a selected target, confirms it, and keeps owned point copies', () => {
    const initialTarget = { x: 0.75, z: -3 };
    const controller = new TargetSelectionController(passingTrainingConfig, initialTarget);

    initialTarget.x = 99;
    expect(controller.target).toEqual({ x: 0.75, z: -3 });

    controller.enter();
    const candidate = controller.select({ x: 99, z: -99 });

    expect(candidate).toEqual({ x: passingTrainingConfig.legalLanding.maxX, z: passingTrainingConfig.legalLanding.minZ });
    expect(controller.requestConfirmation()).toBe(true);
    const confirmedTarget = controller.confirm();

    expect(confirmedTarget).toEqual(candidate);
    expect(controller.state).toBe('playing');
    expect(controller.target).toEqual(candidate);

    candidate.x = 0;
    confirmedTarget.z = 0;
    const target = controller.target;
    target.z = 0;
    expect(controller.target).toEqual({ x: passingTrainingConfig.legalLanding.maxX, z: passingTrainingConfig.legalLanding.minZ });
  });

  test('cancels confirmation back to the initial target and permits reselection', () => {
    const controller = new TargetSelectionController(passingTrainingConfig, { x: 0.75, z: -3 });

    controller.enter();
    controller.select({ x: 1, z: -2 });
    controller.requestConfirmation();

    const restoredTarget = controller.cancel();

    expect(restoredTarget).toEqual({ x: 0.75, z: -3 });
    expect(controller.state).toBe('selecting');
    expect(controller.candidate).toEqual({ x: 0.75, z: -3 });
    restoredTarget.x = 0;
    expect(controller.target).toEqual({ x: 0.75, z: -3 });
    expect(controller.select({ x: 1, z: -2 })).toEqual({ x: 1, z: -2 });
  });

  test('cancels to the most recently confirmed target', () => {
    const controller = new TargetSelectionController(passingTrainingConfig, { x: 0.75, z: -3 });

    controller.enter();
    controller.select({ x: 1, z: -2 });
    controller.requestConfirmation();
    controller.confirm();
    controller.enter();
    controller.select({ x: 2, z: -1 });
    controller.requestConfirmation();

    expect(controller.cancel()).toEqual({ x: 1, z: -2 });
  });

  test('rejects invalid state transitions', () => {
    const controller = new TargetSelectionController(passingTrainingConfig, { x: 0.75, z: -3 });

    expect(() => controller.select({ x: 0, z: -3 })).toThrow();
    expect(() => controller.requestConfirmation()).toThrow();
    expect(() => controller.confirm()).toThrow();
    expect(() => controller.cancel()).toThrow();

    controller.enter();
    expect(() => controller.enter()).toThrow();
    controller.select({ x: 0, z: -3 });
    controller.requestConfirmation();
    expect(() => controller.select({ x: 0, z: -3 })).toThrow();
    expect(() => controller.requestConfirmation()).toThrow();
    expect(() => controller.enter()).toThrow();
  });
});
