import {
  ArrowHelper,
  BoxGeometry,
  CapsuleGeometry,
  Euler,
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
// Horizontal "tray" contact: the platform lies flat (spanning left-right and
// forward-back) and faces up, so a ball dropping from above bounces off it like
// a forearm pass. Origin sits in front of the camera at roughly chest height.
const LOCAL_ORIGIN = new Vector3(0, -0.22, -0.42);
const LOCAL_RIGHT = new Vector3(-1, 0, 0);   // left-right (in-plane)
const LOCAL_UP = new Vector3(0, 0, 1);       // forward/back (in-plane, stored as surface.up)
const LOCAL_NORMAL = new Vector3(0, 1, 0);   // tray faces up
const INACTIVE_OPACITY = 0.18;
const ACTIVE_OPACITY = 0.34;
const HIT_OPACITY = 0.68;

// --- Arm rig geometry (camera-local: +X right, +Y up, -Z forward) ---
const SHOULDER_OFFSET_X = 0.14;
const SHOULDER_Y = -0.20;
const SHOULDER_Z = -0.05;
const UPPER_LENGTH = 0.26;
const UPPER_RADIUS = 0.045;
const FORE_LENGTH = 0.26;
const FORE_RADIUS = 0.04;
const HAND_SIZE = 0.085;

// --- Pose angles (radians). Tuned so the together pose forms a horizontal ---
// forearm platform near the tray origin; adjust to taste.
//
// Rest: arms hang at the lower edge of the view with a small outward splay and
//       relaxed elbow bend.
// Together: upper arms swing inward past centerline to converge, elbows
//           bend fully so forearms lie in the tray plane.
// Shoulder uses 'XZY' Euler order: Rx(raise) then Rz(splay) to sweep the
// arm sideways in the horizontal plane after raising it.
const REST_RAISE_X = 0.08;
const REST_SPLAY_Z = 0.16;
const REST_ELBOW_X = 0.22;
const TOGETHER_RAISE_X = 0.70;       // upper arm raise for tray height
const TOGETHER_INWARD_Z = 0.20;      // slight inward past center for convergence
const TOGETHER_ELBOW_X = 1.15;       // bend so forearm is ~horizontal

// --- Animation / hysteresis ---
const BLEND_SPEED = 8;                // exponential smoothing speed (higher = snappier)
const ARM_READY_ON = 0.6;             // blend must reach this to enable collision
const ARM_READY_OFF = 0.4;            // blend must drop below this to disable (hysteresis)

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

interface ArmRig {
  shoulder: Group;
  elbow: Group;
}

export interface PlatformControl {
  lateralOffset: number;
  verticalOffset: number;
  inwardRoll: number;
  remotePitch: number;
}

export const DEFAULT_PLATFORM_CONTROL: PlatformControl = {
  lateralOffset: 0,
  verticalOffset: 0,
  inwardRoll: 0,
  remotePitch: 0
};

const MAX_LATERAL_OFFSET = 0.42;
const MAX_VERTICAL_OFFSET = 0.34;
const MAX_PLATFORM_ANGLE = 0.42;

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

  private readonly leftRig: ArmRig;
  private readonly rightRig: ArmRig;
  private readonly normalHelper: ArrowHelper;
  private blend = 0;
  private _wasReady = false;
  private flashSeconds = 0;

  constructor() {
    this.group.name = 'ArmContactSurface';

    const sleeveMaterial = new MeshStandardMaterial({
      color: 0x4a6fa5,
      roughness: 0.85,
      metalness: 0.02
    });
    const skinMaterial = new MeshStandardMaterial({
      color: 0xd7b18a,
      roughness: 0.72,
      metalness: 0.02
    });

    this.leftRig = this.buildArm(-1, sleeveMaterial, skinMaterial);
    this.rightRig = this.buildArm(1, sleeveMaterial, skinMaterial);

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

    this.group.add(
      this.leftRig.shoulder,
      this.rightRig.shoulder,
      this.surfaceMesh,
      this.normalHelper
    );
  }

  /** True once the arms have swung together enough for the tray to be collidable. */
  get isReady(): boolean {
    return this.localSurface.active;
  }

  update(
    platformReady: boolean,
    params: TunableParams,
    anchor: Object3D,
    deltaSeconds = 0,
    control: PlatformControl = DEFAULT_PLATFORM_CONTROL
  ): void {
    anchor.updateMatrixWorld(true);
    this.flashSeconds = Math.max(0, this.flashSeconds - deltaSeconds);

    // Ease the arms-together blend toward the requested state, slowing as it
    // approaches the target.
    const target = platformReady ? 1 : 0;
    const alpha = 1 - Math.exp(-BLEND_SPEED * deltaSeconds);
    this.blend = clamp01(this.blend + alpha * (target - this.blend));

    // Hysteresis: once the collision enables, hold it until the blend drops
    // clearly below the threshold, so small jitter near the edge doesn't
    // rapidly toggle the tray active/inactive ("anti-shake").
    if (this._wasReady) {
      this._wasReady = this.blend >= ARM_READY_OFF;
    } else {
      this._wasReady = platformReady && this.blend >= ARM_READY_ON;
    }
    const ready = this._wasReady;

    const lateralOffset = Math.min(MAX_LATERAL_OFFSET, Math.max(-MAX_LATERAL_OFFSET, control.lateralOffset));
    const verticalOffset = Math.min(MAX_VERTICAL_OFFSET, Math.max(-MAX_VERTICAL_OFFSET, control.verticalOffset));
    const remotePitch = Math.min(MAX_PLATFORM_ANGLE, Math.max(-MAX_PLATFORM_ANGLE, control.remotePitch));
    const inwardRoll = Math.min(MAX_PLATFORM_ANGLE, Math.max(-MAX_PLATFORM_ANGLE, control.inwardRoll));
    const pitchRadians = params.surfacePitch * DEG_TO_RAD + remotePitch;
    const localUp = LOCAL_UP.clone().applyAxisAngle(LOCAL_RIGHT, pitchRadians);
    const localRight = LOCAL_RIGHT.clone().applyAxisAngle(localUp, -inwardRoll);
    const localNormal = safeNormalize(
      localRight.clone().cross(localUp),
      createPlayerForward()
    );

    this.localSurface.active = ready;
    this.localSurface.origin.copy(LOCAL_ORIGIN).add(new Vector3(lateralOffset, verticalOffset, 0));
    this.localSurface.right.copy(safeNormalize(localRight, LOCAL_RIGHT));
    this.localSurface.up.copy(safeNormalize(localUp, createWorldUp()));
    this.localSurface.normal.copy(localNormal);
    this.localSurface.width = params.surfaceWidth;
    this.localSurface.height = params.surfaceHeight;

    this.worldSurface.active = ready;
    this.worldSurface.origin.copy(this.localSurface.origin).applyMatrix4(anchor.matrixWorld);
    this.worldSurface.normal.copy(this.localSurface.normal).transformDirection(anchor.matrixWorld);
    this.worldSurface.right.copy(this.localSurface.right).transformDirection(anchor.matrixWorld);
    this.worldSurface.up.copy(this.localSurface.up).transformDirection(anchor.matrixWorld);
    this.worldSurface.width = params.surfaceWidth;
    this.worldSurface.height = params.surfaceHeight;

    this.updateVisuals(pitchRadians, control);
  }

  getSurface(): ContactSurface {
    return cloneSurface(this.worldSurface);
  }

  flashHit(): void {
    this.flashSeconds = 0.12;
    this.updateVisuals(0, DEFAULT_PLATFORM_CONTROL);
  }

  private buildArm(side: number, sleeveMaterial: MeshStandardMaterial, skinMaterial: MeshStandardMaterial): ArmRig {
    const shoulder = new Group();
    shoulder.position.set(side * SHOULDER_OFFSET_X, SHOULDER_Y, SHOULDER_Z);
    shoulder.name = side < 0 ? 'LeftShoulder' : 'RightShoulder';

    const upperArm = new Mesh(new CapsuleGeometry(UPPER_RADIUS, UPPER_LENGTH, 6, 12), sleeveMaterial);
    upperArm.position.y = -(UPPER_LENGTH / 2 + UPPER_RADIUS);
    upperArm.name = side < 0 ? 'LeftUpperArm' : 'RightUpperArm';

    const elbow = new Group();
    elbow.position.y = -(UPPER_LENGTH + 2 * UPPER_RADIUS);

    const forearm = new Mesh(new CapsuleGeometry(FORE_RADIUS, FORE_LENGTH, 6, 12), skinMaterial);
    forearm.position.y = -(FORE_LENGTH / 2 + FORE_RADIUS);
    forearm.name = side < 0 ? 'LeftForearm' : 'RightForearm';

    const hand = new Mesh(
      new BoxGeometry(HAND_SIZE, HAND_SIZE * 0.6, HAND_SIZE * 0.45),
      skinMaterial
    );
    hand.position.y = -(FORE_LENGTH + 2 * FORE_RADIUS);
    hand.name = side < 0 ? 'LeftHand' : 'RightHand';

    elbow.add(forearm, hand);
    shoulder.add(upperArm, elbow);
    return { shoulder, elbow };
  }

  private updateVisuals(pitchRadians: number, control: PlatformControl): void {
    const blendOpacity = lerp(INACTIVE_OPACITY, ACTIVE_OPACITY, this.blend);
    const opacity = this.flashSeconds > 0 ? HIT_OPACITY : blendOpacity;

    this.surfaceMesh.visible = true;
    this.surfaceMesh.material.opacity = opacity;
    this.surfaceMesh.scale.set(this.localSurface.width, this.localSurface.height, 1);
    this.surfaceMesh.position.copy(this.localSurface.origin);
    this.surfaceMesh.quaternion.copy(this.quaternionFromSurface());

    this.normalHelper.visible = this.localSurface.active || this.flashSeconds > 0;
    this.normalHelper.position.copy(this.localSurface.origin);
    this.normalHelper.setDirection(this.localSurface.normal);

    this.applyArmPose(pitchRadians, control);
  }

  /**
   * Drive the arm rig between:
   * - Rest (blend 0): lowered arms with relaxed elbows
   * - Together (blend 1): upper arms swing inward past centerline → forearms
   *   converge at center in the tray plane.
   * Shoulder uses 'XZY' order: Rx(raise) to lift, Rz(splay) to sweep sideways.
   * surfacePitch (Rx) tilts arms together as they converge.
   */
  private applyArmPose(pitchRadians: number, control: PlatformControl): void {
    const raiseX = lerp(REST_RAISE_X, TOGETHER_RAISE_X, this.blend) + pitchRadians * this.blend;
    // Right-arm Z: +REST_SPLAY_Z (out)  →  -TOGETHER_INWARD_Z (in past center)
    const splayZ = lerp(REST_SPLAY_Z, -TOGETHER_INWARD_Z, this.blend);
    const lateralReach = Math.min(MAX_LATERAL_OFFSET, Math.max(-MAX_LATERAL_OFFSET, control.lateralOffset))
      * this.blend;
    const elbowX = lerp(REST_ELBOW_X, TOGETHER_ELBOW_X, this.blend);

    this.leftRig.shoulder.position.set(
      -SHOULDER_OFFSET_X,
      SHOULDER_Y,
      SHOULDER_Z
    );
    this.rightRig.shoulder.position.set(
      SHOULDER_OFFSET_X,
      SHOULDER_Y,
      SHOULDER_Z
    );

    this.rightRig.shoulder.quaternion.setFromEuler(new Euler(raiseX, 0, splayZ + lateralReach, 'XZY'));
    this.leftRig.shoulder.quaternion.setFromEuler(new Euler(raiseX, 0, -splayZ + lateralReach, 'XZY'));
    this.leftRig.elbow.quaternion.setFromEuler(new Euler(elbowX, 0, 0));
    this.rightRig.elbow.quaternion.setFromEuler(new Euler(elbowX, 0, 0));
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
