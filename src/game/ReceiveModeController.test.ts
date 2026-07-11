import { Quaternion, Vector3 } from 'three';
import { describe, expect, test } from 'vitest';

import { ReceiveModeController } from './ReceiveModeController';

describe('ReceiveModeController', () => {
  const cameraPosition = new Vector3();
  const cameraQuaternion = new Quaternion();
  const pointAt = (horizontalDeg: number, verticalDeg: number): Vector3 => {
    const horizontal = horizontalDeg * Math.PI / 180;
    const vertical = verticalDeg * Math.PI / 180;

    return new Vector3(
      Math.sin(horizontal) * Math.cos(vertical),
      Math.sin(vertical),
      -Math.cos(horizontal) * Math.cos(vertical)
    ).multiplyScalar(4);
  };

  test('accepts balls only within the strict asymmetric view window', () => {
    const mode = new ReceiveModeController();

    expect(mode.update(pointAt(0, 0), cameraPosition, cameraQuaternion)).toBe('receive');
    expect(mode.update(pointAt(25.1, 0), cameraPosition, cameraQuaternion)).toBe('freeLook');
    expect(mode.update(pointAt(-25.1, 0), cameraPosition, cameraQuaternion)).toBe('freeLook');
    expect(mode.update(pointAt(0, 30.1), cameraPosition, cameraQuaternion)).toBe('freeLook');
    expect(mode.update(pointAt(0, -5.1), cameraPosition, cameraQuaternion)).toBe('freeLook');
    expect(mode.update(new Vector3(0, 0, 4), cameraPosition, cameraQuaternion)).toBe('freeLook');
  });

  test('stops receiving immediately when a ball leaves the window', () => {
    const mode = new ReceiveModeController();

    expect(mode.update(pointAt(0, 0), cameraPosition, cameraQuaternion)).toBe('receive');
    expect(mode.update(pointAt(26, 0), cameraPosition, cameraQuaternion)).toBe('freeLook');
  });
});
