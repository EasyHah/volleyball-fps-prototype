import type { TrainingConfig } from './TrainingAssessment';

export const passingTrainingConfig: TrainingConfig = {
  id: 'passing',
  legalLanding: { minX: -4.38, maxX: 4.38, minZ: -3.88, maxZ: 4.88 },
  defaultTarget: { x: 0.75, z: -3 },
  landing: { fullScoreDistance: 0.75, goodScoreDistance: 1.75, zeroScoreDistance: 3.25 },
  speed: { fullScore: 2, goodScore: 5.5, zeroScore: 10 },
  descent: { fullScoreDegrees: 20, goodScoreDegrees: 50, zeroScoreDegrees: 85 },
  contact: { fullScoreDistance: 0.35, goodScoreDistance: 0.8, zeroScoreDistance: 1.3 },
  weights: { landing: 0.35, speed: 0.25, descent: 0.2, contact: 0.2 },
  gradeThresholds: { ss: 90, s: 82, a: 70, b: 55 }
};
