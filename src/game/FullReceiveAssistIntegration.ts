import {
  findPredictedCenteredPlatformContact,
  type PredictedSurfaceSnapshot,
  type PredictedTrajectorySample,
  type PredictedVector3
} from './PredictedPlatformContact';
import type {
  CourtBounds,
  CourtPosition,
  ReceiveAssistCandidate,
  ReceiveAssistPhase,
  ReceiveAssistResult
} from './ReceiveAssistSystem';
import type { TrajectoryPrediction, TrajectoryVector3 } from './TrajectoryPredictor';
import type { NormalizedContact } from './TrainingAssessment';

export interface AdaptedFullReceiveAssistCandidate {
  candidate: ReceiveAssistCandidate;
  contactPoint: PredictedVector3;
}

export interface AdaptFullReceiveAssistCandidateInput {
  samples: readonly PredictedTrajectorySample[];
  surface: PredictedSurfaceSnapshot;
  ballRadius: number;
  player: CourtPosition;
}

export interface MoveTowardReceiveAssistTargetInput {
  player: CourtPosition;
  target: CourtPosition;
  maximumMoveSpeed: number;
  deltaSeconds: number;
  courtBounds: CourtBounds;
}

export interface MoveWithReceiveAssistPullInput {
  player: CourtPosition;
  movementDirection: CourtPosition;
  target: CourtPosition;
  moveSpeed: number;
  pullStrength: number;
  deltaSeconds: number;
  courtBounds: CourtBounds;
}

export type ReceiveAssistStatus = 'Ready' | 'Preparing' | 'Unreachable';

const isFinitePosition = (position: CourtPosition): boolean => (
  Number.isFinite(position.x) && Number.isFinite(position.z)
);

const isFiniteVector3 = (value: PredictedVector3): boolean => (
  Number.isFinite(value.x) && Number.isFinite(value.y) && Number.isFinite(value.z)
);

const isValidBounds = (bounds: CourtBounds): boolean => (
  Number.isFinite(bounds.minX)
  && Number.isFinite(bounds.maxX)
  && Number.isFinite(bounds.minZ)
  && Number.isFinite(bounds.maxZ)
  && bounds.minX <= bounds.maxX
  && bounds.minZ <= bounds.maxZ
);

const clampToBounds = (position: CourtPosition, bounds: CourtBounds): CourtPosition => ({
  x: Math.min(bounds.maxX, Math.max(bounds.minX, position.x)),
  z: Math.min(bounds.maxZ, Math.max(bounds.minZ, position.z))
});

const normalizeCourtDirection = (direction: CourtPosition): CourtPosition => {
  const length = Math.hypot(direction.x, direction.z);
  return length > Number.EPSILON
    ? { x: direction.x / length, z: direction.z / length }
    : { x: 0, z: 0 };
};

export const getPlatformGroundCaptureExtent = (
  surface: PredictedSurfaceSnapshot,
  ballRadius: number
): number | null => {
  if (
    !isFiniteVector3(surface.origin)
    || !isFiniteVector3(surface.normal)
    || !isFiniteVector3(surface.right)
    || !isFiniteVector3(surface.up)
    || !Number.isFinite(surface.width)
    || surface.width <= 0
    || !Number.isFinite(surface.height)
    || surface.height <= 0
    || !Number.isFinite(ballRadius)
    || ballRadius < 0
  ) {
    return null;
  }

  return Math.hypot(surface.right.x, surface.right.z) * surface.width / 2
    + Math.hypot(surface.up.x, surface.up.z) * surface.height / 2
    + ballRadius;
};

