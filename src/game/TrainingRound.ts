import {
  assessTrainingAttempt,
  type AssessmentResult,
  type CompletedAttempt,
  type GroundPoint,
  type TrainingConfig
} from './TrainingAssessment';

const copyPoint = (point: GroundPoint): GroundPoint => ({ x: point.x, z: point.z });

export class TrainingRound {
  private target: GroundPoint;

  result: AssessmentResult | null = null;

  constructor(
    private readonly config: TrainingConfig,
    target: GroundPoint
  ) {
    this.target = copyPoint(target);
  }

  setTarget(target: GroundPoint): void {
    this.target = copyPoint(target);
  }

  startServe(): void {
    this.result = null;
  }

  settle(attempt: CompletedAttempt): AssessmentResult | null {
    if (this.result !== null) {
      return null;
    }

    this.result = assessTrainingAttempt(this.config, this.target, attempt);
    return this.result;
  }
}
