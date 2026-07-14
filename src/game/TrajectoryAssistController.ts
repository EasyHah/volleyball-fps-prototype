import type { TrajectoryPrediction, TrajectoryVector3 } from './TrajectoryPredictor';

export interface TrajectoryAssistConfig {
  slowMotionScale: number;
  receivingRadius: number;
  maxFutureSeconds: number;
  triggerLeadTime?: number;
}

export interface ReachableTrajectoryAssistCandidate {
  timeSeconds: number;
  playerTarget: { x: number; z: number };
}

export interface ReachableTrajectoryAssistInput {
  player: { x: number; z: number };
  candidates: readonly ReachableTrajectoryAssistCandidate[];
  maximumMoveSpeed: number;
  captureExtent: number;
}

const DEFAULT_CONFIG: TrajectoryAssistConfig = {
  slowMotionScale: 0.35,
  receivingRadius: 1,
  maxFutureSeconds: 1.5,
  triggerLeadTime: 0.25
};

const isFiniteVector3 = (value: TrajectoryVector3): boolean => (
  Number.isFinite(value.x) && Number.isFinite(value.y) && Number.isFinite(value.z)
);

export class TrajectoryAssistController {
  private active = false;
  private ballActive = false;
  private ballEnded = false;
  private slowMotionEnabled = true;
  private landingGuideEnabled = true;
  private radiusEntryTime: number | null = null;
  private reachableCandidateTime: number | null = null;

  constructor(private readonly config: TrajectoryAssistConfig = DEFAULT_CONFIG) {}

  get isActive(): boolean {
    return this.active;
  }

  get isSlowMotionEnabled(): boolean {
    return this.slowMotionEnabled;
  }

  get isLandingGuideEnabled(): boolean {
    return this.landingGuideEnabled;
  }

  get effectiveTimeScale(): number {
    return this.active && this.hasValidSlowMotionScale() ? this.config.slowMotionScale : 1;
  }

  get shouldShowGuide(): boolean {
    return this.active && this.slowMotionEnabled && this.landingGuideEnabled;
  }

  get earliestRadiusEntryTime(): number | null {
    return this.radiusEntryTime;
  }

  get earliestReachableCandidateTime(): number | null {
    return this.reachableCandidateTime;
  }

  update(prediction: TrajectoryPrediction, trayCenter: TrajectoryVector3): void {
    if (this.active || this.ballEnded || !this.slowMotionEnabled || !this.isValidUpdate(prediction, trayCenter)) {
      return;
    }

    this.radiusEntryTime = this.findEarliestRadiusEntryTime(prediction, trayCenter);
    if (this.radiusEntryTime !== null && this.radiusEntryTime <= this.triggerLeadTime + Number.EPSILON * 8) {
      this.active = true;
    }
  }

  updateReachableCandidates(input: ReachableTrajectoryAssistInput): void {
    if (
      this.active
      || !this.ballActive
      || this.ballEnded
      || !this.slowMotionEnabled
      || !this.hasValidSlowMotionScale()
      || !this.isValidReachableInput(input)
    ) {
      return;
    }

    this.reachableCandidateTime = this.findEarliestReachableCandidateTime(input);
    if (this.reachableCandidateTime !== null) {
      this.active = true;
    }
  }

  requestPreparation(): void {
    if (!this.ballActive || this.ballEnded || !this.slowMotionEnabled || !this.hasValidSlowMotionScale()) {
      return;
    }

    this.active = true;
  }

  setSlowMotionEnabled(enabled: boolean): void {
    this.slowMotionEnabled = enabled;
    if (!enabled) {
      this.active = false;
    }
  }

  setLandingGuideEnabled(enabled: boolean): void {
    if (this.slowMotionEnabled) {
      this.landingGuideEnabled = enabled;
    }
  }

  clear(): void {
    this.active = false;
    this.reachableCandidateTime = null;
  }

  startBall(): void {
    this.ballActive = true;
    this.ballEnded = false;
    this.active = false;
    this.radiusEntryTime = null;
    this.reachableCandidateTime = null;
  }

  endBall(): void {
    this.ballActive = false;
    this.ballEnded = true;
    this.active = false;
  }

  private isValidUpdate(prediction: TrajectoryPrediction, trayCenter: TrajectoryVector3): boolean {
    return this.hasValidSlowMotionScale()
      && Number.isFinite(this.config.receivingRadius)
      && this.config.receivingRadius >= 0
      && Number.isFinite(this.config.maxFutureSeconds)
      && this.config.maxFutureSeconds >= 0
      && Number.isFinite(this.triggerLeadTime)
      && this.triggerLeadTime >= 0
      && isFiniteVector3(trayCenter)
      && prediction.samples.every((sample) => (
        Number.isFinite(sample.timeSeconds) && isFiniteVector3(sample.position)
      ));
  }

  private hasValidSlowMotionScale(): boolean {
    return Number.isFinite(this.config.slowMotionScale) && this.config.slowMotionScale > 0;
  }

