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
  landing: { fullScoreDistance: number; goodScoreDistance: number; zeroScoreDistance: number };
  speed: { fullScore: number; goodScore: number; zeroScore: number };
  descent: { fullScoreDegrees: number; goodScoreDegrees: number; zeroScoreDegrees: number };
  contact: { fullScoreDistance: number; goodScoreDistance: number; zeroScoreDistance: number };
  weights: { landing: number; speed: number; descent: number; contact: number };
  gradeThresholds: { ss: number; s: number; a: number; b: number };
}

export type TrainingGrade = 'SS' | 'S' | 'A' | 'B' | 'C' | 'Miss';

export interface AssessmentResult {
  isLegalLanding: boolean;
  components: { landing: number; speed: number; descent: number; contact: number };
  total: number;
  grade: TrainingGrade;
}

const zeroComponents = () => ({ landing: 0, speed: 0, descent: 0, contact: 0 });

const GOOD_COMPONENT_SCORE = 70;

const scoreFalloff = (
  value: number,
  fullScore: number,
  goodScore: number,
  zeroScore: number
): number => {
  if (value <= fullScore) return 100;
  if (value >= zeroScore) return 0;
  if (value <= goodScore) {
    return 100 - (100 - GOOD_COMPONENT_SCORE) * (value - fullScore) / (goodScore - fullScore);
  }
  return GOOD_COMPONENT_SCORE * (zeroScore - value) / (zeroScore - goodScore);
};

const gradeFor = (total: number, thresholds: TrainingConfig['gradeThresholds']): TrainingGrade => {
  if (total >= thresholds.ss) return 'SS';
  if (total >= thresholds.s) return 'S';
  if (total >= thresholds.a) return 'A';
  if (total >= thresholds.b) return 'B';
  return total > 0 ? 'C' : 'Miss';
};

export const validateTrainingConfig = (config: TrainingConfig): void => {
  const { legalLanding, landing, speed, descent, contact, weights, gradeThresholds } = config;
  const numericValues = [
    legalLanding.minX, legalLanding.maxX, legalLanding.minZ, legalLanding.maxZ,
    config.defaultTarget.x, config.defaultTarget.z,
    landing.fullScoreDistance, landing.goodScoreDistance, landing.zeroScoreDistance,
    speed.fullScore, speed.goodScore, speed.zeroScore,
    descent.fullScoreDegrees, descent.goodScoreDegrees, descent.zeroScoreDegrees,
    contact.fullScoreDistance, contact.goodScoreDistance, contact.zeroScoreDistance,
    gradeThresholds.ss, gradeThresholds.s, gradeThresholds.a, gradeThresholds.b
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
    [landing.fullScoreDistance, landing.goodScoreDistance, landing.zeroScoreDistance],
    [speed.fullScore, speed.goodScore, speed.zeroScore],
    [descent.fullScoreDegrees, descent.goodScoreDegrees, descent.zeroScoreDegrees],
    [contact.fullScoreDistance, contact.goodScoreDistance, contact.zeroScoreDistance]
  ];
  if (ranges.some(([full, good, zero]) => full < 0 || good < 0 || zero < 0 || full >= good || good >= zero)) {
    throw new Error('Training score ranges must be nonnegative and increase from full through good to zero.');
  }

  const weightValues = [weights.landing, weights.speed, weights.descent, weights.contact];
  if (weightValues.some((weight) => typeof weight !== 'number' || !Number.isFinite(weight) || weight < 0) || Math.abs(weightValues.reduce((sum, weight) => sum + weight, 0) - 1) > 1e-6) {
    throw new Error('Training assessment weights must be nonnegative and sum to one.');
  }

  const gradeValues = [gradeThresholds.ss, gradeThresholds.s, gradeThresholds.a, gradeThresholds.b];
  if (gradeValues.some((threshold) => threshold <= 0 || threshold > 100)
    || gradeThresholds.ss <= gradeThresholds.s
    || gradeThresholds.s <= gradeThresholds.a
    || gradeThresholds.a <= gradeThresholds.b) {
    throw new Error('Training grade thresholds must decrease from SS through B within 1 to 100.');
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
  if (attempt.platformContact === null) {
    return { isLegalLanding: true, components: zeroComponents(), total: 0, grade: 'Miss' };
  }

  const horizontalDistance = Math.hypot(
    attempt.landing.x - target.x,
    attempt.landing.z - target.z
  );
  const velocityMagnitude = Math.hypot(attempt.landingVelocity.x, attempt.landingVelocity.y, attempt.landingVelocity.z);
  const descentDegrees = velocityMagnitude === 0
    ? 90
    : Math.acos(Math.max(-1, Math.min(1, -attempt.landingVelocity.y / velocityMagnitude))) * 180 / Math.PI;
  const contactDistance = Math.hypot(attempt.platformContact.x, attempt.platformContact.y);
  const components = {
    landing: scoreFalloff(
      horizontalDistance,
      config.landing.fullScoreDistance,
      config.landing.goodScoreDistance,
      config.landing.zeroScoreDistance
    ),
    speed: scoreFalloff(
      velocityMagnitude,
      config.speed.fullScore,
      config.speed.goodScore,
      config.speed.zeroScore
    ),
    descent: scoreFalloff(
      descentDegrees,
      config.descent.fullScoreDegrees,
      config.descent.goodScoreDegrees,
      config.descent.zeroScoreDegrees
    ),
    contact: scoreFalloff(
      contactDistance,
      config.contact.fullScoreDistance,
      config.contact.goodScoreDistance,
      config.contact.zeroScoreDistance
    )
  };
  const total = Math.round(
    components.landing * config.weights.landing +
    components.speed * config.weights.speed +
    components.descent * config.weights.descent +
    components.contact * config.weights.contact
  );

  return { isLegalLanding: true, components, total, grade: gradeFor(total, config.gradeThresholds) };
};
