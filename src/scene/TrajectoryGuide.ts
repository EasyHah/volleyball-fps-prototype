import {
  BufferGeometry,
  Group,
  Line,
  LineBasicMaterial,
  Mesh,
  MeshBasicMaterial,
  RingGeometry,
  Vector3
} from 'three';

import type { GroundLanding, TrajectorySample } from '../game/TrajectoryPredictor';

const createTrajectoryLine = (): Line<BufferGeometry, LineBasicMaterial> => {
  const line = new Line(
    new BufferGeometry(),
    new LineBasicMaterial({ color: 0x79d7ff, transparent: true, opacity: 0.9 })
  );
  line.name = 'PredictedTrajectoryLine';
  return line;
};

const createLandingMarker = (): Mesh<RingGeometry, MeshBasicMaterial> => {
  const marker = new Mesh(
    new RingGeometry(0.16, 0.24, 32),
    new MeshBasicMaterial({ color: 0xffea6a, transparent: true, opacity: 0.8, depthWrite: false })
  );
  marker.name = 'PredictedLandingMarker';
  marker.rotation.x = -Math.PI / 2;
  marker.position.y = 0;
  marker.visible = false;
  return marker;
};

export class TrajectoryGuide {
  readonly group: Group;

  private readonly line: Line<BufferGeometry, LineBasicMaterial>;
  private readonly landingMarker: Mesh<RingGeometry, MeshBasicMaterial>;

  constructor() {
    this.group = new Group();
    this.group.name = 'TrajectoryGuide';
    this.group.userData.collidable = false;
    this.group.visible = false;

    this.line = createTrajectoryLine();
    this.landingMarker = createLandingMarker();
    this.group.add(this.line, this.landingMarker);
  }

  show(samples: readonly TrajectorySample[], landing?: GroundLanding): void {
    const previousGeometry = this.line.geometry;
    this.line.geometry = new BufferGeometry().setFromPoints(
      samples.map((sample) => new Vector3(sample.position.x, sample.position.y, sample.position.z))
    );
    previousGeometry.dispose();

    this.landingMarker.visible = landing !== undefined;
    if (landing) {
      this.landingMarker.position.x = landing.position.x;
      this.landingMarker.position.y = 0;
      this.landingMarker.position.z = landing.position.z;
    }

    this.group.visible = true;
  }

  hide(): void {
    this.group.visible = false;
  }
}
