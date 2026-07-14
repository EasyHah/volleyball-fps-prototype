import { CircleGeometry, Mesh, MeshBasicMaterial } from 'three';
import { describe, expect, test } from 'vitest';

import { passingTrainingConfig } from '../game/passingTrainingConfig';
import { TargetZone } from './TargetZone';

describe('TargetZone', () => {
  test('creates noncollidable named passing score bands', () => {
    const targetZone = new TargetZone(passingTrainingConfig);

    expect(targetZone.group.name).toBe('PassingTargetZone');
    expect(targetZone.group.userData.collidable).toBe(false);

    const center = targetZone.group.getObjectByName('TargetCenter');
    const fullScoreBand = targetZone.group.getObjectByName('TargetFullScoreBand');
    const goodScoreBand = targetZone.group.getObjectByName('TargetGoodScoreBand');
    const zeroScoreBand = targetZone.group.getObjectByName('TargetZeroScoreBand');

    for (const mesh of [center, fullScoreBand, goodScoreBand, zeroScoreBand]) {
      expect(mesh).toBeInstanceOf(Mesh);
      expect((mesh as Mesh).geometry).toBeInstanceOf(CircleGeometry);
      expect((mesh as Mesh).material).toBeInstanceOf(MeshBasicMaterial);
      expect(mesh?.rotation.x).toBe(-Math.PI / 2);
    }

    expect((fullScoreBand as Mesh<CircleGeometry>).geometry.parameters.radius)
      .toBe(passingTrainingConfig.landing.fullScoreDistance);
    expect((goodScoreBand as Mesh<CircleGeometry>).geometry.parameters.radius)
      .toBe(passingTrainingConfig.landing.goodScoreDistance);
    expect((zeroScoreBand as Mesh<CircleGeometry>).geometry.parameters.radius)
      .toBe(passingTrainingConfig.landing.zeroScoreDistance);
    expect(center?.position.y).toBe(0.025);
    expect(fullScoreBand?.position.y).toBe(0.021);
    expect(goodScoreBand?.position.y).toBe(0.019);
    expect(zeroScoreBand?.position.y).toBe(0.017);
  });

  test('moves only on the ground plane when its target changes', () => {
    const targetZone = new TargetZone(passingTrainingConfig);
    targetZone.group.position.y = 1.5;

    targetZone.setTarget({ x: -2.25, z: 3.5 });

    expect(targetZone.group.position).toMatchObject({ x: -2.25, y: 1.5, z: 3.5 });
  });
});
