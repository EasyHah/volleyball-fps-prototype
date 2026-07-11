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
    expect(controller.confirm()).toEqual(candidate);
    expect(controller.target).toEqual(candidate);

    candidate.x = 0;
    const target = controller.target;
    target.z = 0;
    expect(controller.target).toEqual({ x: passingTrainingConfig.legalLanding.maxX, z: passingTrainingConfig.legalLanding.minZ });
  });

  test('cancels confirmation back to the initial target and permits reselection', () => {
    const controller = new TargetSelectionController(passingTrainingConfig, { x: 0.75, z: -3 });

    controller.enter();
    controller.select({ x: 1, z: -2 });
    controller.requestConfirmation();

    expect(controller.cancel()).toEqual({ x: 0.75, z: -3 });
    expect(controller.state).toBe('selecting');
    expect(controller.candidate).toEqual({ x: 0.75, z: -3 });
    expect(controller.select({ x: 1, z: -2 })).toEqual({ x: 1, z: -2 });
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
  });
});