/** Mirrors GravityTrajectoryPredictor's explicit Euler update with velocities for contact prediction. */
export const createVelocityBearingSamples = (
  prediction: TrajectoryPrediction,
  initialVelocity: TrajectoryVector3,
  gravity: number,
  linearDamping: number
): PredictedTrajectorySample[] => {
  if (prediction.samples.length === 0) {
    return [];
  }

  const velocity = { ...initialVelocity };
  let previousTimeSeconds = prediction.samples[0]!.timeSeconds;
  return prediction.samples.map((sample, index) => {
    if (index > 0) {
      const deltaSeconds = sample.timeSeconds - previousTimeSeconds;
      velocity.y += gravity * deltaSeconds;
      const damping = linearDamping ** (deltaSeconds * 60);
      velocity.x *= damping;
      velocity.y *= damping;
      velocity.z *= damping;
      previousTimeSeconds = sample.timeSeconds;
    }
    return {
      timeSeconds: sample.timeSeconds,
      position: { ...sample.position },
      velocity: { ...velocity }
    };
  });
};

export const adaptFullReceiveAssistCandidate = (
  input: AdaptFullReceiveAssistCandidateInput
): AdaptedFullReceiveAssistCandidate | null => {
  if (!isFinitePosition(input.player)) {
    return null;
  }

  const contact = findPredictedCenteredPlatformContact(
    input.samples,
    input.surface,
    input.ballRadius
  );
  if (!contact || contact.timeSeconds < 0) {
    return null;
  }

  const surfaceOffset = {
    x: input.surface.origin.x - input.player.x,
    z: input.surface.origin.z - input.player.z
  };
  const playerTarget = {
    x: contact.contactPoint.x - surfaceOffset.x,
    z: contact.contactPoint.z - surfaceOffset.z
  };

  return {
    candidate: {
      timeSeconds: contact.timeSeconds,
      playerTarget
    },
    contactPoint: { ...contact.contactPoint }
  };
};

export const resolveFullReceiveAssistPlayerTarget = (
  contactPoint: PredictedVector3,
  platformOriginOffset: CourtPosition,
  courtBounds?: CourtBounds
): CourtPosition | null => {
  if (
    !isFinitePosition(contactPoint)
    || !isFinitePosition(platformOriginOffset)
    || (courtBounds !== undefined && !isValidBounds(courtBounds))
  ) {
    return null;
  }
  const target = {
    x: contactPoint.x - platformOriginOffset.x,
    z: contactPoint.z - platformOriginOffset.z
  };
  if (courtBounds !== undefined) {
    const clamped = clampToBounds(target, courtBounds);
    if (clamped.x !== target.x || clamped.z !== target.z) {
      return null;
    }
  }
  return target;
};

export const isFullReceiveAssistTargetReachable = (
  player: CourtPosition,
  target: CourtPosition,
  timeSeconds: number,
  maximumMoveSpeed: number,
  courtBounds: CourtBounds,
  captureExtent = 0
): boolean => {
  if (
    !isFinitePosition(player)
    || !isFinitePosition(target)
    || !isValidBounds(courtBounds)
    || !Number.isFinite(timeSeconds)
    || timeSeconds < 0
    || !Number.isFinite(maximumMoveSpeed)
    || maximumMoveSpeed < 0
    || !Number.isFinite(captureExtent)
    || captureExtent < 0
  ) {
    return false;
  }
  const clamped = clampToBounds(target, courtBounds);
  if (clamped.x !== target.x || clamped.z !== target.z) {
    return false;
  }
  return Math.hypot(target.x - player.x, target.z - player.z)
    <= maximumMoveSpeed * timeSeconds + captureExtent + Number.EPSILON;
};

export const getFullReceiveAssistPredictionHorizon = (
  configuredHorizon: number,
  fullAssistEnabled: boolean,
  minimumHorizonSeconds: number
): number => {
  if (
    !fullAssistEnabled
    || !Number.isFinite(configuredHorizon)
    || configuredHorizon < 0
    || !Number.isFinite(minimumHorizonSeconds)
    || minimumHorizonSeconds < 0
  ) {
    return configuredHorizon;
  }

  return Math.max(configuredHorizon, minimumHorizonSeconds);
};

