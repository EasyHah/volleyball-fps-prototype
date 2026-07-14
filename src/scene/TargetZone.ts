import { CircleGeometry, Group, Mesh, MeshBasicMaterial } from 'three';

import type { GroundPoint, TrainingConfig } from '../game/TrainingAssessment';

const createBand = (name: string, radius: number, y: number, color: number, opacity: number): Mesh<CircleGeometry, MeshBasicMaterial> => {
  const mesh = new Mesh(
    new CircleGeometry(radius, 48),
    new MeshBasicMaterial({ color, opacity, transparent: true, depthWrite: false })
  );
  mesh.name = name;
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y;
  return mesh;
};

export class TargetZone {
  readonly group: Group;

  constructor(config: TrainingConfig) {
    this.group = new Group();
    this.group.name = config.id === 'passing' ? 'PassingTargetZone' : 'TrainingTargetZone';
    this.group.userData.collidable = false;
    this.group.add(
      createBand('TargetCenter', 0.08, 0.025, 0xffffff, 0.88),
      createBand('TargetFullScoreBand', config.landing.fullScoreDistance, 0.021, 0x4dff88, 0.46),
      createBand('TargetGoodScoreBand', config.landing.goodScoreDistance, 0.019, 0xffd95a, 0.28),
      createBand('TargetZeroScoreBand', config.landing.zeroScoreDistance, 0.017, 0x59b8ff, 0.2)
    );
    this.setTarget(config.defaultTarget);
  }

  setTarget(target: GroundPoint): void {
    this.group.position.x = target.x;
    this.group.position.z = target.z;
  }
}
