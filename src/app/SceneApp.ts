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
import { clampToNearCourt, NEAR_COURT_BOUNDS } from '../game/NearCourtMovement';
import {
  adaptFullReceiveAssistCandidate,
  createFullAssistResidualFromContact,
  createVelocityBearingSamples,
  getFullReceiveAssistPredictionHorizon,
  getPlatformGroundCaptureExtent,
  getReceiveAssistStatus,
  isFullReceiveCollisionAssistActive,
  lockFullReceiveContactPoint,
  moveWithReceiveAssistPull,
  resolveFullReceiveAssistPlayerTarget,
  type AdaptedFullReceiveAssistCandidate
} from '../game/FullReceiveAssistIntegration';
import {
  ReceiveAssistSystem,
  type ReceiveAssistCandidate,
  type ReceiveAssistResult
} from '../game/ReceiveAssistSystem';
import {
  FULL_ASSIST_STANDARD_PITCH,
  createFullAssistPlatformPose
} from '../game/ReceiveAssistPose';
import { passingTrainingConfig } from '../game/passingTrainingConfig';
import {
  findPredictedSurfacePlaneCrossing,
  type PredictedSurfaceSnapshot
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
import {
  createReceiveTargetVelocity,
  solveAssistedReturnVelocity,
  type AssistedReturnSolution
} from '../game/returnVelocity';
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
const FULL_ASSIST_ACTIVATION_LEAD_SECONDS = 0.6;
const FULL_ASSIST_PREDICTION_HORIZON_SECONDS = 1.5;
const FULL_ASSIST_MAX_PREDICTION_SAMPLES = 240;
const FULL_ASSIST_MAX_MOVE_SPEED = 5;
const FULL_ASSIST_LOCAL_ORIGIN = new Vector3(0, -0.22, -0.42);
const FULL_ASSIST_COLLISION_CORRECTION = 1;
const TOP_DOWN_CAMERA_POSITION = new Vector3(0, 16, -4);
const COURT_CENTER = new Vector3(0, 0, -4);

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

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
  private readonly fullAssistButton: HTMLButtonElement;
  private readonly receiveAssistStatus: HTMLElement;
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
  private readonly receiveAssistSystem = new ReceiveAssistSystem({
    activationLeadSeconds: FULL_ASSIST_ACTIVATION_LEAD_SECONDS,
    maximumMoveSpeed: FULL_ASSIST_MAX_MOVE_SPEED,
    courtBounds: NEAR_COURT_BOUNDS
  });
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
  private fullAssistEnabled = false;
  private assistedOffsets: ReceiveOffsets = { lateralOffset: 0, verticalOffset: 0 };
  private manualReceiveControl: ManualReceiveControl = resetManualReceiveControl();
  private fullAssistContactPoint: Vector3 | null = null;
  private fullAssistContacts: AdaptedFullReceiveAssistCandidate[] = [];
  private fullAssistWasPreparing = false;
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
    this.fullAssistButton = this.createAssistButton('Full assist', this.toggleFullAssist);
    this.assistControls.append(
      this.visualLockButton,
      this.slowMotionButton,
      this.landingGuideButton,
      this.fullAssistButton
    );
    this.receiveAssistStatus = document.createElement('p');
    this.receiveAssistStatus.className = 'receive-assist-status';
    this.receiveAssistStatus.hidden = true;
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
      this.receiveAssistStatus,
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
    this.fullAssistButton.removeEventListener('click', this.toggleFullAssist);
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
      this.endFullReceiveAssistForBall();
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
    let fullAssistResult: ReceiveAssistResult | null = null;
    if (this.ball.isActive) {
      this.updateTrajectoryAssistConfig();
      prediction = this.trajectoryPredictor.predict({
        position: this.ball.position,
        velocity: this.ball.velocity,
        radius: this.ball.radius,
        gravity: this.debugPanel.params.gravity,
        linearDamping: this.debugPanel.params.linearDamping,
        sampleIntervalSeconds: this.fullAssistEnabled
          ? Math.min(this.debugPanel.params.trajectorySampleInterval, 1 / 60)
          : this.debugPanel.params.trajectorySampleInterval,
        maxTimeSeconds: getFullReceiveAssistPredictionHorizon(
          this.debugPanel.params.trajectoryAssistTime,
          this.fullAssistEnabled,
          FULL_ASSIST_PREDICTION_HORIZON_SECONDS
        ),
        maxSamples: this.fullAssistEnabled ? FULL_ASSIST_MAX_PREDICTION_SAMPLES : 90
      });
      const fullAssistCandidates = this.createFullAssistCandidates(prediction);
      const captureExtent = this.fullAssistEnabled
        ? getPlatformGroundCaptureExtent(
          this.createFullAssistSurfaceSnapshot(),
          this.ball.radius
        ) ?? 0
        : 0;
      if (this.fullAssistEnabled) {
        this.trajectoryAssist.updateReachableCandidates({
          player: { x: this.camera.position.x, z: this.camera.position.z },
          candidates: fullAssistCandidates,
          maximumMoveSpeed: FULL_ASSIST_MAX_MOVE_SPEED,
          captureExtent
        });
      } else {
        this.trajectoryAssist.update(prediction, this.arms.getSurface().origin);
      }
      fullAssistResult = this.receiveAssistSystem.update({
        enabled: this.fullAssistEnabled,
        bulletTimeActive: this.trajectoryAssist.isActive,
        captureExtent,
        player: { x: this.camera.position.x, z: this.camera.position.z },
        candidates: fullAssistCandidates,
        deltaSeconds: wallDeltaSeconds
      });
      this.updateReceiveAssistStatus(fullAssistResult);
      this.updateFullAssistContactPoint(fullAssistResult);
      simulationDeltaSeconds = wallDeltaSeconds * this.trajectoryAssist.effectiveTimeScale;
    } else {
      this.receiveAssistSystem.endBall();
      this.clearFullReceiveAssistPresentation();
    }

    const receiveMode = this.receiveMode.update(
      this.ball.position,
      this.camera.position,
      this.camera.quaternion
    );
    const fullAssistPreparing = fullAssistResult?.phase === 'preparing';
    const fullAssistMoving = fullAssistPreparing
      && fullAssistResult !== null
      && fullAssistResult.movementTarget !== null
      && fullAssistResult.lockedTarget !== null;
    const semiReceiveControlActive = receiveMode === 'receive' && input.platformReady;
    const receiveControlActive = fullAssistMoving || semiReceiveControlActive;

    if (fullAssistPreparing && !this.fullAssistWasPreparing) {
      this.resetReceiveControl();
    }

    if (fullAssistPreparing && fullAssistResult !== null) {
      this.moveCameraWithFullAssistPull(input.movement, fullAssistResult, simulationDeltaSeconds);
    }
    if (fullAssistPreparing && fullAssistResult !== null) {
      this.manualReceiveControl = updateManualReceiveControl(
        this.manualReceiveControl,
        input.lookDelta,
        {
          sensitivity: PLATFORM_LOOK_SENSITIVITY * this.debugPanel.params.fullAssistMouseSensitivityScale,
          maxAngle: fullAssistResult.manualAngleLimit
        }
      );
      Object.assign(this.platformControl, createFullAssistPlatformPose(this.manualReceiveControl));
    } else if (semiReceiveControlActive) {
      this.manualReceiveControl = updateManualReceiveControl(
        this.manualReceiveControl,
        input.lookDelta,
        { sensitivity: PLATFORM_LOOK_SENSITIVITY, maxAngle: PLATFORM_MAX_ANGLE }
      );
      this.updateAssistedPlatformOffsets(prediction, simulationDeltaSeconds);
      this.applyReceivePlatformControl();
    } else if (fullAssistMoving) {
      this.resetReceiveControl();
    } else {
      this.resetReceiveControl();
      this.input.applyLook(
        this.camera,
        input.lookDelta,
        this.debugPanel.params.lookSensitivity
      );
    }
    this.fullAssistWasPreparing = fullAssistPreparing;

    this.arms.update(
      fullAssistPreparing || input.platformReady,
      this.debugPanel.params,
      this.camera,
      simulationDeltaSeconds,
      this.platformControl
    );
    const fullAssistCollisionActive = isFullReceiveCollisionAssistActive(
      fullAssistResult?.phase ?? 'idle',
      this.arms.isReady
    );
    const receiveAssistActive = fullAssistCollisionActive
      || isReceiveAssistActive(receiveMode, input.platformReady, this.arms.isReady);

    if (!fullAssistPreparing) {
      this.moveCamera(input.movement, wallDeltaSeconds);
    }
    if (this.ball.isActive && this.visualLockEnabled && !receiveControlActive) {
      this.trackBall(simulationDeltaSeconds);
    }

    this.updateReturnPreview(prediction, fullAssistPreparing);

    if (input.adjustTargetPressed) {
      this.enterTargetSelection();
    } else if (input.stopServePressed) {
      this.stopActiveBall();
    } else if (input.servePressed) {
      const configuredServe = this.ball.isActive
        ? null
        : createConfiguredServe(this.servePresets.resolveNext());
      if (configuredServe && this.ball.serveState(configuredServe.start, configuredServe.velocity)) {
        this.startFullReceiveAssistForBall();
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
        this.endFullReceiveAssistForBall();
        this.endTrajectoryAssistForBall();
      } else {
        this.resolveCollision(receiveAssistActive, fullAssistCollisionActive);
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

  private resolveMovementDirection(movement: Vector3): Vector3 {
    const forward = new Vector3();
    this.camera.getWorldDirection(forward);
    forward.y = 0;
    safeNormalize(forward, createPlayerForward());

    const right = new Vector3().crossVectors(forward, new Vector3(0, 1, 0)).normalize();
    const direction = new Vector3()
      .addScaledVector(right, movement.x)
      .addScaledVector(forward, -movement.z);

    if (direction.lengthSq() > 0) {
      direction.normalize();
    }
    return direction;
  }

  private createFullAssistCandidates(prediction: TrajectoryPrediction): ReceiveAssistCandidate[] {
    const standardSurface = this.createFullAssistSurfaceSnapshot();
    const adapted = adaptFullReceiveAssistCandidate({
      samples: createVelocityBearingSamples(
        prediction,
        this.ball.velocity,
        this.debugPanel.params.gravity,
        this.debugPanel.params.linearDamping
      ),
      surface: standardSurface,
      ballRadius: this.ball.radius,
      player: { x: this.camera.position.x, z: this.camera.position.z }
    });
    if (!adapted) {
      this.fullAssistContacts = [];
      return [];
    }

    this.fullAssistContacts = [adapted];
    return [adapted.candidate];
  }

  private createFullAssistSurfaceSnapshot(): PredictedSurfaceSnapshot {
    const pitchRadians = this.debugPanel.params.surfacePitch * Math.PI / 180
      + FULL_ASSIST_STANDARD_PITCH;
    const localRight = new Vector3(-1, 0, 0);
    const localUp = new Vector3(0, 0, 1).applyAxisAngle(localRight, pitchRadians);
    const localNormal = localRight.clone().cross(localUp).normalize();
    const origin = FULL_ASSIST_LOCAL_ORIGIN.clone().applyQuaternion(this.camera.quaternion)
      .add(this.camera.position);
    return {
      origin: { x: origin.x, y: origin.y, z: origin.z },
      normal: localNormal.applyQuaternion(this.camera.quaternion),
      right: localRight.applyQuaternion(this.camera.quaternion),
      up: localUp.applyQuaternion(this.camera.quaternion),
      width: this.debugPanel.params.surfaceWidth,
      height: this.debugPanel.params.surfaceHeight
    };
  }

  private updateFullAssistContactPoint(result: ReceiveAssistResult): void {
    const locked = lockFullReceiveContactPoint(
      this.fullAssistContactPoint,
      result,
      this.fullAssistContacts
    );
    this.fullAssistContactPoint = locked === null
      ? null
      : new Vector3(locked.x, locked.y, locked.z);
  }

  private moveCameraWithFullAssistPull(
    movement: Vector3,
    result: ReceiveAssistResult,
    deltaSeconds: number
  ): void {
    if (result.movementTarget === null) {
      this.moveCamera(movement, deltaSeconds);
      return;
    }
    const platformOriginOffset = FULL_ASSIST_LOCAL_ORIGIN.clone()
      .applyQuaternion(this.camera.quaternion);
    const compensatedTarget = !result.isUnreachable && this.fullAssistContactPoint !== null
      ? resolveFullReceiveAssistPlayerTarget(
        {
          x: this.fullAssistContactPoint.x,
          y: this.fullAssistContactPoint.y,
          z: this.fullAssistContactPoint.z
        },
        { x: platformOriginOffset.x, z: platformOriginOffset.z },
        NEAR_COURT_BOUNDS
      )
      : null;
    const direction = this.resolveMovementDirection(movement);
    const next = moveWithReceiveAssistPull({
      player: { x: this.camera.position.x, z: this.camera.position.z },
      movementDirection: { x: direction.x, z: direction.z },
      target: compensatedTarget ?? result.movementTarget,
      moveSpeed: MOVE_SPEED,
      pullStrength: this.debugPanel.params.fullAssistPullStrength,
      deltaSeconds,
      courtBounds: NEAR_COURT_BOUNDS
    });
    this.camera.position.set(next.x, CAMERA_HEIGHT, next.z);
  }

  private resolveCollision(
    receiveAssistActive: boolean,
    fullAssistCollisionActive: boolean
  ): void {
    if (this.ball.isCoolingDown) {
      return;
    }

    const surface = this.arms.getSurface();
    const fullAssistPredictedContact = fullAssistCollisionActive
      ? findPredictedSurfacePlaneCrossing(
        [
          {
            timeSeconds: 0,
            position: {
              x: this.ball.previousPosition.x,
              y: this.ball.previousPosition.y,
              z: this.ball.previousPosition.z
            },
            velocity: {
              x: this.ball.velocity.x,
              y: this.ball.velocity.y,
              z: this.ball.velocity.z
            }
          },
          {
            timeSeconds: 1,
            position: {
              x: this.ball.position.x,
              y: this.ball.position.y,
              z: this.ball.position.z
            },
            velocity: {
              x: this.ball.velocity.x,
              y: this.ball.velocity.y,
              z: this.ball.velocity.z
            }
          }
        ],
        this.toPredictedSurfaceSnapshot(surface),
        this.ball.radius
      )
      : null;
    const fullAssistPredictedContactPoint = fullAssistPredictedContact === null
      ? null
      : new Vector3(
        fullAssistPredictedContact.contactPoint.x,
        fullAssistPredictedContact.contactPoint.y,
        fullAssistPredictedContact.contactPoint.z
      );
    const fullAssistPredictedContactNormal = this.normalizePlatformContact(
      fullAssistPredictedContactPoint,
      surface
    );
    const fullAssistTargetVelocity = fullAssistPredictedContact !== null
      ? this.createFullAssistTargetVelocity(
        fullAssistPredictedContact.centerPosition,
        fullAssistPredictedContactNormal
      )
      : null;
    const useFullAssistCorrection = fullAssistCollisionActive && fullAssistTargetVelocity !== null;
    const assistedTargetVelocity = fullAssistTargetVelocity
      ?? (receiveAssistActive && !fullAssistCollisionActive
        ? createReceiveTargetVelocity(
        this.platformControl,
        Math.max(1, this.ball.speed) * this.debugPanel.params.bounceStrength
      )
        : this.createAssistedTargetVelocity());
    const result = resolveBallSurfaceCollision({
      previousPosition: this.ball.previousPosition,
      nextPosition: this.ball.position,
      velocity: this.ball.velocity,
      radius: this.ball.radius,
      surface,
      params: !useFullAssistCorrection
        ? this.debugPanel.params
        : {
          ...this.debugPanel.params,
          assistCorrection: FULL_ASSIST_COLLISION_CORRECTION
        },
      assistedTargetVelocity
    });

    if (!result.hit) {
      return;
    }
    if (fullAssistCollisionActive && fullAssistPredictedContact === null) {
      return;
    }

    this.lastPlatformContact = this.normalizePlatformContact(result.contactPoint, surface);
    this.ball.applyCollision(result.outgoingVelocity, result.penetrationCorrection);
    this.endFullReceiveAssistForBall();
    this.endTrajectoryAssistForBall();
    this.arms.flashHit();
    this.lastHitState = {
      lastHit: true,
      incidenceAngleDeg: result.incidenceAngleDeg,
      outgoingSpeed: result.outgoingVelocity.length(),
      contactPoint: result.contactPoint
    };
  }

  private createFullAssistReturnSolution(
    origin: { x: number; y: number; z: number },
    contact: NormalizedContact | null
  ): AssistedReturnSolution | null {
    return solveAssistedReturnVelocity({
      origin,
      target: this.targetSelection.target,
      legalLanding: passingTrainingConfig.legalLanding,
      goodScoreRadius: passingTrainingConfig.landing.goodScoreDistance,
      residual: createFullAssistResidualFromContact(contact),
      residualErrorScale: this.debugPanel.params.fullAssistResidualErrorScale,
      manualCorrectionRange: this.debugPanel.params.fullAssistManualCorrectionRange,
      gravity: this.debugPanel.params.gravity,
      linearDamping: this.debugPanel.params.linearDamping,
      ballRadius: this.ball.radius,
      horizontalAngle: this.manualReceiveControl.horizontalAngle,
      verticalAngle: this.manualReceiveControl.verticalAngle
    });
  }

  private createFullAssistTargetVelocity(
    originOverride?: { x: number; y: number; z: number },
    contactOverride: NormalizedContact | null = null
  ): Vector3 | null {
    const surface = this.arms.getSurface();
    const origin = originOverride ?? surface.origin.clone()
      .addScaledVector(surface.normal, this.ball.radius);
    return this.createFullAssistReturnSolution(origin, contactOverride)?.velocity ?? null;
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
      this.endFullReceiveAssistForBall();
      return;
    }

    this.ball.markDead();
    this.resetReceiveControl();
    this.endFullReceiveAssistForBall();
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
    this.endFullReceiveAssistForBall();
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
    this.endFullReceiveAssistForBall();
    this.restoreFirstPersonView();
  };

  private readonly cancelTargetSelection = (): void => {
    const target = this.targetSelection.cancel();
    this.targetZone.setTarget(target);
    this.targetConfirmBackdrop.hidden = true;
    this.endFullReceiveAssistForBall();
  };

  private restoreFirstPersonView(): void {
    this.camera.position.copy(this.firstPersonPosition);
    this.camera.quaternion.copy(this.firstPersonQuaternion);
    this.input.setPointerLockEnabled(true);
    this.input.setGameplayInputEnabled(true);
    this.resetReceiveControl();
    this.endFullReceiveAssistForBall();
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

  private readonly toggleFullAssist = (): void => {
    this.fullAssistEnabled = !this.fullAssistEnabled;
    if (!this.fullAssistEnabled) {
      this.resetFullReceiveAssist();
      this.resetReceiveControl();
      this.trajectoryAssist.clear();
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
    this.updateAssistButton(this.fullAssistButton, 'Full assist', this.fullAssistEnabled, false);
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

  private updateReturnPreview(
    prediction: TrajectoryPrediction | undefined,
    fullAssistPreparing: boolean
  ): void {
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

    if (fullAssistPreparing) {
      const previewContact = this.normalizePlatformContact(
        new Vector3(contact.contactPoint.x, contact.contactPoint.y, contact.contactPoint.z),
        surface
      );
      const targetVelocity = this.createFullAssistTargetVelocity(contact.centerPosition, previewContact);
      if (targetVelocity === null) {
        this.trajectoryGuide.hide();
        return;
      }
      const targetedReturn = this.trajectoryPredictor.predict({
        position: contact.centerPosition,
        velocity: targetVelocity,
        radius: this.ball.radius,
        gravity: this.debugPanel.params.gravity,
        linearDamping: this.debugPanel.params.linearDamping,
        sampleIntervalSeconds: Math.min(
          this.debugPanel.params.trajectorySampleInterval,
          1 / 60
        ),
        maxTimeSeconds: getFullReceiveAssistPredictionHorizon(
          this.debugPanel.params.trajectoryAssistTime,
          true,
          FULL_ASSIST_PREDICTION_HORIZON_SECONDS
        ),
        maxSamples: FULL_ASSIST_MAX_PREDICTION_SAMPLES
      });
      this.trajectoryGuide.show(targetedReturn.samples, targetedReturn.groundLanding);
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

  private updateReceiveAssistStatus(result: ReceiveAssistResult): void {
    const status = getReceiveAssistStatus(result);
    if (status === null) {
      this.hideReceiveAssistStatus();
      return;
    }
    this.receiveAssistStatus.textContent = status;
    this.receiveAssistStatus.hidden = false;
  }

  private hideReceiveAssistStatus(): void {
    this.receiveAssistStatus.hidden = true;
    this.receiveAssistStatus.textContent = '';
  }

  private resetFullReceiveAssist(): void {
    this.receiveAssistSystem.reset();
    this.clearFullReceiveAssistPresentation();
  }

  private startFullReceiveAssistForBall(): void {
    this.receiveAssistSystem.startBall();
    this.resetReceiveControl();
    this.clearFullReceiveAssistPresentation();
  }

  private endFullReceiveAssistForBall(): void {
    this.receiveAssistSystem.endBall();
    this.resetReceiveControl();
    this.clearFullReceiveAssistPresentation();
  }

  private clearFullReceiveAssistPresentation(): void {
    this.fullAssistContactPoint = null;
    this.fullAssistContacts = [];
    this.fullAssistWasPreparing = false;
    this.hideReceiveAssistStatus();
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
