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
  test('creates bright near and faded far trajectory segments with named sample markers', () => {
    const guide = new TrajectoryGuide();

    expect(guide.group.name).toBe('TrajectoryGuide');
    expect(guide.group.userData.collidable).toBe(false);

    const nearLine = guide.group.getObjectByName('PredictedTrajectoryNearLine');
    const farLine = guide.group.getObjectByName('PredictedTrajectoryFarLine');
    const marker = guide.group.getObjectByName('PredictedLandingMarker');
    const sampleMarkers = guide.group.getObjectByName('PredictedTrajectorySampleMarkers');

    expect(nearLine).toBeInstanceOf(Line);
    expect((nearLine as Line).geometry).toBeInstanceOf(BufferGeometry);
    expect((nearLine as Line).material).toBeInstanceOf(LineBasicMaterial);
    expect(farLine).toBeInstanceOf(Line);
    expect(((farLine as Line).material as LineBasicMaterial).opacity)
      .toBeLessThan(((nearLine as Line).material as LineBasicMaterial).opacity);
    expect(sampleMarkers?.name).toBe('PredictedTrajectorySampleMarkers');
    expect(marker).toBeInstanceOf(Mesh);
    expect((marker as Mesh).geometry).toBeInstanceOf(RingGeometry);
    expect((marker as Mesh).material).toBeInstanceOf(MeshBasicMaterial);
    expect((marker as Mesh<RingGeometry>).geometry.parameters.outerRadius).toBeGreaterThan(0.24);
    expect(marker?.rotation.x).toBe(-Math.PI / 2);
    expect(marker?.position.y).toBe(0);
  });

  test('shows samples as line positions and places a marker at the ground landing', () => {
    const guide = new TrajectoryGuide();
    const landing: GroundLanding = { timeSeconds: 0.24, position: { x: 7, z: -8 } };

    guide.show(samples, landing);

    const nearLine = guide.group.getObjectByName('PredictedTrajectoryNearLine') as Line<BufferGeometry>;
    const sampleMarkers = guide.group.getObjectByName('PredictedTrajectorySampleMarkers');
    const marker = guide.group.getObjectByName('PredictedLandingMarker') as Mesh<RingGeometry>;

    expect(guide.group.visible).toBe(true);
    expect(Array.from(nearLine.geometry.getAttribute('position').array)).toEqual([-1, 2, 3, 4, 5, -6]);
    expect(sampleMarkers?.children.map((child) => child.name)).toEqual([
      'PredictedTrajectorySampleMarker',
      'PredictedTrajectorySampleMarker',
      'PredictedTrajectorySampleMarker'
    ]);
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

  test('disposes replaced segment geometries while retaining reusable markers', () => {
    const guide = new TrajectoryGuide();
    guide.show(samples);
    const previousGeometry = (guide.group.getObjectByName('PredictedTrajectoryNearLine') as Line).geometry;
    const markers = guide.group.getObjectByName('PredictedTrajectorySampleMarkers')?.children;
    const disposed = vi.fn();
    previousGeometry.addEventListener('dispose', disposed);

    guide.show(samples);

    expect(disposed).toHaveBeenCalledOnce();
    expect(guide.group.getObjectByName('PredictedTrajectorySampleMarkers')?.children).toBe(markers);
  });
});
