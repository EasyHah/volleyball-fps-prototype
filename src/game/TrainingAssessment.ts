export interface GroundPoint {
  x: number;
  z: number;
}

export interface Velocity3 {
  x: number;
  y: number;
  z: number;
}

export interface NormalizedContact {
  x: number;
  y: number;
}

export interface CompletedAttempt {
  landing: GroundPoint;
  landingVelocity: Velocity3;
  platformContact: NormalizedContact | null;
}

export interface TrainingConfig {
  id: string;
  legalLanding: { minX: number; maxX: number; minZ: number; maxZ: number };
  defaultTarget: GroundPoint;
  landing: { fullScoreDistance: number; zeroScoreDistance: number };
  speed: { fullScore: number; zeroScore: number };
  descent: { fullScoreDegrees: number; zeroScoreDegrees: number };
  contact: { fullScoreDistance: number; zeroScoreDistance: number };
  weights: { landing: number; speed: number; descent: number; contact: number };
}

export type TrainingGrade = 'SS' | 'S' | 'A' | 'B' | 'C' | 'Miss';

export interface AssessmentResult {
  isLegalLanding: boolean;
  components: { landing: number; speed: number; descent: number; contact: number };
  total: number;
  grade: TrainingGrade;
}

const zeroComponents = () => ({ landing: 0, speed: 0, descent: 0, contact: 0 });

const scoreFalloff = (value: number, fullScore: number, zeroScore: number): number => {
  if (value <= fullScore) return 100;
  if (value >= zeroScore) return 0;
  return 100 * (zeroScore - value) / (zeroScore - fullScore);
};

const gradeFor = (total: number): TrainingGrade => {
  if (total >= 95) return 'SS';
  if (total >= 90) return 'S';
  if (total >= 75) return 'A';
  if (total >= 60) return 'B';
  return total > 0 ? 'C' : 'Miss';
};

export const validateTrainingConfig = (config: TrainingConfig): void => {
  const { legalLanding, landing, speed, descent, contact, weights } = config;
  const numericValues = [
    legalLanding.minX, legalLanding.maxX, legalLanding.minZ, legalLanding.maxZ,
    config.defaultTarget.x, config.defaultTarget.z,
    landing.fullScoreDistance, landing.zeroScoreDistance,
    speed.fullScore, speed.zeroScore,
    descent.fullScoreDegrees, descent.zeroScoreDegrees,
    contact.fullScoreDistance, contact.zeroScoreDistance
  ];
  if (numericValues.some((value) => !Number.isFinite(value))) {
    throw new Error('Training configuration values must be finite numbers.');
  }
  if (legalLanding.maxX <= legalLanding.minX || legalLanding.maxZ <= legalLanding.minZ) {
    throw new Error('Training legal landing area must be positive.');
  }
  if (!isLegalLanding(config.defaultTarget, config)) {
    throw new Error('Training default target must be inside the legal landing area.');
  }

  const ranges = [
    [landing.fullScoreDistance, landing.zeroScoreDistance],
    [speed.fullScore, speed.zeroScore],
    [descent.fullScoreDegrees, descent.zeroScoreDegrees],
    [contact.fullScoreDistance, contact.zeroScoreDistance]
  ];
  if (ranges.some(([full, zero]) => full < 0 || zero < 0 || full >= zero)) {
    throw new Error('Training score ranges must be nonnegative and increase from full to zero.');
  }

  const weightValues = [weights.landing, weights.speed, weights.descent, weights.contact];
  if (weightValues.some((weight) => typeof weight !== 'number' || !Number.isFinite(weight) || weight < 0) || Math.abs(weightValues.reduce((sum, weight) => sum + weight, 0) - 1) > 1e-6) {
    throw new Error('Training assessment weights must be nonnegative and sum to one.');
  }
};

export const isLegalLanding = (landing: GroundPoint, config: TrainingConfig): boolean => {
  const { minX, maxX, minZ, maxZ } = config.legalLanding;
  return landing.x >= minX && landing.x <= maxX && landing.z >= minZ && landing.z <= maxZ;
};

export const assessTrainingAttempt = (
  config: TrainingConfig,
  target: GroundPoint,
  attempt: CompletedAttempt
): AssessmentResult => {
  validateTrainingConfig(config);
  const legal = isLegalLanding(attempt.landing, config);
  if (!legal) {
    return { isLegalLanding: false, components: zeroComponents(), total: 0, grade: 'Miss' };
  }

  const horizontalDistance = Math.hypot(
    attempt.landing.x - target.x,
    attempt.landing.z - target.z
  );
  const velocityMagnitude = Math.hypot(attempt.landingVelocity.x, attempt.landingVelocity.y, attempt.landingVelocity.z);
  const descentDegrees = velocityMagnitude === 0
    ? 90
    : Math.acos(Math.max(-1, Math.min(1, -attempt.landingVelocity.y / velocityMagnitude))) * 180 / Math.PI;
  const contactDistance = attempt.platformContact === null
    ? Infinity
    : Math.hypot(attempt.platformContact.x, attempt.platformContact.y);
  const components = {
    landing: scoreFalloff(horizontalDistance, config.landing.fullScoreDistance, config.landing.zeroScoreDistance),
    speed: scoreFalloff(velocityMagnitude, config.speed.fullScore, config.speed.zeroScore),
    descent: scoreFalloff(descentDegrees, config.descent.fullScoreDegrees, config.descent.zeroScoreDegrees),
    contact: scoreFalloff(contactDistance, config.contact.fullScoreDistance, config.contact.zeroScoreDistance)
  };
  const total = Math.round(
    components.landing * config.weights.landing +
    components.speed * config.weights.speed +
    components.descent * config.weights.descent +
    components.contact * config.weights.contact
  );

  return { isLegalLanding: true, components, total, grade: gradeFor(total) };
};
