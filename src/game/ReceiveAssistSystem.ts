import { FULL_ASSIST_MANUAL_ANGLE_LIMIT } from './ReceiveAssistPose';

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
  bulletTimeActive: boolean;
  captureExtent: number;
  player: CourtPosition;
  candidates: ReceiveAssistCandidate[];
  deltaSeconds?: number;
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

const isFinitePosition = (position: CourtPosition): boolean => (
  Number.isFinite(position.x) && Number.isFinite(position.z)
);

const distanceBetween = (from: CourtPosition, to: CourtPosition): number => (
  Math.hypot(to.x - from.x, to.z - from.z)
);

export class ReceiveAssistSystem {
  private locked: SelectedCandidate | null = null;
  private ballActive = false;

  constructor(private readonly config: ReceiveAssistConfig) {}

  update(input: ReceiveAssistUpdate): ReceiveAssistResult {
    if (
      !input.enabled
      || !input.bulletTimeActive
      || !this.ballActive
      || !this.isValidConfig()
      || !this.isValidInput(input)
    ) {
      this.reset();
      return { ...IDLE_RESULT };
    }

    if (this.locked) {
      this.refreshLockedTime(input.candidates, input.deltaSeconds);
      return this.lockedResult(this.locked);
    }

    if (input.candidates.length === 0) {
      return { ...IDLE_RESULT };
    }

    const selected = this.selectCandidate(input.player, input.candidates, input.captureExtent);
    this.locked = selected;
    return this.lockedResult(selected);
  }

  reset(): void {
    this.locked = null;
  }

  startBall(): void {
    this.ballActive = true;
    this.reset();
  }

  endBall(): void {
    this.ballActive = false;
    this.reset();
  }

  private lockedResult(selected: SelectedCandidate): ReceiveAssistResult {
    const { target, reachable } = selected;

    return {
      phase: 'preparing',
      lockedTarget: { ...target },
      movementTarget: { ...selected.movementTarget },
      isUnreachable: !reachable,
      requestTrajectoryAssist: false,
      manualAngleLimit: FULL_ASSIST_MANUAL_ANGLE_LIMIT
    };
  }

  private refreshLockedTime(
    candidates: ReceiveAssistCandidate[],
    deltaSeconds: number | undefined
  ): void {
    if (!this.locked) {
      return;
    }
    if (candidates.length > 0) {
      const current = candidates.reduce((best, candidate) => (
        distanceBetween(candidate.playerTarget, this.locked!.target)
          < distanceBetween(best.playerTarget, this.locked!.target)
          ? candidate
          : best
      ));
      this.locked.candidate = {
        ...this.locked.candidate,
        timeSeconds: current.timeSeconds
      };
      return;
    }
    if (deltaSeconds !== undefined) {
      this.locked.candidate = {
        ...this.locked.candidate,
        timeSeconds: Math.max(0, this.locked.candidate.timeSeconds - deltaSeconds)
      };
    }
  }

  private selectCandidate(
    player: CourtPosition,
    candidates: ReceiveAssistCandidate[],
    captureExtent: number
  ): SelectedCandidate {
    const normalized = candidates.map((candidate) => {
      const desiredTarget = { ...candidate.playerTarget };
      const target = this.clampToBounds(desiredTarget);
      const desiredDistance = distanceBetween(player, desiredTarget);
      const movementDistance = distanceBetween(player, target);
      const maximumDistance = this.config.maximumMoveSpeed * candidate.timeSeconds + captureExtent;
      const insideCourt = target.x === desiredTarget.x && target.z === desiredTarget.z;
      const reachable = insideCourt && desiredDistance <= maximumDistance;
      const movementTarget = movementDistance <= maximumDistance || movementDistance === 0
        ? { ...target }
        : {
          x: player.x + (target.x - player.x) * (maximumDistance / movementDistance),
          z: player.z + (target.z - player.z) * (maximumDistance / movementDistance)
        };
      return {
        candidate,
        target: desiredTarget,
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
      && (input.deltaSeconds === undefined
        || (Number.isFinite(input.deltaSeconds) && input.deltaSeconds >= 0))
      && Number.isFinite(input.captureExtent)
      && input.captureExtent >= 0
      && input.candidates.every((candidate) => (
        Number.isFinite(candidate.timeSeconds)
        && candidate.timeSeconds >= 0
        && isFinitePosition(candidate.playerTarget)
      ));
  }
}
