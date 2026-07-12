import {
  BufferGeometry,
  Line,
  LineBasicMaterial,
  Mesh,
  MeshBasicMaterial,
  RingGeometry
} from 'three';
import { describe, expect, test, vi } from 'vitest';

import type { GroundLanding, TrajectorySample } from '../game/TrajectoryPredictor';
import { TrajectoryGuide } from './TrajectoryGuide';

const samples: TrajectorySample[] = [
  { timeSeconds: 0, position: { x: -1, y: 2, z: 3 } },
  { timeSeconds: 0.1, position: { x: 4, y: 5, z: -6 } }
];

describe('TrajectoryGuide', () => {
  test('creates named noncollidable trajectory and landing children', () => {
    const guide = new TrajectoryGuide();

    expect(guide.group.name).toBe('TrajectoryGuide');
    expect(guide.group.userData.collidable).toBe(false);

    const line = guide.group.getObjectByName('PredictedTrajectoryLine');
    const marker = guide.group.getObjectByName('PredictedLandingMarker');

    expect(line).toBeInstanceOf(Line);
    expect((line as Line).geometry).toBeInstanceOf(BufferGeometry);
    expect((line as Line).material).toBeInstanceOf(LineBasicMaterial);
    expect(marker).toBeInstanceOf(Mesh);
    expect((marker as Mesh).geometry).toBeInstanceOf(RingGeometry);
    expect((marker as Mesh).material).toBeInstanceOf(MeshBasicMaterial);
    expect(marker?.rotation.x).toBe(-Math.PI / 2);
    expect(marker?.position.y).toBe(0);
  });

  test('shows samples as line positions and places a marker at the ground landing', () => {
    const guide = new TrajectoryGuide();
    const landing: GroundLanding = { timeSeconds: 0.24, position: { x: 7, z: -8 } };

    guide.show(samples, landing);

    const line = guide.group.getObjectByName('PredictedTrajectoryLine') as Line<BufferGeometry>;
    const marker = guide.group.getObjectByName('PredictedLandingMarker') as Mesh<RingGeometry>;

    expect(guide.group.visible).toBe(true);
    expect(Array.from(line.geometry.getAttribute('position').array)).toEqual([-1, 2, 3, 4, 5, -6]);
    expect(marker.visible).toBe(true);
    expect(marker.position).toMatchObject({ x: 7, y: 0, z: -8 });
  });

  test('hides the whole guide and its landing marker when no landing is predicted', () => {
    const guide = new TrajectoryGuide();
    guide.show(samples, { timeSeconds: 0.24, position: { x: 7, z: -8 } });

    guide.hide();

    expect(guide.group.visible).toBe(false);

    guide.show(samples);

    expect(guide.group.visible).toBe(true);
    expect(guide.group.getObjectByName('PredictedLandingMarker')?.visible).toBe(false);
  });

  test('disposes the previous line geometry before replacing it', () => {
    const guide = new TrajectoryGuide();
    guide.show(samples);
    const previousGeometry = (guide.group.getObjectByName('PredictedTrajectoryLine') as Line).geometry;
    const disposed = vi.fn();
    previousGeometry.addEventListener('dispose', disposed);

    guide.show(samples);

    expect(disposed).toHaveBeenCalledOnce();
  });
});
