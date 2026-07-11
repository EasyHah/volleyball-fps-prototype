import {
  AmbientLight,
  Clock,
  Color,
  DirectionalLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera,
  Scene,
  SphereGeometry,
  Vector3,
  WebGLRenderer
} from 'three';

import { DebugPanel } from '../debug/DebugPanel';
import { applyLateralReceiveAssist } from '../game/lateralReceiveAssist';
import { isReceiveAssistActive } from '../game/receiveAssistGate';
import { shouldResetPlatformOnRelease } from '../game/platformReleaseReset';
import { ReceiveModeController } from '../game/ReceiveModeController';
import { createReceiveTargetVelocity } from '../game/returnVelocity';
import { InputController } from '../input/InputController';
import { createPlayerForward, safeNormalize } from '../math/vector';
import { BallPhysics } from '../physics/BallPhysics';
import { resolveBallSurfaceCollision } from '../physics/CollisionResolver';
import {
  ArmContactSurface,
  DEFAULT_PLATFORM_CONTROL,
  type PlatformControl
} from '../player/ArmContactSurface';
import { createCourtEnvironment } from '../scene/CourtEnvironment';
import { disposeObjectTree } from '../scene/disposeObjectTree';
import type { DebugState } from '../types/contact';

const CAMERA_HEIGHT = 1.55;
const MOVE_SPEED = 3.2;
const MAX_DELTA_SECONDS = 1 / 30;
const FALL_RESET_Y = -1.5;
const FAR_RESET_DISTANCE = 13;
const PLATFORM_LOOK_SENSITIVITY = 0.0022;
const PLATFORM_WHEEL_SENSITIVITY = 0.002;
const PLATFORM_MAX_LATERAL_OFFSET = 0.42;
const PLATFORM_MAX_VERTICAL_OFFSET = 0.34;
const PLATFORM_MAX_ANGLE = 0.42;
const CAMERA_TRACK_SPEED = 0.45;

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

export class SceneApp {
  private readonly shell: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly reticle: HTMLElement;
  private readonly pointerHint: HTMLElement;
  private readonly stopServeButton: HTMLButtonElement;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(72, 1, 0.01, 100);
  private readonly renderer: WebGLRenderer;
  private readonly clock = new Clock();
  private readonly input: InputController;
  private readonly arms = new ArmContactSurface();
  private readonly receiveMode = new ReceiveModeController();
  private readonly receiveLookTarget = new Object3D();
  private readonly platformControl: PlatformControl = { ...DEFAULT_PLATFORM_CONTROL };
  private readonly environment = createCourtEnvironment();
  private readonly ball = new BallPhysics();
  private readonly ballMesh: Mesh<SphereGeometry, MeshStandardMaterial>;
  private readonly ballRingMesh: Mesh<SphereGeometry, MeshBasicMaterial>;
  private readonly debugPanel: DebugPanel;
  private animationFrameId = 0;
  private wasPlatformReady = false;
  private lastHitState: Pick<DebugState, 'lastHit' | 'incidenceAngleDeg' | 'outgoingSpeed' | 'contactPoint'> = {
    lastHit: false,
    incidenceAngleDeg: null,
    outgoingSpeed: 0,
    contactPoint: null
  };

