import {
  AmbientLight,
  Clock,
  Color,
  DirectionalLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  Plane,
  PerspectiveCamera,
  Raycaster,
  Scene,
  SphereGeometry,
  Vector2,
  Vector3,
  WebGLRenderer
} from 'three';

import { DebugPanel } from '../debug/DebugPanel';
import { findFloorLanding } from '../game/floorLanding';
import { isReceiveAssistActive } from '../game/receiveAssistGate';
import {
  resetManualReceiveControl,
  updateManualReceiveControl,
  type ManualReceiveControl
} from '../game/ManualReceiveControl';
import { clampToNearCourt } from '../game/NearCourtMovement';
import { passingTrainingConfig } from '../game/passingTrainingConfig';
import {
  findPredictedPlatformContact,
  findPredictedSurfacePlaneCrossing,
  type PredictedSurfaceSnapshot,
  type PredictedTrajectorySample
} from '../game/PredictedPlatformContact';
import { predictPureReturn } from '../game/PureReturnPredictor';
import { ReceiveModeController } from '../game/ReceiveModeController';
import { updateSemiAssistedReceive, type ReceiveOffsets } from '../game/SemiAssistedReceiveController';
import { createConfiguredServe } from '../game/ConfiguredServe';
import { ServePresetController } from '../game/ServePresetController';
import { FIXED_SERVE_PRESETS, RANDOM_PRESET, type ServeSelectionId } from '../game/ServePresets';
import {
  TrajectoryAssistController,
  type TrajectoryAssistConfig
} from '../game/TrajectoryAssistController';
import {
  createGravityTrajectoryPredictor,
  type TrajectoryPrediction
} from '../game/TrajectoryPredictor';
import { TargetSelectionController } from '../game/TargetSelectionController';
import { TrainingRound } from '../game/TrainingRound';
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
import { TargetZone } from '../scene/TargetZone';
import { TrajectoryGuide } from '../scene/TrajectoryGuide';
import type { AssessmentResult, NormalizedContact } from '../game/TrainingAssessment';
import type { DebugState } from '../types/contact';

const CAMERA_HEIGHT = 1.55;
const MOVE_SPEED = 4.4;
const MAX_DELTA_SECONDS = 1 / 30;
const PLATFORM_LOOK_SENSITIVITY = 0.0022;
const PLATFORM_MAX_LATERAL_OFFSET = 0.42;
const PLATFORM_MAX_VERTICAL_OFFSET = 0.34;
const PLATFORM_MAX_ANGLE = 0.42;
const PLATFORM_ASSIST_SMOOTHING = 10;
const TOP_DOWN_CAMERA_POSITION = new Vector3(0, 16, -4);
const COURT_CENTER = new Vector3(0, 0, -4);

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

/** Mirrors GravityTrajectoryPredictor's explicit Euler update with velocities for contact prediction. */
const createVelocityBearingSamples = (
  prediction: TrajectoryPrediction,
  initialVelocity: Vector3,
  gravity: number,
  linearDamping: number
): PredictedTrajectorySample[] => {
  if (prediction.samples.length === 0) {
    return [];
  }

  const velocity = initialVelocity.clone();
  let previousTimeSeconds = prediction.samples[0]!.timeSeconds;
  return prediction.samples.map((sample, index) => {
    if (index > 0) {
      const deltaSeconds = sample.timeSeconds - previousTimeSeconds;
      velocity.y += gravity * deltaSeconds;
      velocity.multiplyScalar(linearDamping ** (deltaSeconds * 60));
      previousTimeSeconds = sample.timeSeconds;
    }
    return {
      timeSeconds: sample.timeSeconds,
      position: { ...sample.position },
      velocity: { x: velocity.x, y: velocity.y, z: velocity.z }
    };
  });
};

