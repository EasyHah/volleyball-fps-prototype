import {
  Group,
  InterleavedBufferAttribute,
  Mesh,
  MeshBasicMaterial,
  RingGeometry,
  SphereGeometry
} from 'three';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';

import type { GroundLanding, TrajectorySample } from '../game/TrajectoryPredictor';

const SAMPLE_MARKER_COUNT = 3;
const MAX_TRAJECTORY_SAMPLES = 90;
const GUIDE_COLOR = 0xffa31a;
const LANDING_BASE_OPACITY = 0.96;

const createTrajectoryLine = (name: string, opacity: number, linewidth: number): Line2 => {
  const geometry = new LineGeometry();
  // Line2 stores each segment as start/end pairs. Preallocate the maximum
  // preview size so frame updates only mutate the existing GPU buffer.
  geometry.setPositions(new Float32Array((MAX_TRAJECTORY_SAMPLES - 1) * 6));
  geometry.instanceCount = 0;
  const material = new LineMaterial({
    color: GUIDE_COLOR,
    transparent: true,
    opacity,
    linewidth,
    depthWrite: false
  });
  material.resolution.set(1, 1);
  const line = new Line2(geometry, material);
  line.name = name;
  return line;
};

const createLandingMarker = (): Mesh<RingGeometry, MeshBasicMaterial> => {
  const marker = new Mesh(
    new RingGeometry(0.26, 0.38, 40),
    new MeshBasicMaterial({
      color: GUIDE_COLOR,
      opacity: LANDING_BASE_OPACITY,
      transparent: true,
      depthWrite: false
    })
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
      new SphereGeometry(0.052, 12, 8),
      new MeshBasicMaterial({ color: GUIDE_COLOR, transparent: true, opacity: 0.9, depthWrite: false })
    );
    marker.name = 'PredictedTrajectorySampleMarker';
    marker.visible = false;
    markers.add(marker);
  }
  return markers;
};

const updateLineGeometry = (line: Line2, samples: readonly TrajectorySample[]): void => {
  const starts = line.geometry.getAttribute('instanceStart') as InterleavedBufferAttribute;
  const positions = starts.data.array as Float32Array;
  const segmentCount = Math.max(0, samples.length - 1);

  for (let index = 0; index < segmentCount; index += 1) {
    const start = samples[index]!.position;
    const end = samples[index + 1]!.position;
    const offset = index * 6;
    positions[offset] = start.x;
    positions[offset + 1] = start.y;
    positions[offset + 2] = start.z;
    positions[offset + 3] = end.x;
    positions[offset + 4] = end.y;
    positions[offset + 5] = end.z;
  }

  starts.data.needsUpdate = true;
  line.geometry.instanceCount = segmentCount;
  line.geometry.computeBoundingSphere();
};

export class TrajectoryGuide {
  readonly group: Group;

  private readonly nearLine: Line2;
  private readonly farLine: Line2;
  private readonly landingMarker: Mesh<RingGeometry, MeshBasicMaterial>;
  private readonly sampleMarkers: Group;
  private pulseSeconds = 0;

  constructor() {
    this.group = new Group();
    this.group.name = 'TrajectoryGuide';
    this.group.userData.collidable = false;
    this.group.visible = false;

    this.nearLine = createTrajectoryLine('PredictedTrajectoryNearLine', 1, 5);
    this.farLine = createTrajectoryLine('PredictedTrajectoryFarLine', 0.42, 2.5);
    this.landingMarker = createLandingMarker();
    this.sampleMarkers = createSampleMarkers();
    this.group.add(this.nearLine, this.farLine, this.sampleMarkers, this.landingMarker);
  }

  setViewportSize(width: number, height: number): void {
    const safeWidth = Math.max(1, Number.isFinite(width) ? width : 1);
    const safeHeight = Math.max(1, Number.isFinite(height) ? height : 1);
    this.nearLine.material.resolution.set(safeWidth, safeHeight);
    this.farLine.material.resolution.set(safeWidth, safeHeight);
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

  update(deltaSeconds: number): void {
    if (!this.group.visible || !this.landingMarker.visible || !Number.isFinite(deltaSeconds)) {
      return;
    }

    this.pulseSeconds += Math.max(0, deltaSeconds);
    const pulse = (Math.sin(this.pulseSeconds * Math.PI * 3) + 1) / 2;
    this.landingMarker.scale.setScalar(1 + pulse * 0.18);
    this.landingMarker.material.opacity = LANDING_BASE_OPACITY - pulse * 0.2;
  }

  hide(): void {
    this.group.visible = false;
    this.landingMarker.visible = false;
    this.pulseSeconds = 0;
    this.landingMarker.scale.setScalar(1);
    this.landingMarker.material.opacity = LANDING_BASE_OPACITY;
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