  private isValidReachableInput(input: ReachableTrajectoryAssistInput): boolean {
    return Number.isFinite(input.player.x)
      && Number.isFinite(input.player.z)
      && Number.isFinite(input.maximumMoveSpeed)
      && input.maximumMoveSpeed >= 0
      && Number.isFinite(input.captureExtent)
      && input.captureExtent >= 0
      && Number.isFinite(this.config.maxFutureSeconds)
      && this.config.maxFutureSeconds >= 0
      && input.candidates.every((candidate) => (
        Number.isFinite(candidate.timeSeconds)
        && candidate.timeSeconds >= 0
        && Number.isFinite(candidate.playerTarget.x)
        && Number.isFinite(candidate.playerTarget.z)
      ));
  }

  private get triggerLeadTime(): number {
    return this.config.triggerLeadTime ?? DEFAULT_CONFIG.triggerLeadTime ?? 0.25;
  }

  private findEarliestReachableCandidateTime(input: ReachableTrajectoryAssistInput): number | null {
    const reachable = input.candidates
      .filter((candidate) => candidate.timeSeconds <= this.config.maxFutureSeconds)
      .filter((candidate) => {
        const distance = Math.hypot(
          candidate.playerTarget.x - input.player.x,
          candidate.playerTarget.z - input.player.z
        );
        return distance <= input.maximumMoveSpeed * candidate.timeSeconds
          + input.captureExtent
          + Number.EPSILON;
      })
      .sort((left, right) => left.timeSeconds - right.timeSeconds);

    return reachable[0]?.timeSeconds ?? null;
  }

  private findEarliestRadiusEntryTime(
    prediction: TrajectoryPrediction,
    trayCenter: TrajectoryVector3
  ): number | null {
    const samples = prediction.samples;

    for (let index = 0; index < samples.length; index += 1) {
      const current = samples[index];
      const currentDistanceSquared = (current.position.x - trayCenter.x) ** 2
        + (current.position.y - trayCenter.y) ** 2
        + (current.position.z - trayCenter.z) ** 2;
      if (current.timeSeconds >= 0 && current.timeSeconds <= this.config.maxFutureSeconds
        && currentDistanceSquared <= this.config.receivingRadius ** 2) {
        return current.timeSeconds;
      }
      const next = samples[index + 1];
      if (!next || next.timeSeconds <= current.timeSeconds || next.timeSeconds < 0
        || current.timeSeconds > this.config.maxFutureSeconds) {
        continue;
      }

      const segmentStartTime = Math.max(0, current.timeSeconds);
      const segmentEndTime = Math.min(this.config.maxFutureSeconds, next.timeSeconds);
      if (segmentStartTime > segmentEndTime) {
        continue;
      }

      const startProgress = (segmentStartTime - current.timeSeconds) / (next.timeSeconds - current.timeSeconds);
      const endProgress = (segmentEndTime - current.timeSeconds) / (next.timeSeconds - current.timeSeconds);
      const start = {
        x: current.position.x + (next.position.x - current.position.x) * startProgress,
        y: current.position.y + (next.position.y - current.position.y) * startProgress,
        z: current.position.z + (next.position.z - current.position.z) * startProgress
      };
      const end = {
        x: current.position.x + (next.position.x - current.position.x) * endProgress,
        y: current.position.y + (next.position.y - current.position.y) * endProgress,
        z: current.position.z + (next.position.z - current.position.z) * endProgress
      };

      const entryProgress = this.findSphereEntryProgress(trayCenter, start, end);
      if (entryProgress !== null) {
        return segmentStartTime + (segmentEndTime - segmentStartTime) * entryProgress;
      }
    }

    return null;
  }

  private findSphereEntryProgress(
    center: TrajectoryVector3,
    start: TrajectoryVector3,
    end: TrajectoryVector3
  ): number | null {
    const offsetX = start.x - center.x;
    const offsetY = start.y - center.y;
    const offsetZ = start.z - center.z;
    const deltaX = end.x - start.x;
    const deltaY = end.y - start.y;
    const deltaZ = end.z - start.z;
    const radiusSquared = this.config.receivingRadius ** 2;
    const startDistanceSquared = offsetX ** 2 + offsetY ** 2 + offsetZ ** 2;
    if (startDistanceSquared <= radiusSquared) {
      return 0;
    }

    const a = deltaX ** 2 + deltaY ** 2 + deltaZ ** 2;
    if (a === 0) {
      return null;
    }

    const b = 2 * (offsetX * deltaX + offsetY * deltaY + offsetZ * deltaZ);
    const c = startDistanceSquared - radiusSquared;
    const discriminant = b ** 2 - 4 * a * c;
    if (discriminant < 0) {
      return null;
    }

    const entry = (-b - Math.sqrt(discriminant)) / (2 * a);
    return entry >= 0 && entry <= 1 ? entry : null;
  }
}