export class SceneApp {
  private readonly shell: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly reticle: HTMLElement;
  private readonly pointerHint: HTMLElement;
  private readonly adjustTargetButton: HTMLButtonElement;
  private readonly serveSettings: HTMLElement;
  private readonly selectedServeLabel: HTMLElement;
  private readonly activeServeLabel: HTMLElement;
  private readonly servePresetButtons: HTMLButtonElement[] = [];
  private readonly assessmentPanel: HTMLElement;
  private readonly assistControls: HTMLElement;
  private readonly visualLockButton: HTMLButtonElement;
  private readonly slowMotionButton: HTMLButtonElement;
  private readonly landingGuideButton: HTMLButtonElement;
  private readonly targetConfirmBackdrop: HTMLElement;
  private readonly targetConfirmButton: HTMLButtonElement;
  private readonly targetCancelButton: HTMLButtonElement;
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
  private readonly servePresets = new ServePresetController();
  private readonly trajectoryPredictor = createGravityTrajectoryPredictor();
  private readonly trajectoryAssistConfig: TrajectoryAssistConfig = {
    slowMotionScale: 0.35,
    receivingRadius: 1,
    maxFutureSeconds: 1.5
  };
  private readonly trajectoryAssist = new TrajectoryAssistController(this.trajectoryAssistConfig);
  private readonly trajectoryGuide = new TrajectoryGuide();
  private readonly targetZone = new TargetZone(passingTrainingConfig);
  private readonly targetSelection = new TargetSelectionController(
    passingTrainingConfig,
    passingTrainingConfig.defaultTarget
  );
  private readonly trainingRound = new TrainingRound(
    passingTrainingConfig,
    passingTrainingConfig.defaultTarget
  );
  private readonly raycaster = new Raycaster();
  private readonly pointer = new Vector2();
  private readonly groundPlane = new Plane(new Vector3(0, 1, 0), 0);
  private readonly ballMesh: Mesh<SphereGeometry, MeshStandardMaterial>;
  private readonly ballRingMesh: Mesh<SphereGeometry, MeshBasicMaterial>;
  private readonly debugPanel: DebugPanel;
  private animationFrameId = 0;
  private visualLockEnabled = false;
  private assistedOffsets: ReceiveOffsets = { lateralOffset: 0, verticalOffset: 0 };
  private manualReceiveControl: ManualReceiveControl = resetManualReceiveControl();
  private lastPlatformContact: NormalizedContact | null = null;
  private readonly firstPersonPosition = new Vector3();
  private readonly firstPersonQuaternion = this.camera.quaternion.clone();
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
    this.pointerHint.textContent = 'Click to lock pointer. WASD move, mouse look, hold LMB to bring arms together, Space serve, T adjust target.';

    this.adjustTargetButton = document.createElement('button');
    this.adjustTargetButton.className = 'adjust-target-button';
    this.adjustTargetButton.type = 'button';
    this.adjustTargetButton.textContent = 'Adjust target';
    this.adjustTargetButton.addEventListener('click', this.enterTargetSelection);

    this.serveSettings = document.createElement('section');
    this.serveSettings.className = 'serve-settings';
    this.serveSettings.setAttribute('aria-label', 'Serve settings');
    const serveTitle = document.createElement('h2');
    serveTitle.textContent = 'Serve settings';
    const serveOptions = document.createElement('div');
    serveOptions.className = 'serve-options';
    for (const preset of [...FIXED_SERVE_PRESETS, RANDOM_PRESET]) {
      const button = document.createElement('button');
      button.className = 'serve-preset-button';
      button.type = 'button';
      button.dataset.presetId = preset.id;
      button.textContent = preset.displayName;
      button.addEventListener('click', this.handleServePresetSelection);
      this.servePresetButtons.push(button);
      serveOptions.append(button);
    }
    this.selectedServeLabel = document.createElement('p');
    this.selectedServeLabel.className = 'serve-selection-status';
    this.activeServeLabel = document.createElement('p');
    this.activeServeLabel.className = 'serve-active-status';
    this.serveSettings.append(serveTitle, serveOptions, this.selectedServeLabel, this.activeServeLabel);
    this.updateServeSettings();

    this.assessmentPanel = document.createElement('section');
    this.assessmentPanel.className = 'assessment-panel';
    this.showAssessmentStatus('Press Space to serve');

    this.assistControls = document.createElement('section');
    this.assistControls.className = 'assist-controls';
    this.assistControls.setAttribute('aria-label', 'Training assists');
    this.visualLockButton = this.createAssistButton('Visual lock', this.toggleVisualLock);
    this.slowMotionButton = this.createAssistButton('Slow motion', this.toggleSlowMotion);
    this.landingGuideButton = this.createAssistButton('Landing guide', this.toggleLandingGuide);
    this.assistControls.append(this.visualLockButton, this.slowMotionButton, this.landingGuideButton);
    this.updateAssistControls();

