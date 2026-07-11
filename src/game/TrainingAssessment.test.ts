import { describe, expect, test } from 'vitest';

import {
  assessTrainingAttempt,
  isLegalLanding,
  validateTrainingConfig,
  type TrainingConfig
} from './TrainingAssessment';
import { passingTrainingConfig } from './passingTrainingConfig';

const perfectAttempt = {
  landing: { x: 0.75, z: -3 },
  landingVelocity: { x: 0, y: -1, z: 0 },
  platformContact: { x: 0, y: 0 }
};

describe('TrainingAssessment', () => {
  test('awards a perfect legal passing attempt an SS', () => {
    expect(assessTrainingAttempt(passingTrainingConfig, { x: 0.75, z: -3 }, perfectAttempt)).toEqual({
      isLegalLanding: true,
      components: { landing: 100, speed: 100, descent: 100, contact: 100 },
      total: 100,
      grade: 'SS'
    });
  });

  test('forces an opponent-side landing to Miss before scoring components', () => {
    const result = assessTrainingAttempt(passingTrainingConfig, { x: 0.75, z: -3 }, { ...perfectAttempt, landing: { x: 0, z: 5 } });

    expect(isLegalLanding({ x: 0, z: 5 }, passingTrainingConfig)).toBe(false);
    expect(result).toEqual({
      isLegalLanding: false,
      components: { landing: 0, speed: 0, descent: 0, contact: 0 },
      total: 0,
      grade: 'Miss'
    });
  });

  test('sets every component to zero at its configured zero threshold', () => {
    const result = assessTrainingAttempt(passingTrainingConfig, { x: 0.75, z: -3 }, {
      landing: { x: 3, z: -3 },
      landingVelocity: { x: 8, y: 0, z: 0 },
      platformContact: { x: 1, y: 0 }
    });

    expect(result.components).toEqual({ landing: 0, speed: 0, descent: 0, contact: 0 });
    expect(assessTrainingAttempt(passingTrainingConfig, { x: 0.75, z: -3 }, { ...perfectAttempt, platformContact: null }).components.contact).toBe(0);
  });

  test('linearly scores intermediate speed, descent, and contact values', () => {
    const result = assessTrainingAttempt(passingTrainingConfig, { x: 0.75, z: -3 }, {
      landing: { x: 0.75, z: -3 },
      landingVelocity: { x: 0, y: -4.5, z: 0 },
      platformContact: { x: 0.625, y: 0 }
    });
    const angledResult = assessTrainingAttempt(passingTrainingConfig, { x: 0.75, z: -3 }, {
      landing: { x: 0.75, z: -3 },
      landingVelocity: { x: 1, y: -1, z: 0 },
      platformContact: { x: 0, y: 0 }
    });

    expect(result.components.speed).toBe(50);
    expect(result.components.contact).toBe(50);
    expect(angledResult.components.descent).toBeCloseTo(50, 10);
  });

  test('uses passing weights for the final rounded total only', () => {
    const result = assessTrainingAttempt(passingTrainingConfig, { x: 0.75, z: -3 }, {
      landing: { x: 0.75, z: -3 },
      landingVelocity: { x: 8, y: 0, z: 0 },
      platformContact: { x: 1, y: 0 }
    });

    expect(result.components).toMatchObject({ landing: 100, speed: 0, descent: 0, contact: 0 });
    expect(result.total).toBe(45);
  });

  test('maps rounded totals to every grade boundary', () => {
    const config: TrainingConfig = {
      ...passingTrainingConfig,
      legalLanding: { minX: 0, maxX: 100, minZ: 0, maxZ: 1 },
      defaultTarget: { x: 0, z: 0 },
      landing: { fullScoreDistance: 0, zeroScoreDistance: 100 },
      weights: { landing: 1, speed: 0, descent: 0, contact: 0 }
    };
    const gradeFor = (distance: number) => assessTrainingAttempt(config, { x: 0, z: 0 }, {
      landing: { x: distance, z: 0 },
      landingVelocity: { x: 0, y: 0, z: 0 },
      platformContact: null
    });

    expect(gradeFor(5)).toMatchObject({ total: 95, grade: 'SS' });
    expect(gradeFor(6)).toMatchObject({ total: 94, grade: 'S' });
    expect(gradeFor(25)).toMatchObject({ total: 75, grade: 'A' });
    expect(gradeFor(40)).toMatchObject({ total: 60, grade: 'B' });
    expect(gradeFor(99)).toMatchObject({ total: 1, grade: 'C' });
    expect(gradeFor(100)).toMatchObject({ total: 0, grade: 'Miss' });
  });

  test('validates a typed spike configuration with far-half bounds', () => {
    const spikeConfig: TrainingConfig = {
      ...passingTrainingConfig,
      id: 'spike',
      legalLanding: { minX: -4.38, maxX: 4.38, minZ: 4.88, maxZ: 13.64 },
      defaultTarget: { x: 0.75, z: 5 }
    };

    expect(() => validateTrainingConfig(spikeConfig)).not.toThrow();
    expect(() => validateTrainingConfig({ ...spikeConfig, weights: { ...spikeConfig.weights, landing: 0.46 } })).toThrow();
  });

  test('rejects nonpositive legal areas and invalid scoring ranges', () => {
    expect(() => validateTrainingConfig({
      ...passingTrainingConfig,
      legalLanding: { ...passingTrainingConfig.legalLanding, maxX: passingTrainingConfig.legalLanding.minX }
    })).toThrow();
    expect(() => validateTrainingConfig({
      ...passingTrainingConfig,
      speed: { fullScore: -1, zeroScore: 8 }
    })).toThrow();
    expect(() => validateTrainingConfig({
      ...passingTrainingConfig,
      contact: { fullScoreDistance: 1, zeroScoreDistance: 1 }
    })).toThrow();
  });

  test('rejects non-finite curve thresholds and malformed weights', () => {
    expect(() => validateTrainingConfig({
      ...passingTrainingConfig,
      speed: { fullScore: 1, zeroScore: Infinity }
    })).toThrow();
    expect(() => validateTrainingConfig({
      ...passingTrainingConfig,
      weights: { ...passingTrainingConfig.weights, contact: Number.NaN }
    })).toThrow();
    expect(() => validateTrainingConfig({
      ...passingTrainingConfig,
      defaultTarget: { x: Infinity, z: -3 }
    })).toThrow();
    expect(() => validateTrainingConfig({
      ...passingTrainingConfig,
      defaultTarget: { x: 5, z: -3 }
    })).toThrow();
  });
});
