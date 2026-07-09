import {
  ArrowHelper,
  BoxGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  Vector3
} from 'three';

import { createPlayerForward, createWorldUp, safeNormalize } from '../math/vector';
import type { ContactSurface, ContactSurfaceProvider, TunableParams } from '../types/contact';

const DEG_TO_RAD = Math.PI / 180;
const LOCAL_ORIGIN = new Vector3(0, -0.22, -0.42);
const LOCAL_RIGHT = new Vector3(1, 0, 0);
const LOCAL_UP = new Vector3(0, 1, 0);
const LOCAL_NORMAL = new Vector3(0, 0, -1);
const INACTIVE_OPACITY = 0.18;
const ACTIVE_OPACITY = 0.34;
const HIT_OPACITY = 0.68;

const cloneSurface = (surface: ContactSurface): ContactSurface => ({
  active: surface.active,
  origin: surface.origin.clone(),
  normal: surface.normal.clone(),
  right: surface.right.clone(),
  up: surface.up.clone(),
  width: surface.width,
  height: surface.height
});

const createSurface = (): ContactSurface => ({
  active: false,
  origin: new Vector3(),
  normal: LOCAL_NORMAL.clone(),
  right: LOCAL_RIGHT.clone(),
  up: LOCAL_UP.clone(),
  width: 1,
  height: 0.5
});

export class ArmContactSurface implements ContactSurfaceProvider {
  readonly group = new Group();
  readonly surfaceMesh: Mesh<BoxGeometry, MeshBasicMaterial>;
  readonly localSurface = createSurface();
  readonly worldSurface = createSurface();

  private readonly normalHelper: ArrowHelper;
  private flashSeconds = 0;

  constructor() {
    this.group.name = 'ArmContactSurface';

    const armMaterial = new MeshStandardMaterial({
      color: 0xd7b18a,
      roughness: 0.72,
      metalness: 0.02
    });
    const armGeometry = new CylinderGeometry(0.045, 0.065, 0.72, 16);

    const leftArm = new Mesh(armGeometry, armMaterial);
    leftArm.name = 'LeftForearm';
    leftArm.position.set(-0.2, -0.37, -0.45);
    leftArm.rotation.set(1.28, 0.12, -0.24);

    const rightArm = new Mesh(armGeometry, armMaterial);
    rightArm.name = 'RightForearm';
    rightArm.position.set(0.2, -0.37, -0.45);
    rightArm.rotation.set(1.28, -0.12, 0.24);

    this.surfaceMesh = new Mesh(
      new BoxGeometry(1, 1, 0.01),
      new MeshBasicMaterial({
        color: 0x58d9ff,
        opacity: INACTIVE_OPACITY,
        transparent: true,
        depthWrite: false
      })
    );
    this.surfaceMesh.name = 'ArmContactPlane';

    this.normalHelper = new ArrowHelper(LOCAL_NORMAL, LOCAL_ORIGIN, 0.32, 0xfff176);
    this.normalHelper.name = 'ArmContactNormal';

    this.group.add(leftArm, rightArm, this.surfaceMesh, this.normalHelper);
  }

  update(platformReady: boolean, params: TunableParams, anchor: Object3D, deltaSeconds = 0): void {
    anchor.updateMatrixWorld(true);
    this.flashSeconds = Math.max(0, this.flashSeconds - deltaSeconds);

    const pitchRadians = params.surfacePitch * DEG_TO_RAD;
    const localNormal = LOCAL_NORMAL.clone().applyAxisAngle(LOCAL_RIGHT, pitchRadians);

    this.localSurface.active = platformReady;
    this.localSurface.origin.copy(LOCAL_ORIGIN);
    this.localSurface.normal.copy(safeNormalize(localNormal, createPlayerForward()));
    this.localSurface.right.copy(LOCAL_RIGHT);
    this.localSurface.up.copy(safeNormalize(
      this.localSurface.normal.clone().cross(this.localSurface.right),
      createWorldUp()
    ));
    this.localSurface.width = params.surfaceWidth;
    this.localSurface.height = params.surfaceHeight;

    this.worldSurface.active = platformReady;
    this.worldSurface.origin.copy(this.localSurface.origin).applyMatrix4(anchor.matrixWorld);
    this.worldSurface.normal.copy(this.localSurface.normal).transformDirection(anchor.matrixWorld);
    this.worldSurface.right.copy(this.localSurface.right).transformDirection(anchor.matrixWorld);
    this.worldSurface.up.copy(this.localSurface.up).transformDirection(anchor.matrixWorld);
    this.worldSurface.width = params.surfaceWidth;
    this.worldSurface.height = params.surfaceHeight;

    this.updateVisuals();
  }

  getSurface(): ContactSurface {
    return cloneSurface(this.worldSurface);
  }

  flashHit(): void {
    this.flashSeconds = 0.12;
    this.updateVisuals();
  }

  private updateVisuals(): void {
    const opacity = this.flashSeconds > 0
      ? HIT_OPACITY
      : this.localSurface.active ? ACTIVE_OPACITY : INACTIVE_OPACITY;

    this.surfaceMesh.visible = this.localSurface.active || this.flashSeconds > 0;
    this.surfaceMesh.material.opacity = opacity;
    this.surfaceMesh.scale.set(this.localSurface.width, this.localSurface.height, 1);
    this.surfaceMesh.position.copy(this.localSurface.origin);
    this.surfaceMesh.quaternion.copy(this.quaternionFromSurface());

    this.normalHelper.visible = this.surfaceMesh.visible;
    this.normalHelper.position.copy(this.localSurface.origin);
    this.normalHelper.setDirection(this.localSurface.normal);
  }

  private quaternionFromSurface(): Quaternion {
    const basis = new Object3D();

    basis.matrix.makeBasis(
      this.localSurface.right,
      this.localSurface.up,
      this.localSurface.normal
    );
    basis.matrix.decompose(basis.position, basis.quaternion, basis.scale);

    return basis.quaternion;
  }
}