    this.targetConfirmBackdrop = document.createElement('div');
    this.targetConfirmBackdrop.className = 'target-confirm-backdrop';
    this.targetConfirmBackdrop.hidden = true;
    this.targetConfirmBackdrop.setAttribute('role', 'presentation');
    const targetConfirmDialog = document.createElement('section');
    targetConfirmDialog.className = 'target-confirm-dialog';
    targetConfirmDialog.setAttribute('role', 'dialog');
    targetConfirmDialog.setAttribute('aria-modal', 'true');
    targetConfirmDialog.setAttribute('aria-labelledby', 'target-confirm-title');
    const title = document.createElement('h2');
    title.id = 'target-confirm-title';
    title.textContent = 'Use this target?';
    const description = document.createElement('p');
    description.textContent = 'Confirm to save the highlighted landing target.';
    this.targetConfirmButton = document.createElement('button');
    this.targetConfirmButton.type = 'button';
    this.targetConfirmButton.textContent = 'Confirm';
    this.targetCancelButton = document.createElement('button');
    this.targetCancelButton.type = 'button';
    this.targetCancelButton.textContent = 'Cancel';
    this.targetConfirmButton.addEventListener('click', this.confirmTargetSelection);
    this.targetCancelButton.addEventListener('click', this.cancelTargetSelection);
    targetConfirmDialog.append(title, description, this.targetConfirmButton, this.targetCancelButton);
    this.targetConfirmBackdrop.append(targetConfirmDialog);

    this.shell.append(
      this.canvas,
      this.reticle,
      this.adjustTargetButton,
      this.serveSettings,
      this.pointerHint,
      this.assessmentPanel,
      this.assistControls,
      this.targetConfirmBackdrop
    );
    this.parent.replaceChildren(this.shell);

