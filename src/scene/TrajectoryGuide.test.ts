import {
  Mesh,
  MeshBasicMaterial,
  RingGeometry
} from 'three';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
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

    expect(nearLine).toBeInstanceOf(Line2);
    expect((nearLine as Line2).material).toBeInstanceOf(LineMaterial);
    expect(farLine).toBeInstanceOf(Line2);
    expect(((farLine as Line2).material as LineMaterial).opacity)
      .toBeLessThan(((nearLine as Line2).material as LineMaterial).opacity);
    expect(((nearLine as Line2).material as LineMaterial).linewidth)
      .toBeGreaterThan(((farLine as Line2).material as LineMaterial).linewidth);
    expect(((nearLine as Line2).material as LineMaterial).color.getHex()).toBe(0xffa31a);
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

    const nearLine = guide.group.getObjectByName('PredictedTrajectoryNearLine') as Line2;
    const sampleMarkers = guide.group.getObjectByName('PredictedTrajectorySampleMarkers');
    const marker = guide.group.getObjectByName('PredictedLandingMarker') as Mesh<RingGeometry>;

    expect(guide.group.visible).toBe(true);
    expect(nearLine.geometry.getAttribute('instanceStart').count).toBeGreaterThan(0);
    expect(sampleMarkers?.children.map((child) => child.name)).toEqual([
      'PredictedTrajectorySampleMarker',
      'PredictedTrajectorySampleMarker',
      'PredictedTrajectorySampleMarker'
    ]);
    expect(marker.visible).toBe(true);
    expect(marker.position).toMatchObject({ x: 7, y: 0, z: -8 });

    guide.update(0.125);
    expect(marker.scale.x).not.toBe(1);

    guide.hide();
    expect(marker.scale.x).toBe(1);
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

  test('reuses fixed-capacity segment attributes and caps oversized previews', () => {
    const guide = new TrajectoryGuide();
    guide.show(samples);
    const nearLine = guide.group.getObjectByName('PredictedTrajectoryNearLine') as Line2;
    const farLine = guide.group.getObjectByName('PredictedTrajectoryFarLine') as Line2;
    const nearGeometry = nearLine.geometry;
    const farGeometry = farLine.geometry;
    const nearPositions = nearGeometry.getAttribute('instanceStart');
    const farPositions = farGeometry.getAttribute('instanceStart');
    const markers = guide.group.getObjectByName('PredictedTrajectorySampleMarkers')?.children;
    const nearDisposed = vi.fn();
    const farDisposed = vi.fn();
    nearGeometry.addEventListener('dispose', nearDisposed);
    farGeometry.addEventListener('dispose', farDisposed);

    guide.show([
      ...samples,
      { timeSeconds: 0.2, position: { x: 9, y: 10, z: 11 } },
      { timeSeconds: 0.3, position: { x: 12, y: 13, z: 14 } }
    ]);

    expect(nearLine.geometry).toBe(nearGeometry);
    expect(farLine.geometry).toBe(farGeometry);
    expect(nearLine.geometry.getAttribute('instanceStart')).toBe(nearPositions);
    expect(farLine.geometry.getAttribute('instanceStart')).toBe(farPositions);
    expect(nearDisposed).not.toHaveBeenCalled();
    expect(farDisposed).not.toHaveBeenCalled();
    expect(nearLine.geometry.instanceCount).toBe(2);
    expect(farLine.geometry.instanceCount).toBe(1);

    guide.show(Array.from({ length: 91 }, (_, index) => ({
      timeSeconds: index / 10,
      position: { x: index, y: index + 1, z: index + 2 }
    })));

    expect(nearLine.geometry.getAttribute('instanceStart')).toBe(nearPositions);
    expect(farLine.geometry.getAttribute('instanceStart')).toBe(farPositions);
    expect(guide.group.getObjectByName('PredictedTrajectorySampleMarkers')?.children).toBe(markers);
  });
});
