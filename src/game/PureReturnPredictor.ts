import type { PredictedContact, PredictedVector3 } from './PredictedPlatformContact';
import type {
  TrajectoryPrediction,
  TrajectoryPredictionInput,
  TrajectoryPredictor
} from './TrajectoryPredictor';

// Match CollisionResolver's minimum push so preview starts outside the tray.
const DEPENETRATION_DISTANCE = 0.02;

export type PureReturnPhysics = Omit<TrajectoryPredictionInput, 'position' | 'velocity'>;

export interface PureReturnPrediction {
  outgoingVelocity: PredictedVector3;
  prediction: TrajectoryPrediction;
}

const isFiniteVector3 = (value: PredictedVector3): boolean => (
  Number.isFinite(value.x) && Number.isFinite(value.y) && Number.isFinite(value.z)
);

const normalize = (value: PredictedVector3): PredictedVector3 | null => {
  const length = Math.hypot(value.x, value.y, value.z);
  if (!Number.isFinite(length) || length <= Number.EPSILON) {
    return null;
  }

  return { x: value.x / length, y: value.y / length, z: value.z / length };
};

const isValidPhysics = (physics: PureReturnPhysics): boolean => (
  Number.isFinite(physics.radius)
  && physics.radius >= 0
  && Number.isFinite(physics.gravity)
  && Number.isFinite(physics.linearDamping)
  && physics.linearDamping > 0
  && Number.isFinite(physics.sampleIntervalSeconds)
  && physics.sampleIntervalSeconds > 0
  && Number.isFinite(physics.maxTimeSeconds)
  && physics.maxTimeSeconds >= 0
  && Number.isInteger(physics.maxSamples)
  && physics.maxSamples > 0
);

const isValidContact = (contact: PredictedContact): boolean => (
  Number.isFinite(contact.timeSeconds)
  && Number.isFinite(contact.radius)
  && contact.radius >= 0
  && isFiniteVector3(contact.centerPosition)
  && isFiniteVector3(contact.contactPoint)
  && isFiniteVector3(contact.incomingVelocity)
  && isFiniteVector3(contact.surface.normal)
);

/**
 * Produces a return preview from collision geometry alone. It intentionally
 * mirrors only the incoming velocity and never consumes gameplay aim data.
 */
export function predictPureReturn(
  contact: PredictedContact,
  bounceStrength: number,
  physics: PureReturnPhysics,
  predictor: TrajectoryPredictor
): PureReturnPrediction | null {
  if (
    !isValidContact(contact)
    || !Number.isFinite(bounceStrength)
    || bounceStrength < 0
    || !isValidPhysics(physics)
  ) {
    return null;
  }

  const normal = normalize(contact.surface.normal);
  if (!normal) {
    return null;
  }

  const incomingDotNormal = (
    contact.incomingVelocity.x * normal.x
    + contact.incomingVelocity.y * normal.y
    + contact.incomingVelocity.z * normal.z
  );
  const outgoingVelocity = {
    x: (contact.incomingVelocity.x - 2 * incomingDotNormal * normal.x) * bounceStrength,
    y: (contact.incomingVelocity.y - 2 * incomingDotNormal * normal.y) * bounceStrength,
    z: (contact.incomingVelocity.z - 2 * incomingDotNormal * normal.z) * bounceStrength
  };
  const position = {
    x: contact.centerPosition.x + normal.x * DEPENETRATION_DISTANCE,
    y: contact.centerPosition.y + normal.y * DEPENETRATION_DISTANCE,
    z: contact.centerPosition.z + normal.z * DEPENETRATION_DISTANCE
  };

  if (!isFiniteVector3(outgoingVelocity) || !isFiniteVector3(position)) {
    return null;
  }

  return {
    outgoingVelocity,
    prediction: predictor.predict({ ...physics, position, velocity: outgoingVelocity })
  };
}
