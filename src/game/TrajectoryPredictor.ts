export interface TrajectoryVector3 {
  x: number;
  y: number;
  z: number;
}

export interface TrajectoryPredictionInput {
  position: TrajectoryVector3;
  velocity: TrajectoryVector3;
  radius: number;
  gravity: number;
  linearDamping: number;
  sampleIntervalSeconds: number;
  maxTimeSeconds: number;
  maxSamples: number;
}

export interface TrajectorySample {
  timeSeconds: number;
  position: TrajectoryVector3;
}

export interface GroundLanding {
  timeSeconds: number;
  position: Pick<TrajectoryVector3, 'x' | 'z'>;
}

export interface TrajectoryPrediction {
  samples: TrajectorySample[];
  groundLanding?: GroundLanding;
}

export interface TrajectoryPredictor {
  predict(input: TrajectoryPredictionInput): TrajectoryPrediction;
}

const EMPTY_PREDICTION: TrajectoryPrediction = { samples: [] };

const isFiniteVector3 = (value: TrajectoryVector3): boolean => (
  Number.isFinite(value.x)
  && Number.isFinite(value.y)
  && Number.isFinite(value.z)
);

const isValidInput = (input: TrajectoryPredictionInput): boolean => (
  isFiniteVector3(input.position)
  && isFiniteVector3(input.velocity)
  && Number.isFinite(input.radius)
  && input.radius >= 0
  && Number.isFinite(input.gravity)
  && Number.isFinite(input.linearDamping)
  && input.linearDamping > 0
  && Number.isFinite(input.sampleIntervalSeconds)
  && input.sampleIntervalSeconds > 0
  && Number.isFinite(input.maxTimeSeconds)
  && input.maxTimeSeconds >= 0
  && Number.isInteger(input.maxSamples)
  && input.maxSamples > 0
);

const cloneVector3 = (value: TrajectoryVector3): TrajectoryVector3 => ({ ...value });

/**
 * Predicts using the same explicit Euler step and damping order as BallPhysics.
 */
class GravityTrajectoryPredictor implements TrajectoryPredictor {
  predict(input: TrajectoryPredictionInput): TrajectoryPrediction {
    if (!isValidInput(input)) {
      return EMPTY_PREDICTION;
    }

    const position = cloneVector3(input.position);
    const velocity = cloneVector3(input.velocity);
    const samples: TrajectorySample[] = [{ timeSeconds: 0, position: cloneVector3(position) }];
    let timeSeconds = 0;

    while (samples.length < input.maxSamples && timeSeconds < input.maxTimeSeconds) {
      const deltaSeconds = Math.min(input.sampleIntervalSeconds, input.maxTimeSeconds - timeSeconds);
      const previousPosition = cloneVector3(position);
      const previousBottom = previousPosition.y - input.radius;
      const dampingPerStep = input.linearDamping ** (deltaSeconds * 60);

      if (!Number.isFinite(deltaSeconds) || deltaSeconds <= 0 || !Number.isFinite(dampingPerStep)) {
        return EMPTY_PREDICTION;
      }

      velocity.y += input.gravity * deltaSeconds;
      velocity.x *= dampingPerStep;
      velocity.y *= dampingPerStep;
      velocity.z *= dampingPerStep;
      if (!isFiniteVector3(velocity)) {
        return EMPTY_PREDICTION;
      }

      position.x += velocity.x * deltaSeconds;
      position.y += velocity.y * deltaSeconds;
      position.z += velocity.z * deltaSeconds;
      timeSeconds += deltaSeconds;
      if (!isFiniteVector3(position) || !Number.isFinite(timeSeconds)) {
        return EMPTY_PREDICTION;
      }

      samples.push({ timeSeconds, position: cloneVector3(position) });

      const currentBottom = position.y - input.radius;
      if (previousBottom > 0 && currentBottom <= 0) {
        const alpha = previousBottom / (previousBottom - currentBottom);
        return {
          samples,
          groundLanding: {
            timeSeconds: timeSeconds - deltaSeconds + deltaSeconds * alpha,
            position: {
              x: previousPosition.x + (position.x - previousPosition.x) * alpha,
              z: previousPosition.z + (position.z - previousPosition.z) * alpha
            }
          }
        };
      }
    }

    return { samples };
  }
}

export const createGravityTrajectoryPredictor = (): TrajectoryPredictor => new GravityTrajectoryPredictor();