  constructor(private readonly parent: HTMLElement) {
    this.shell = document.createElement('main');
    this.shell.className = 'game-shell';

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'game-canvas';
    this.canvas.tabIndex = 0;

    this.reticle = document.createElement('div');
    this.reticle.className = 'reticle';

    this.pointerHint = document.createElement('div');
    this.pointerHint.className = 'pointer-hint';
    this.pointerHint.textContent = 'Click to lock pointer. WASD move, mouse look, hold LMB to bring arms together, Space serve.';

    this.stopServeButton = document.createElement('button');
    this.stopServeButton.className = 'stop-serve-button';
    this.stopServeButton.type = 'button';
    this.stopServeButton.textContent = 'Stop serve';
    this.stopServeButton.addEventListener('click', this.stopServe);

    this.shell.append(this.canvas, this.reticle, this.stopServeButton, this.pointerHint);
    this.parent.replaceChildren(this.shell);

    this.renderer = new WebGLRenderer({
      antialias: true,
      canvas: this.canvas
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    this.input = new InputController(this.canvas);
    this.debugPanel = new DebugPanel(this.shell);
    this.ballMesh = this.createBallMesh();
    this.ballRingMesh = this.createBallRingMesh();

    this.setupScene();
    this.handleResize();
    window.addEventListener('resize', this.handleResize);
  }

  start(): void {
    this.clock.start();
    this.ball.serve(this.debugPanel.params.serveSpeed);
    this.animationFrameId = window.requestAnimationFrame(this.tick);
  }

  dispose(): void {
    window.cancelAnimationFrame(this.animationFrameId);
    window.removeEventListener('resize', this.handleResize);
    this.stopServeButton.removeEventListener('click', this.stopServe);
    this.input.dispose();
    this.debugPanel.dispose();
    disposeObjectTree(this.environment);
    disposeObjectTree(this.arms.group);
    this.renderer.dispose();
    this.ballMesh.geometry.dispose();
    this.ballMesh.material.dispose();
    this.ballRingMesh.geometry.dispose();
    this.ballRingMesh.material.dispose();
    this.parent.replaceChildren();
  }

  private setupScene(): void {
    this.scene.background = new Color(0x7ec8ff);
    this.camera.position.set(0, CAMERA_HEIGHT, 0.25);
    this.camera.rotation.order = 'YXZ';

    const ambientLight = new AmbientLight(0xffffff, 0.58);
    const sunLight = new DirectionalLight(0xffffff, 1.8);
    sunLight.position.set(4, 7, 3);

    this.camera.add(this.arms.group);
    this.scene.add(
      this.camera,
      ambientLight,
      sunLight,
      this.environment,
      this.ballMesh,
      this.ballRingMesh
    );
  }

  private createBallMesh(): Mesh<SphereGeometry, MeshStandardMaterial> {
    const mesh = new Mesh(
      new SphereGeometry(this.ball.radius, 32, 20),
      new MeshStandardMaterial({
        color: 0xf7f4e8,
        roughness: 0.48,
        metalness: 0.02
      })
    );

    mesh.name = 'Volleyball';

    return mesh;
  }

  private createBallRingMesh(): Mesh<SphereGeometry, MeshBasicMaterial> {
    const mesh = new Mesh(
      new SphereGeometry(this.ball.radius * 1.08, 12, 8),
      new MeshBasicMaterial({
        color: 0x1b4d8f,
        wireframe: true,
        transparent: true,
        opacity: 0.72
      })
    );

    mesh.name = 'VolleyballFeedbackRing';

    return mesh;
  }

  private readonly tick = (): void => {
    const deltaSeconds = Math.min(this.clock.getDelta(), MAX_DELTA_SECONDS);

    this.update(deltaSeconds);
    this.renderer.render(this.scene, this.camera);
    this.animationFrameId = window.requestAnimationFrame(this.tick);
  };

  private update(deltaSeconds: number): void {
    const input = this.input.consumeSnapshot();
    if (shouldResetPlatformOnRelease(this.wasPlatformReady, input.platformReady)) {
      Object.assign(this.platformControl, DEFAULT_PLATFORM_CONTROL);
    }
    this.wasPlatformReady = input.platformReady;
    const receiveMode = this.receiveMode.update(
      this.ball.position,
      this.camera.position,
      this.camera.quaternion
    );

    this.arms.update(
      input.platformReady,
      this.debugPanel.params,
      this.camera,
      deltaSeconds,
      this.platformControl
    );
    const receiveAssistActive = isReceiveAssistActive(
      receiveMode,
      input.platformReady,
      this.arms.isReady
    );

    if (receiveAssistActive) {
      this.updatePlatformControl(input.lookDelta.x, input.lookDelta.y, input.wheelDelta);
      this.trackBall(deltaSeconds);
    } else {
      this.input.applyLook(
        this.camera,
        input.lookDelta,
        this.debugPanel.params.lookSensitivity
      );
    }
    this.moveCamera(input.movement, deltaSeconds);
    if (receiveAssistActive) {
      this.camera.position.x = applyLateralReceiveAssist(
        this.camera.position.x,
        this.ball.position.x,
        deltaSeconds
      );
    }

    if (input.stopServePressed) {
      this.stopServe();
    } else if (input.servePressed || (this.ball.isActive && (
      this.ball.position.y < FALL_RESET_Y
      || this.ball.position.distanceTo(this.camera.position) > FAR_RESET_DISTANCE
    ))) {
      if (this.ball.isActive && !input.servePressed) {
        this.ball.markDead();
      }

      const trayOrigin = this.arms.getSurface().origin;
      if (this.ball.serve(this.debugPanel.params.serveSpeed, trayOrigin)) {
        this.lastHitState = {
          lastHit: false,
          incidenceAngleDeg: null,
          outgoingSpeed: 0,
          contactPoint: null
        };
      }
    }

    if (this.ball.isActive) {
      this.ball.integrate(deltaSeconds, this.debugPanel.params);
      this.resolveCollision(receiveAssistActive);
      this.ballMesh.position.copy(this.ball.position);
      this.ballRingMesh.position.copy(this.ball.position);
      this.ballRingMesh.rotation.x += deltaSeconds * 3.1;
      this.ballRingMesh.rotation.y += deltaSeconds * 4.2;
    }
    this.ballMesh.visible = this.ball.isActive;
    this.ballRingMesh.visible = this.ball.isActive;
    this.pointerHint.hidden = input.pointerLocked;
    this.debugPanel.update({
      isPlatformReady: this.arms.isReady,
      lastHit: this.lastHitState.lastHit,
      ballSpeed: this.ball.speed,
      incidenceAngleDeg: this.lastHitState.incidenceAngleDeg,
      outgoingSpeed: this.lastHitState.outgoingSpeed,
      contactPoint: this.lastHitState.contactPoint
    });
  }

  private moveCamera(movement: Vector3, deltaSeconds: number): void {
    if (movement.lengthSq() === 0) {
      return;
    }

    const forward = new Vector3();
    this.camera.getWorldDirection(forward);
    forward.y = 0;
    safeNormalize(forward, createPlayerForward());

    const right = new Vector3().crossVectors(forward, new Vector3(0, 1, 0)).normalize();
    const offset = new Vector3()
      .addScaledVector(right, movement.x)
      .addScaledVector(forward, -movement.z);

    if (offset.lengthSq() > 0) {
      offset.normalize().multiplyScalar(MOVE_SPEED * deltaSeconds);
      this.camera.position.add(offset);
      this.camera.position.x = Math.min(4.6, Math.max(-4.6, this.camera.position.x));
      this.camera.position.z = Math.min(1.2, Math.max(-2.4, this.camera.position.z));
      this.camera.position.y = CAMERA_HEIGHT;
    }
  }

  private resolveCollision(receiveAssistActive: boolean): void {
    if (this.ball.isCoolingDown) {
      return;
    }

    const assistedTargetVelocity = receiveAssistActive
      ? createReceiveTargetVelocity(
        this.platformControl,
        Math.max(1, this.ball.speed) * this.debugPanel.params.bounceStrength
      )
      : this.createAssistedTargetVelocity();
    const result = resolveBallSurfaceCollision({
      previousPosition: this.ball.previousPosition,
      nextPosition: this.ball.position,
      velocity: this.ball.velocity,
      radius: this.ball.radius,
      surface: this.arms.getSurface(),
      params: this.debugPanel.params,
      assistedTargetVelocity
    });

    if (!result.hit) {
      return;
    }

    this.ball.applyCollision(result.outgoingVelocity, result.penetrationCorrection);
    this.arms.flashHit();
    this.lastHitState = {
      lastHit: true,
      incidenceAngleDeg: result.incidenceAngleDeg,
      outgoingSpeed: result.outgoingVelocity.length(),
      contactPoint: result.contactPoint
    };
  }

  private createAssistedTargetVelocity(): Vector3 {
    const forward = new Vector3();
    this.camera.getWorldDirection(forward);

    forward.y = Math.max(0.24, forward.y + 0.32);

    return safeNormalize(forward, createPlayerForward())
      .multiplyScalar(Math.max(1, this.ball.speed) * this.debugPanel.params.bounceStrength);
  }

  private readonly stopServe = (): void => {
    if (!this.ball.isActive) {
      return;
    }

    this.ball.markDead();
    this.lastHitState = {
      lastHit: false,
      incidenceAngleDeg: null,
      outgoingSpeed: 0,
      contactPoint: null
    };
  };

  private updatePlatformControl(mouseX: number, mouseY: number, wheelDelta: number): void {
    this.platformControl.lateralOffset = clamp(
      this.platformControl.lateralOffset + mouseX * PLATFORM_LOOK_SENSITIVITY,
      -PLATFORM_MAX_LATERAL_OFFSET,
      PLATFORM_MAX_LATERAL_OFFSET
    );
    this.platformControl.inwardRoll = clamp(
      -this.platformControl.lateralOffset * 0.72,
      -PLATFORM_MAX_ANGLE,
      PLATFORM_MAX_ANGLE
    );
    this.platformControl.remotePitch = clamp(
      this.platformControl.remotePitch - mouseY * PLATFORM_LOOK_SENSITIVITY,
      -PLATFORM_MAX_ANGLE,
      PLATFORM_MAX_ANGLE
    );
    this.platformControl.verticalOffset = clamp(
      this.platformControl.verticalOffset - wheelDelta * PLATFORM_WHEEL_SENSITIVITY,
      -PLATFORM_MAX_VERTICAL_OFFSET,
      PLATFORM_MAX_VERTICAL_OFFSET
    );
  }

  private trackBall(deltaSeconds: number): void {
    this.receiveLookTarget.position.copy(this.camera.position);
    this.receiveLookTarget.lookAt(this.ball.position);
    this.camera.quaternion.slerp(
      this.receiveLookTarget.quaternion,
      1 - Math.exp(-CAMERA_TRACK_SPEED * deltaSeconds)
    );
  }

  private readonly handleResize = (): void => {
    const width = this.shell.clientWidth;
    const height = this.shell.clientHeight;

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  };
}
