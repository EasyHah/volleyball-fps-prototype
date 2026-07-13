import { describe, expect, test } from 'vitest';

import { ServePresetController } from './ServePresetController';

describe('ServePresetController', () => {
  test('selects Standard by default and preserves the active serve when selection changes', () => {
    const controller = new ServePresetController();

    expect(controller.selectedPresetId).toBe('standard');
    expect(controller.activePresetId).toBeNull();

    controller.resolveNext();
    controller.select('left');

    expect(controller.selectedPresetId).toBe('left');
    expect(controller.activePresetId).toBe('standard');
  });

  test('resolves Random to a fixed preset and records that active choice', () => {
    const controller = new ServePresetController();
    controller.select('random');

    const resolved = controller.resolveNext(() => 0.99);

    expect(resolved.id).toBe('high');
    expect(controller.activePresetId).toBe('high');
    expect(resolved.id).not.toBe('random');
  });

  test('resolves a fixed selection and records it as active', () => {
    const controller = new ServePresetController();
    controller.select('deep');

    expect(controller.resolveNext().id).toBe('deep');
    expect(controller.activePresetId).toBe('deep');
  });

  test('does not expose caller-mutable configurations', () => {
    const controller = new ServePresetController();
    const resolved = controller.resolveNext();

    expect(Object.isFrozen(resolved)).toBe(true);
    expect(Object.isFrozen(resolved.speed)).toBe(true);
    expect(() => {
      (resolved.speed as { min: number }).min = 99;
    }).toThrow(TypeError);
    expect(controller.resolveNext().speed.min).not.toBe(99);
  });
});
