import type { TrainingConfig } from './TrainingAssessment';

export const passingTrainingConfig: TrainingConfig = {
  id: 'passing',
  legalLanding: { minX: -4.38, maxX: 4.38, minZ: -3.88, maxZ: 4.88 },
  defaultTarget: { x: 0.75, z: -3 },
  landing: { fullScoreDistance: 0.35, zeroScoreDistance: 2.25 },
  speed: { fullScore: 1, zeroScore: 8 },
  descent: { fullScoreDegrees: 15, zeroScoreDegrees: 75 },
  contact: { fullScoreDistance: 0.25, zeroScoreDistance: 1 },
  weights: { landing: 0.45, speed: 0.25, descent: 0.2, contact: 0.1 }
};
