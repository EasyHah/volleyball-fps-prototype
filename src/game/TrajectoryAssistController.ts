import type { TrajectoryPrediction, TrajectoryVector3 } from './TrajectoryPredictor';

export interface TrajectoryAssistConfig {
  slowMotionScale: number;
  receivingRadius: number;
  maxFutureSeconds: number;
}

const DEFAULT_CONFIG: TrajectoryAssistConfig = {
  slowMotionScale: 0.35,
  receivingRadius: 1,
  maxFutureSeconds: 1.5
};

const squaredDistanceToSegment = (
  point: TrajectoryVector3,
  start: TrajectoryVector3,
  end: TrajectoryVector3
): number => {
  const segmentX = end.x - start.x;
  const segmentY = end.y - start.y;
  const segmentZ = end.z - start.z;
  const lengthSquared = segmentX ** 2 + segmentY ** 2 + segmentZ ** 2;
  const startToPointX = point.x - start.x;
  const startToPointY = point.y - start.y;
  const startToPointZ = point.z - start.z;
  const progress = lengthSquared === 0
    ? 0
    : Math.min(1, Math.max(0, (
      startToPointX * segmentX + startToPointY * segmentY + startToPointZ * segmentZ
    ) / lengthSquared));
  const nearestX = start.x + segmentX * progress;
  const nearestY = start.y + segmentY * progress;
  const nearestZ = start.z + segmentZ * progress;

  return (point.x - nearestX) ** 2 + (point.y - nearestY) ** 2 + (point.z - nearestZ) ** 2;
};

const isFiniteVector3 = (value: TrajectoryVector3): boolean => (
  Number.isFinite(value.x) && Number.isFinite(value.y) && Number.isFinite(value.z)
);

export class TrajectoryAssistController {
  private active = false;
  private ballEnded = false;
  private slowMotionEnabled = true;
  private landingGuideEnabled = true;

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

  update(prediction: TrajectoryPrediction, trayCenter: TrajectoryVector3): void {
    if (this.active || this.ballEnded || !this.slowMotionEnabled || !this.isValidUpdate(prediction, trayCenter)) {
      return;
    }

    if (this.entersReceivingRange(prediction, trayCenter)) {
      this.active = true;
    }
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
  }

  startBall(): void {
    this.ballEnded = false;
    this.active = false;
  }

  endBall(): void {
    this.ballEnded = true;
    this.active = false;
  }

  private isValidUpdate(prediction: TrajectoryPrediction, trayCenter: TrajectoryVector3): boolean {
    return this.hasValidSlowMotionScale()
      && Number.isFinite(this.config.receivingRadius)
      && this.config.receivingRadius >= 0
      && Number.isFinite(this.config.maxFutureSeconds)
      && this.config.maxFutureSeconds >= 0
      && isFiniteVector3(trayCenter)
      && prediction.samples.every((sample) => (
        Number.isFinite(sample.timeSeconds) && isFiniteVector3(sample.position)
      ));
  }

  private hasValidSlowMotionScale(): boolean {
    return Number.isFinite(this.config.slowMotionScale) && this.config.slowMotionScale > 0;
  }

  private entersReceivingRange(prediction: TrajectoryPrediction, trayCenter: TrajectoryVector3): boolean {
    const radiusSquared = this.config.receivingRadius ** 2;
    const samples = prediction.samples;

    for (let index = 0; index < samples.length; index += 1) {
      const current = samples[index];
      if (current.timeSeconds >= 0 && current.timeSeconds <= this.config.maxFutureSeconds
        && squaredDistanceToSegment(trayCenter, current.position, current.position) <= radiusSquared) {
        return true;
      }

      const next = samples[index + 1];
      if (!next || next.timeSeconds <= current.timeSeconds) {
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

      if (squaredDistanceToSegment(trayCenter, start, end) <= radiusSquared) {
        return true;
      }
    }

    return false;
  }
}
