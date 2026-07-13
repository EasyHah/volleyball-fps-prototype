import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Line,
  LineBasicMaterial,
  Mesh,
  MeshBasicMaterial,
  RingGeometry,
  SphereGeometry,
} from 'three';

import type { GroundLanding, TrajectorySample } from '../game/TrajectoryPredictor';

const SAMPLE_MARKER_COUNT = 3;
// Match SceneApp's predictor limit so per-frame previews never reallocate GPU buffers.
const MAX_TRAJECTORY_SAMPLES = 90;

const createTrajectoryLine = (name: string, opacity: number): Line<BufferGeometry, LineBasicMaterial> => {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(new Float32Array(MAX_TRAJECTORY_SAMPLES * 3), 3));
  geometry.setDrawRange(0, 0);
  const line = new Line(
    geometry,
    new LineBasicMaterial({ color: 0x8de8ff, transparent: true, opacity, depthWrite: false })
  );
  line.name = name;
  return line;
};

const createLandingMarker = (): Mesh<RingGeometry, MeshBasicMaterial> => {
  const marker = new Mesh(
    new RingGeometry(0.26, 0.38, 40),
    new MeshBasicMaterial({ color: 0xfff06a, transparent: true, opacity: 0.96, depthWrite: false })
  );
  marker.name = 'PredictedLandingMarker';
  marker.rotation.x = -Math.PI / 2;
  marker.position.y = 0;
  marker.visible = false;
  return marker;
};

const createSampleMarkers = (): Group => {
  const markers = new Group();
  markers.name = 'PredictedTrajectorySampleMarkers';
  for (let index = 0; index < SAMPLE_MARKER_COUNT; index += 1) {
    const marker = new Mesh(
      new SphereGeometry(0.045, 12, 8),
      new MeshBasicMaterial({ color: 0xc7f6ff, transparent: true, opacity: 0.78, depthWrite: false })
    );
    marker.name = 'PredictedTrajectorySampleMarker';
    marker.visible = false;
    markers.add(marker);
  }
  return markers;
};

const updateLineGeometry = (line: Line<BufferGeometry, LineBasicMaterial>, samples: readonly TrajectorySample[]): void => {
  const geometry = line.geometry;
  const positions = geometry.getAttribute('position');

  samples.forEach((sample, index) => {
    positions.setXYZ(index, sample.position.x, sample.position.y, sample.position.z);
  });
  positions.needsUpdate = true;
  geometry.setDrawRange(0, samples.length);
  geometry.computeBoundingSphere();
};

export class TrajectoryGuide {
  readonly group: Group;

  private readonly nearLine: Line<BufferGeometry, LineBasicMaterial>;
  private readonly farLine: Line<BufferGeometry, LineBasicMaterial>;
  private readonly landingMarker: Mesh<RingGeometry, MeshBasicMaterial>;
  private readonly sampleMarkers: Group;

  constructor() {
    this.group = new Group();
    this.group.name = 'TrajectoryGuide';
    this.group.userData.collidable = false;
    this.group.visible = false;

    this.nearLine = createTrajectoryLine('PredictedTrajectoryNearLine', 0.98);
    this.farLine = createTrajectoryLine('PredictedTrajectoryFarLine', 0.32);
    this.landingMarker = createLandingMarker();
    this.sampleMarkers = createSampleMarkers();
    this.group.add(this.nearLine, this.farLine, this.sampleMarkers, this.landingMarker);
  }

  show(samples: readonly TrajectorySample[], landing?: GroundLanding): void {
    const displayedSamples = samples.slice(0, MAX_TRAJECTORY_SAMPLES);
    const nearSampleCount = Math.max(2, Math.ceil(displayedSamples.length * 0.55));
    const nearSamples = displayedSamples.slice(0, nearSampleCount);
    const farSamples = displayedSamples.slice(Math.max(nearSampleCount - 1, 0));
    updateLineGeometry(this.nearLine, nearSamples);
    updateLineGeometry(this.farLine, farSamples);
    this.updateSampleMarkers(displayedSamples);

    this.landingMarker.visible = landing !== undefined;
    if (landing) {
      this.landingMarker.position.set(landing.position.x, 0, landing.position.z);
    }

    this.group.visible = true;
  }

  hide(): void {
    this.group.visible = false;
  }

  private updateSampleMarkers(samples: readonly TrajectorySample[]): void {
    this.sampleMarkers.children.forEach((child, index) => {
      const sampleIndex = samples.length <= 1
        ? 0
        : Math.round((index + 1) * (samples.length - 1) / (SAMPLE_MARKER_COUNT + 1));
      const sample = samples[sampleIndex];
      child.visible = sample !== undefined;
      if (sample) {
        child.position.set(sample.position.x, sample.position.y, sample.position.z);
      }
    });
  }
}
