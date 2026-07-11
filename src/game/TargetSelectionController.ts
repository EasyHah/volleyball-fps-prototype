import type { GroundPoint, TrainingConfig } from './TrainingAssessment';

export type TargetSelectionState = 'playing' | 'selecting' | 'confirming';

const copyPoint = (point: GroundPoint): GroundPoint => ({ x: point.x, z: point.z });

export class TargetSelectionController {
  private activeTarget: GroundPoint;
  private beforeSelection: GroundPoint | null = null;
  private selectedCandidate: GroundPoint | null = null;

  state: TargetSelectionState = 'playing';

  constructor(
    private readonly config: TrainingConfig,
    initialTarget: GroundPoint
  ) {
    this.activeTarget = copyPoint(initialTarget);
  }

  get target(): GroundPoint {
    return copyPoint(this.activeTarget);
  }

  get candidate(): GroundPoint | null {
    return this.selectedCandidate === null ? null : copyPoint(this.selectedCandidate);
  }

  enter(): void {
    this.requireState('playing');
    this.beforeSelection = copyPoint(this.activeTarget);
    this.selectedCandidate = copyPoint(this.activeTarget);
    this.state = 'selecting';
  }

  select(point: GroundPoint): GroundPoint {
    this.requireState('selecting');
    const { minX, maxX, minZ, maxZ } = this.config.legalLanding;
    this.selectedCandidate = {
      x: Math.max(minX, Math.min(maxX, point.x)),
      z: Math.max(minZ, Math.min(maxZ, point.z))
    };

    return copyPoint(this.selectedCandidate);
  }

  requestConfirmation(): boolean {
    this.requireState('selecting');
    if (this.selectedCandidate === null) {
      return false;
    }

    this.state = 'confirming';
    return true;
  }

  confirm(): GroundPoint {
    this.requireState('confirming');
    if (this.selectedCandidate === null) {
      throw new Error('Cannot confirm without a selected target.');
    }

    this.activeTarget = copyPoint(this.selectedCandidate);
    this.beforeSelection = null;
    this.state = 'playing';
    return this.target;
  }

  cancel(): GroundPoint {
    this.requireState('confirming');
    if (this.beforeSelection === null) {
      throw new Error('Cannot cancel without a previous target.');
    }

    this.activeTarget = copyPoint(this.beforeSelection);
    this.selectedCandidate = copyPoint(this.beforeSelection);
    this.state = 'selecting';
    return this.target;
  }

  private requireState(expected: TargetSelectionState): void {
    if (this.state !== expected) {
      throw new Error(`Expected target selection state ${expected}, received ${this.state}.`);
    }
  }
}
