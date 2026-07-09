import {
  AmbientLight,
  Clock,
  Color,
  DirectionalLight,
  GridHelper,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  SphereGeometry,
  Vector3,
  WebGLRenderer
} from 'three';

import { DebugPanel } from '../debug/DebugPanel';
import { InputController } from '../input/InputController';
import { createPlayerForward, safeNormalize } from '../math/vector';
import { BallPhysics } from '../physics/BallPhysics';
import { resolveBallSurfaceCollision } from '../physics/CollisionResolver';
import { ArmContactSurface } from '../player/ArmContactSurface';
import type { DebugState } from '../types/contact';

const CAMERA_HEIGHT = 1.55;
const MOVE_SPEED = 3.2;
const MAX_DELTA_SECONDS = 1 / 30;
const FALL_RESET_Y = -1.5;
const FAR_RESET_DISTANCE = 13;

export class SceneApp {
  private readonly shell: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly reticle: HTMLElement;
  private readonly pointerHint: HTMLElement;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(72, 1, 0.01, 100);
  private readonly renderer: WebGLRenderer;
  private readonly clock = new Clock();
  private readonly input: InputController;
  private readonly arms = new ArmContactSurface();
  private readonly ball = new BallPhysics();
  private readonly ballMesh: Mesh<SphereGeometry, MeshStandardMaterial>;
  private readonly ballRingMesh: Mesh<SphereGeometry, MeshBasicMaterial>;
  private readonly debugPanel: DebugPanel;
  private animationFrameId = 0;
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
    this.pointerHint.textContent = 'Click to lock pointer. WASD move, mouse look, F platform, Space serve.';

    this.shell.append(this.canvas, this.reticle, this.pointerHint);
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
    this.input.dispose();
    this.debugPanel.dispose();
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

    const floor = new Mesh(
      new PlaneGeometry(12, 18),
      new MeshStandardMaterial({
        color: 0x2d8f50,
        roughness: 0.85
      })
    );
    floor.name = 'CourtFloor';
    floor.rotation.x = -Math.PI / 2;
    floor.position.z = -4;

    const grid = new GridHelper(12, 12, 0xf3f7fb, 0x85b88b);
    grid.name = 'CourtGrid';
    grid.position.set(0, 0.012, -4);

    this.camera.add(this.arms.group);
    this.scene.add(this.camera, ambientLight, sunLight, floor, grid, this.ballMesh, this.ballRingMesh);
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

    this.input.applyLook(this.camera, input.lookDelta);
    this.moveCamera(input.movement, deltaSeconds);

    if (
      input.servePressed
      || this.ball.position.y < FALL_RESET_Y
      || this.ball.position.distanceTo(this.camera.position) > FAR_RESET_DISTANCE
    ) {
      this.ball.serve(this.debugPanel.params.serveSpeed);
      this.lastHitState = {
        lastHit: false,
        incidenceAngleDeg: null,
        outgoingSpeed: 0,
        contactPoint: null
      };
    }

    this.arms.update(input.platformReady, this.debugPanel.params, this.camera, deltaSeconds);
    this.ball.integrate(deltaSeconds, this.debugPanel.params);
    this.resolveCollision();
    this.ballMesh.position.copy(this.ball.position);
    this.ballRingMesh.position.copy(this.ball.position);
    this.ballRingMesh.rotation.x += deltaSeconds * 3.1;
    this.ballRingMesh.rotation.y += deltaSeconds * 4.2;
    this.pointerHint.hidden = input.pointerLocked;
    this.debugPanel.update({
      isPlatformReady: input.platformReady,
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

  private resolveCollision(): void {
    if (this.ball.isCoolingDown) {
      return;
    }

    const assistedTargetVelocity = this.createAssistedTargetVelocity();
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

  private readonly handleResize = (): void => {
    const width = this.shell.clientWidth;
    const height = this.shell.clientHeight;

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  };
}