    this.renderer = new WebGLRenderer({
      antialias: true,
      canvas: this.canvas
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    this.input = new InputController(this.canvas);
    this.canvas.addEventListener('click', this.handleTargetCanvasClick);
    this.debugPanel = new DebugPanel(this.shell);
    this.ballMesh = this.createBallMesh();
    this.ballRingMesh = this.createBallRingMesh();

    this.setupScene();
    this.handleResize();
    window.addEventListener('resize', this.handleResize);
  }

  start(): void {
    this.clock.start();
    this.animationFrameId = window.requestAnimationFrame(this.tick);
  }

  dispose(): void {
    window.cancelAnimationFrame(this.animationFrameId);
    window.removeEventListener('resize', this.handleResize);
    this.adjustTargetButton.removeEventListener('click', this.enterTargetSelection);
    this.servePresetButtons.forEach((button) => {
      button.removeEventListener('click', this.handleServePresetSelection);
    });
    this.canvas.removeEventListener('click', this.handleTargetCanvasClick);
    this.targetConfirmButton.removeEventListener('click', this.confirmTargetSelection);
    this.targetCancelButton.removeEventListener('click', this.cancelTargetSelection);
    this.input.dispose();
    this.debugPanel.dispose();
    disposeObjectTree(this.environment);
    disposeObjectTree(this.arms.group);
    disposeObjectTree(this.targetZone.group);
    disposeObjectTree(this.trajectoryGuide.group);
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
      this.ballRingMesh,
      this.targetZone.group,
      this.trajectoryGuide.group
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
    this.trajectoryGuide.update(deltaSeconds);
    this.renderer.render(this.scene, this.camera);
    this.animationFrameId = window.requestAnimationFrame(this.tick);
  };

  private update(wallDeltaSeconds: number): void {
    const input = this.input.consumeSnapshot();
    const selectingTarget = this.targetSelection.state !== 'playing';
    this.input.setPointerLockEnabled(!selectingTarget);
    this.input.setGameplayInputEnabled(!selectingTarget);
    if (input.pointerLockExited) {
      this.resetReceiveControl();
      this.stopActiveBall();
      this.endTrajectoryAssistForBall();
    }

    if (selectingTarget) {
      this.reticle.hidden = true;
      this.pointerHint.hidden = true;
      this.debugPanel.update({
        isPlatformReady: false,
        lastHit: this.lastHitState.lastHit,
        ballSpeed: this.ball.speed,
        incidenceAngleDeg: this.lastHitState.incidenceAngleDeg,
        outgoingSpeed: this.lastHitState.outgoingSpeed,
        contactPoint: this.lastHitState.contactPoint
      });
      return;
    }

    let prediction: TrajectoryPrediction | undefined;
    let simulationDeltaSeconds = wallDeltaSeconds;
    if (this.ball.isActive) {
      this.updateTrajectoryAssistConfig();
      prediction = this.trajectoryPredictor.predict({
        position: this.ball.position,
        velocity: this.ball.velocity,
        radius: this.ball.radius,
        gravity: this.debugPanel.params.gravity,
        linearDamping: this.debugPanel.params.linearDamping,
        sampleIntervalSeconds: this.debugPanel.params.trajectorySampleInterval,
        maxTimeSeconds: this.debugPanel.params.trajectoryAssistTime,
        maxSamples: 90
      });
      this.trajectoryAssist.update(prediction, this.arms.getSurface().origin);
      simulationDeltaSeconds = wallDeltaSeconds * this.trajectoryAssist.effectiveTimeScale;
    }

    const receiveMode = this.receiveMode.update(
      this.ball.position,
      this.camera.position,
      this.camera.quaternion
    );
    const receiveControlActive = receiveMode === 'receive' && input.platformReady;

    if (receiveControlActive) {
      this.manualReceiveControl = updateManualReceiveControl(
        this.manualReceiveControl,
        input.lookDelta,
        { sensitivity: PLATFORM_LOOK_SENSITIVITY, maxAngle: PLATFORM_MAX_ANGLE }
      );
      this.updateAssistedPlatformOffsets(prediction, simulationDeltaSeconds);
      this.applyReceivePlatformControl();
    } else {
      this.resetReceiveControl();
      this.input.applyLook(
        this.camera,
        input.lookDelta,
        this.debugPanel.params.lookSensitivity
      );
    }

    this.arms.update(
      input.platformReady,
      this.debugPanel.params,
      this.camera,
      simulationDeltaSeconds,
      this.platformControl
    );
    const receiveAssistActive = isReceiveAssistActive(
      receiveMode,
      input.platformReady,
      this.arms.isReady
    );

    this.moveCamera(input.movement, wallDeltaSeconds);
    if (this.ball.isActive && this.visualLockEnabled && !receiveControlActive) {
      this.trackBall(simulationDeltaSeconds);
    }

    this.updateReturnPreview(prediction);

    if (input.adjustTargetPressed) {
      this.enterTargetSelection();
    } else if (input.stopServePressed) {
      this.stopActiveBall();
    } else if (input.servePressed) {
      const configuredServe = this.ball.isActive
        ? null
        : createConfiguredServe(this.servePresets.resolveNext(), this.arms.getSurface().origin);
      if (configuredServe && this.ball.serveState(configuredServe.start, configuredServe.velocity)) {
        this.updateServeSettings();
        this.startTrajectoryAssistForBall();
        this.trainingRound.startServe();
        this.showAssessmentStatus('Awaiting landing');
        this.lastPlatformContact = null;
        this.lastHitState = {
          lastHit: false,
          incidenceAngleDeg: null,
          outgoingSpeed: 0,
          contactPoint: null
        };
      }
    }

    if (this.ball.isActive) {
      this.ball.integrate(simulationDeltaSeconds, this.debugPanel.params);
      const landing = findFloorLanding(
        this.ball.previousPosition,
        this.ball.position,
        this.ball.radius
      );
      if (landing !== null) {
        const result = this.trainingRound.settle({
          landing,
          landingVelocity: this.ball.velocity,
          platformContact: this.lastPlatformContact
        });
        if (result !== null) {
          this.showAssessment(result);
        }
        this.ball.markDead();
        this.endTrajectoryAssistForBall();
      } else {
        this.resolveCollision(receiveAssistActive);
      }
      this.ballMesh.position.copy(this.ball.position);
      this.ballRingMesh.position.copy(this.ball.position);
      this.ballRingMesh.rotation.x += simulationDeltaSeconds * 3.1;
      this.ballRingMesh.rotation.y += simulationDeltaSeconds * 4.2;
    }
    this.ballMesh.visible = this.ball.isActive;
    this.ballRingMesh.visible = this.ball.isActive;
    this.pointerHint.hidden = input.pointerLocked;
    this.reticle.hidden = false;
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
      const clamped = clampToNearCourt(this.camera.position);
      this.camera.position.x = clamped.x;
      this.camera.position.z = clamped.z;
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

    this.lastPlatformContact = this.normalizePlatformContact(result.contactPoint, this.arms.getSurface());
    this.ball.applyCollision(result.outgoingVelocity, result.penetrationCorrection);
    this.endTrajectoryAssistForBall();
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

  private readonly stopActiveBall = (): void => {
    if (!this.ball.isActive) {
      return;
    }

    this.ball.markDead();
    this.resetReceiveControl();
    this.endTrajectoryAssistForBall();
    this.showAssessmentStatus('Ball stopped');
    this.lastHitState = {
      lastHit: false,
      incidenceAngleDeg: null,
      outgoingSpeed: 0,
      contactPoint: null
    };
  };

  private readonly enterTargetSelection = (): void => {
    this.resetReceiveControl();
    this.stopActiveBall();
    this.endTrajectoryAssistForBall();
    if (document.pointerLockElement === this.canvas) {
      document.exitPointerLock();
    }
    if (this.targetSelection.state !== 'playing') {
      return;
    }

    this.firstPersonPosition.copy(this.camera.position);
    this.firstPersonQuaternion.copy(this.camera.quaternion);
    this.targetSelection.enter();
    this.targetZone.setTarget(this.targetSelection.target);
    this.targetConfirmBackdrop.hidden = true;
    this.input.setPointerLockEnabled(false);
    this.input.setGameplayInputEnabled(false);
    this.camera.position.copy(TOP_DOWN_CAMERA_POSITION);
    this.camera.lookAt(COURT_CENTER);
  };

  private readonly handleTargetCanvasClick = (event: MouseEvent): void => {
    if (this.targetSelection.state !== 'selecting') {
      return;
    }

    const bounds = this.canvas.getBoundingClientRect();
    this.pointer.set(
      (event.clientX - bounds.left) / bounds.width * 2 - 1,
      -((event.clientY - bounds.top) / bounds.height) * 2 + 1
    );
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hit = this.raycaster.ray.intersectPlane(this.groundPlane, new Vector3());
    if (hit === null) {
      return;
    }

    const candidate = this.targetSelection.select({ x: hit.x, z: hit.z });
    this.targetZone.setTarget(candidate);
    if (this.targetSelection.requestConfirmation()) {
      this.targetConfirmBackdrop.hidden = false;
      this.targetConfirmButton.focus();
    }
  };

  private readonly confirmTargetSelection = (): void => {
    const target = this.targetSelection.confirm();
    this.targetZone.setTarget(target);
    this.trainingRound.setTarget(target);
    this.targetConfirmBackdrop.hidden = true;
    this.restoreFirstPersonView();
  };

  private readonly cancelTargetSelection = (): void => {
    const target = this.targetSelection.cancel();
    this.targetZone.setTarget(target);
    this.targetConfirmBackdrop.hidden = true;
  };

  private restoreFirstPersonView(): void {
    this.camera.position.copy(this.firstPersonPosition);
    this.camera.quaternion.copy(this.firstPersonQuaternion);
    this.input.setPointerLockEnabled(true);
    this.input.setGameplayInputEnabled(true);
    this.resetReceiveControl();
  }

  private normalizePlatformContact(
    contactPoint: Vector3 | null,
    surface: ReturnType<ArmContactSurface['getSurface']>
  ): NormalizedContact | null {
    if (contactPoint === null) {
      return null;
    }

    const relative = contactPoint.clone().sub(surface.origin);
    const halfWidth = surface.width / 2;
    const halfHeight = surface.height / 2;
    return {
      x: clamp(relative.dot(surface.right) / halfWidth, -1, 1),
      y: clamp(relative.dot(surface.up) / halfHeight, -1, 1)
    };
  }

  private showAssessment(result: AssessmentResult): void {
    const componentRows = [
      ['Landing position', result.components.landing],
      ['Arrival speed', result.components.speed],
      ['Descent angle', result.components.descent],
      ['Platform contact', result.components.contact]
    ].map(([label, score]) => `<li><span>${label}</span><strong>${Math.round(score as number)}</strong></li>`)
      .join('');
    this.assessmentPanel.innerHTML = `
      <h2>Assessment</h2>
      <p class="assessment-status">Settled</p>
      <p class="assessment-total"><strong>${result.grade}</strong> <span>${result.total}</span></p>
      <ul>${componentRows}</ul>
    `;
  }

  private showAssessmentStatus(status: string): void {
    this.assessmentPanel.innerHTML = `
      <h2>Assessment</h2>
      <p>${status}</p>
    `;
  }

  private createAssistButton(
    label: string,
    onClick: () => void
  ): HTMLButtonElement {
    const button = document.createElement('button');
    button.className = 'assist-button';
    button.type = 'button';
    button.addEventListener('click', onClick);
    button.dataset.label = label;
    return button;
  }

  private readonly toggleVisualLock = (): void => {
    this.visualLockEnabled = !this.visualLockEnabled;
    this.updateAssistControls();
  };

  private readonly toggleSlowMotion = (): void => {
    this.trajectoryAssist.setSlowMotionEnabled(!this.trajectoryAssist.isSlowMotionEnabled);
    if (!this.trajectoryAssist.isSlowMotionEnabled) {
      this.trajectoryGuide.hide();
    }
    this.updateAssistControls();
  };

  private readonly toggleLandingGuide = (): void => {
    this.trajectoryAssist.setLandingGuideEnabled(!this.trajectoryAssist.isLandingGuideEnabled);
    if (!this.trajectoryAssist.shouldShowGuide) {
      this.trajectoryGuide.hide();
    }
    this.updateAssistControls();
  };

  private updateAssistControls(): void {
    this.updateAssistButton(this.visualLockButton, 'Visual lock', this.visualLockEnabled, false);
    this.updateAssistButton(
      this.slowMotionButton,
      'Slow motion',
      this.trajectoryAssist.isSlowMotionEnabled,
      false
    );
    this.updateAssistButton(
      this.landingGuideButton,
      'Landing guide',
      this.trajectoryAssist.isLandingGuideEnabled,
      !this.trajectoryAssist.isSlowMotionEnabled
    );
  }

  private updateAssistButton(
    button: HTMLButtonElement,
    label: string,
    enabled: boolean,
    disabled: boolean
  ): void {
    button.textContent = `${label}: ${enabled ? 'ON' : 'OFF'}`;
    button.setAttribute('aria-pressed', String(enabled));
    button.disabled = disabled;
  }

  private readonly handleServePresetSelection = (event: Event): void => {
    const presetId = (event.currentTarget as HTMLButtonElement).dataset.presetId as ServeSelectionId | undefined;
    if (!presetId) {
      return;
    }

    // Choosing a preset only changes policy for the next successful serve.
    this.servePresets.select(presetId);
    this.updateServeSettings();
  };

  private updateServeSettings(): void {
    const selected = this.servePresets.selectedPresetId;
    const selectedName = selected === 'random'
      ? RANDOM_PRESET.displayName
      : FIXED_SERVE_PRESETS.find((preset) => preset.id === selected)!.displayName;
    const active = this.servePresets.activePresetId;
    const activeName = active === null
      ? 'None'
      : FIXED_SERVE_PRESETS.find((preset) => preset.id === active)!.displayName;

    this.selectedServeLabel.textContent = `Selected: ${selectedName}`;
    this.activeServeLabel.textContent = `Active serve: ${activeName}`;
    this.servePresetButtons.forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.presetId === selected));
    });
  }

  private updateReturnPreview(prediction: TrajectoryPrediction | undefined): void {
    if (!prediction || !this.trajectoryAssist.shouldShowGuide) {
      this.trajectoryGuide.hide();
      return;
    }

    const surface = this.arms.getSurface();
    if (!surface.active) {
      this.trajectoryGuide.hide();
      return;
    }
    const contact = findPredictedSurfacePlaneCrossing(
      createVelocityBearingSamples(
        prediction,
        this.ball.velocity,
        this.debugPanel.params.gravity,
        this.debugPanel.params.linearDamping
      ),
      this.toPredictedSurfaceSnapshot(surface),
      this.ball.radius
    );
    if (!contact) {
      this.trajectoryGuide.hide();
      return;
    }

    const pureReturn = predictPureReturn(contact, this.debugPanel.params.bounceStrength, {
      radius: this.ball.radius,
      gravity: this.debugPanel.params.gravity,
      linearDamping: this.debugPanel.params.linearDamping,
      sampleIntervalSeconds: this.debugPanel.params.trajectorySampleInterval,
      maxTimeSeconds: this.debugPanel.params.trajectoryAssistTime,
      maxSamples: 90
    }, this.trajectoryPredictor);
    if (!pureReturn) {
      this.trajectoryGuide.hide();
      return;
    }

    this.trajectoryGuide.show(pureReturn.prediction.samples, pureReturn.prediction.groundLanding);
  }

  private toPredictedSurfaceSnapshot(
    surface: ReturnType<ArmContactSurface['getSurface']>
  ): PredictedSurfaceSnapshot {
    return {
      origin: { x: surface.origin.x, y: surface.origin.y, z: surface.origin.z },
      normal: { x: surface.normal.x, y: surface.normal.y, z: surface.normal.z },
      right: { x: surface.right.x, y: surface.right.y, z: surface.right.z },
      up: { x: surface.up.x, y: surface.up.y, z: surface.up.z },
      width: surface.width,
      height: surface.height
    };
  }

  private updateTrajectoryAssistConfig(): void {
    this.trajectoryAssistConfig.slowMotionScale = this.debugPanel.params.slowMotionScale;
    this.trajectoryAssistConfig.receivingRadius = this.debugPanel.params.trajectoryAssistRadius;
    this.trajectoryAssistConfig.triggerLeadTime = this.debugPanel.params.trajectoryTriggerLeadTime;
    this.trajectoryAssistConfig.maxFutureSeconds = this.debugPanel.params.trajectoryAssistTime;
  }

  private startTrajectoryAssistForBall(): void {
    this.trajectoryAssist.startBall();
    this.trajectoryGuide.hide();
  }

  private endTrajectoryAssistForBall(): void {
    this.trajectoryAssist.endBall();
    this.trajectoryGuide.hide();
  }

  private updateAssistedPlatformOffsets(
    prediction: TrajectoryPrediction | undefined,
    deltaSeconds: number
  ): void {
    if (!prediction) {
      return;
    }

    const surface = this.arms.getSurface();
    const contact = findPredictedPlatformContact(
      createVelocityBearingSamples(
        prediction,
        this.ball.velocity,
        this.debugPanel.params.gravity,
        this.debugPanel.params.linearDamping
      ),
      this.toPredictedSurfaceSnapshot(surface),
      this.ball.radius
    );
    if (!contact) {
      return;
    }

    const relativeContact = new Vector3(
      contact.contactPoint.x - surface.origin.x,
      contact.contactPoint.y - surface.origin.y,
      contact.contactPoint.z - surface.origin.z
    );
    const target: ReceiveOffsets = {
      // ArmContactSurface's surface.right points opposite its local lateral offset axis.
      lateralOffset: this.assistedOffsets.lateralOffset - relativeContact.dot(surface.right),
      verticalOffset: this.assistedOffsets.verticalOffset + relativeContact.y
    };
    this.assistedOffsets = updateSemiAssistedReceive({
      current: this.assistedOffsets,
      target,
      limits: {
        maxLateralOffset: PLATFORM_MAX_LATERAL_OFFSET,
        maxVerticalOffset: PLATFORM_MAX_VERTICAL_OFFSET
      },
      smoothingPerSecond: PLATFORM_ASSIST_SMOOTHING,
      deltaSeconds
    });
  }

  private applyReceivePlatformControl(): void {
    this.platformControl.lateralOffset = this.assistedOffsets.lateralOffset;
    this.platformControl.verticalOffset = this.assistedOffsets.verticalOffset;
    this.platformControl.inwardRoll = this.manualReceiveControl.horizontalAngle;
    this.platformControl.remotePitch = this.manualReceiveControl.verticalAngle;
  }

  private resetReceiveControl(): void {
    this.assistedOffsets = { lateralOffset: 0, verticalOffset: 0 };
    this.manualReceiveControl = resetManualReceiveControl();
    Object.assign(this.platformControl, DEFAULT_PLATFORM_CONTROL);
  }

  private trackBall(deltaSeconds: number): void {
    this.receiveLookTarget.position.copy(this.camera.position);
    this.receiveLookTarget.lookAt(this.ball.position);
    this.camera.quaternion.slerp(
      this.receiveLookTarget.quaternion,
      1 - (1 - this.debugPanel.params.visualLockStrength) ** (deltaSeconds * 60)
    );
  }

  private readonly handleResize = (): void => {
    const width = this.shell.clientWidth;
    const height = this.shell.clientHeight;

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.trajectoryGuide.setViewportSize(width, height);
  };
}