export const moveTowardReceiveAssistTarget = (
  input: MoveTowardReceiveAssistTargetInput
): CourtPosition => {
  if (
    !isFinitePosition(input.player)
    || !isFinitePosition(input.target)
    || !isValidBounds(input.courtBounds)
    || !Number.isFinite(input.maximumMoveSpeed)
    || input.maximumMoveSpeed < 0
    || !Number.isFinite(input.deltaSeconds)
  ) {
    return { ...input.player };
  }

  const target = clampToBounds(input.target, input.courtBounds);
  const deltaX = target.x - input.player.x;
  const deltaZ = target.z - input.player.z;
  const distance = Math.hypot(deltaX, deltaZ);
  const maximumStep = input.maximumMoveSpeed * Math.max(0, input.deltaSeconds);
  if (distance <= maximumStep || distance === 0) {
    return target;
  }

  return clampToBounds({
    x: input.player.x + deltaX / distance * maximumStep,
    z: input.player.z + deltaZ / distance * maximumStep
  }, input.courtBounds);
};

export const moveWithReceiveAssistPull = (
  input: MoveWithReceiveAssistPullInput
): CourtPosition => {
  if (
    !isFinitePosition(input.player)
    || !isFinitePosition(input.movementDirection)
    || !isFinitePosition(input.target)
    || !isValidBounds(input.courtBounds)
    || !Number.isFinite(input.moveSpeed)
    || input.moveSpeed < 0
    || !Number.isFinite(input.pullStrength)
    || input.pullStrength < 0
    || !Number.isFinite(input.deltaSeconds)
  ) {
    return { ...input.player };
  }

  const intent = normalizeCourtDirection(input.movementDirection);
  const targetDelta = {
    x: input.target.x - input.player.x,
    z: input.target.z - input.player.z
  };
  const assist = normalizeCourtDirection(targetDelta);
  const hasIntent = Math.hypot(intent.x, intent.z) > Number.EPSILON;
  const alignment = hasIntent ? intent.x * assist.x + intent.z * assist.z : 0;
  const pullScale = hasIntent ? Math.max(0, alignment) * input.pullStrength : input.pullStrength;
  const blended = normalizeCourtDirection({
    x: intent.x + assist.x * pullScale,
    z: intent.z + assist.z * pullScale
  });
  const speedScale = hasIntent ? 1 : Math.min(1, input.pullStrength);
  const step = input.moveSpeed * speedScale * Math.max(0, input.deltaSeconds);

  return clampToBounds({
    x: input.player.x + blended.x * step,
    z: input.player.z + blended.z * step
  }, input.courtBounds);
};

export const isFullReceiveCollisionAssistActive = (
  phase: ReceiveAssistPhase,
  armsReady: boolean
): boolean => phase === 'preparing' && armsReady;

export const createFullAssistResidualFromContact = (
  contact: NormalizedContact | null
): { lateral: number; depth: number } => ({
  lateral: contact?.x ?? 0,
  depth: contact?.y ?? 0
});

export const getReceiveAssistStatus = (
  result: ReceiveAssistResult
): ReceiveAssistStatus | null => {
  if (result.isUnreachable) {
    return 'Unreachable';
  }
  return result.phase === 'preparing' ? 'Preparing' : null;
};

export const lockFullReceiveContactPoint = (
  current: PredictedVector3 | null,
  result: ReceiveAssistResult,
  contacts: readonly AdaptedFullReceiveAssistCandidate[]
): PredictedVector3 | null => {
  if (result.lockedTarget === null) {
    return null;
  }
  if (current !== null) {
    return { ...current };
  }

  const matching = contacts.find(({ candidate }) => (
    Math.abs(candidate.playerTarget.x - result.lockedTarget!.x) < 1e-6
    && Math.abs(candidate.playerTarget.z - result.lockedTarget!.z) < 1e-6
  ));
  return matching ? { ...matching.contactPoint } : null;
};
