export interface CourtPosition {
  x: number;
  z: number;
}

export interface CourtBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface ReceiveAssistCandidate {
  timeSeconds: number;
  playerTarget: CourtPosition;
}

export interface ReceiveAssistConfig {
  activationLeadSeconds: number;
  maximumMoveSpeed: number;
  courtBounds: CourtBounds;
}

export interface ReceiveAssistUpdate {
  enabled: boolean;
  player: CourtPosition;
  candidates: ReceiveAssistCandidate[];
}

export type ReceiveAssistPhase = 'idle' | 'eligible' | 'preparing';

export interface ReceiveAssistResult {
  phase: ReceiveAssistPhase;
  lockedTarget: CourtPosition | null;
  movementTarget: CourtPosition | null;
  isUnreachable: boolean;
  requestTrajectoryAssist: boolean;
  manualAngleLimit: number;
}

interface SelectedCandidate {
  candidate: ReceiveAssistCandidate;
  target: CourtPosition;
  reachable: boolean;
  movementTarget: CourtPosition;
}

const IDLE_RESULT: ReceiveAssistResult = {
  phase: 'idle',
  lockedTarget: null,
  movementTarget: null,
  isUnreachable: false,
  requestTrajectoryAssist: false,
  manualAngleLimit: 0
};

const MANUAL_ANGLE_LIMIT = 0.12;

const isFinitePosition = (position: CourtPosition): boolean => (
  Number.isFinite(position.x) && Number.isFinite(position.z)
);

const distanceBetween = (from: CourtPosition, to: CourtPosition): number => (
  Math.hypot(to.x - from.x, to.z - from.z)
);

export class ReceiveAssistSystem {
  private locked: SelectedCandidate | null = null;

  constructor(private readonly config: ReceiveAssistConfig) {}

  update(input: ReceiveAssistUpdate): ReceiveAssistResult {
    if (!input.enabled || !this.isValidConfig() || !this.isValidInput(input)) {
      this.reset();
      return { ...IDLE_RESULT };
    }

    if (this.locked) {
      return this.preparingResult(this.locked);
    }

    if (input.candidates.length === 0) {
      return { ...IDLE_RESULT };
    }

    const selected = this.selectCandidate(input.player, input.candidates);
    if (selected.candidate.timeSeconds > this.config.activationLeadSeconds) {
      return {
        ...IDLE_RESULT,
        phase: 'eligible'
      };
    }

    this.locked = selected;
    return this.preparingResult(selected);
  }

  reset(): void {
    this.locked = null;
  }

  private preparingResult(selected: SelectedCandidate): ReceiveAssistResult {
    const { target, reachable } = selected;

    return {
      phase: 'preparing',
      lockedTarget: { ...target },
      movementTarget: { ...selected.movementTarget },
      isUnreachable: !reachable,
      requestTrajectoryAssist: true,
      manualAngleLimit: MANUAL_ANGLE_LIMIT
    };
  }

  private selectCandidate(player: CourtPosition, candidates: ReceiveAssistCandidate[]): SelectedCandidate {
    const normalized = candidates.map((candidate) => {
      const target = this.clampToBounds(candidate.playerTarget);
      const distance = distanceBetween(player, target);
      const maximumDistance = this.config.maximumMoveSpeed * candidate.timeSeconds;
      const reachable = distance <= maximumDistance;
      const movementTarget = reachable || distance === 0
        ? { ...target }
        : {
          x: player.x + (target.x - player.x) * (maximumDistance / distance),
          z: player.z + (target.z - player.z) * (maximumDistance / distance)
        };
      return {
        candidate,
        target,
        reachable,
        movementTarget
      };
    });
    const reachable = normalized.filter((candidate) => candidate.reachable);
    const candidatesToRank = reachable.length > 0 ? reachable : normalized;

    return candidatesToRank.reduce((best, candidate) => {
      const bestDistance = distanceBetween(player, best.target);
      const candidateDistance = distanceBetween(player, candidate.target);
      return candidateDistance < bestDistance
        || (candidateDistance === bestDistance && candidate.candidate.timeSeconds < best.candidate.timeSeconds)
        ? candidate
        : best;
    });
  }

  private clampToBounds(position: CourtPosition): CourtPosition {
    const { courtBounds } = this.config;
    return {
      x: Math.min(courtBounds.maxX, Math.max(courtBounds.minX, position.x)),
      z: Math.min(courtBounds.maxZ, Math.max(courtBounds.minZ, position.z))
    };
  }

  private isValidConfig(): boolean {
    const { activationLeadSeconds, maximumMoveSpeed, courtBounds } = this.config;
    return Number.isFinite(activationLeadSeconds)
      && activationLeadSeconds >= 0
      && Number.isFinite(maximumMoveSpeed)
      && maximumMoveSpeed >= 0
      && Number.isFinite(courtBounds.minX)
      && Number.isFinite(courtBounds.maxX)
      && Number.isFinite(courtBounds.minZ)
      && Number.isFinite(courtBounds.maxZ)
      && courtBounds.minX <= courtBounds.maxX
      && courtBounds.minZ <= courtBounds.maxZ;
  }

  private isValidInput(input: ReceiveAssistUpdate): boolean {
    return isFinitePosition(input.player)
      && input.candidates.every((candidate) => (
        Number.isFinite(candidate.timeSeconds)
        && candidate.timeSeconds >= 0
        && isFinitePosition(candidate.playerTarget)
      ));
  }
}
