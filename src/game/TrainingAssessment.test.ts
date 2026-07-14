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

  test('forces a legal direct landing without platform contact to Miss', () => {
    const result = assessTrainingAttempt(passingTrainingConfig, passingTrainingConfig.defaultTarget, {
      ...perfectAttempt,
      platformContact: null
    });

    expect(result).toEqual({
      isLegalLanding: true,
      components: { landing: 0, speed: 0, descent: 0, contact: 0 },
      total: 0,
      grade: 'Miss'
    });
  });

  test('sets every component to zero at its configured zero threshold', () => {
    const result = assessTrainingAttempt(passingTrainingConfig, { x: 0.75, z: -3 }, {
      landing: { x: 4, z: -3 },
      landingVelocity: { x: 10, y: 0, z: 0 },
      platformContact: { x: 1.3, y: 0 }
    });

    expect(result.components).toEqual({ landing: 0, speed: 0, descent: 0, contact: 0 });
  });

  test('awards 70 at each good boundary while scoring the other components independently', () => {
    const target = { x: 0.75, z: -3 };
    const angleRadians = passingTrainingConfig.descent.goodScoreDegrees * Math.PI / 180;
    const landingResult = assessTrainingAttempt(passingTrainingConfig, target, {
      ...perfectAttempt,
      landing: { x: target.x + passingTrainingConfig.landing.goodScoreDistance, z: target.z }
    });
    const speedResult = assessTrainingAttempt(passingTrainingConfig, target, {
      ...perfectAttempt,
      landingVelocity: { x: 0, y: -passingTrainingConfig.speed.goodScore, z: 0 }
    });
    const descentResult = assessTrainingAttempt(passingTrainingConfig, target, {
      ...perfectAttempt,
      landingVelocity: { x: Math.sin(angleRadians), y: -Math.cos(angleRadians), z: 0 }
    });
    const contactResult = assessTrainingAttempt(passingTrainingConfig, target, {
      ...perfectAttempt,
      platformContact: { x: passingTrainingConfig.contact.goodScoreDistance, y: 0 }
    });

    expect(landingResult.components.landing).toBe(70);
    expect(speedResult.components.speed).toBe(70);
    expect(descentResult.components.descent).toBeCloseTo(70, 10);
    expect(contactResult.components.contact).toBe(70);
  });

  test('keeps the two scoring segments continuous and monotonic around the good landing boundary', () => {
    const target = passingTrainingConfig.defaultTarget;
    const scoreAt = (distance: number) => assessTrainingAttempt(passingTrainingConfig, target, {
      ...perfectAttempt,
      landing: { x: target.x + distance, z: target.z }
    }).components.landing;

    expect(scoreAt(1.25)).toBe(85);
    expect(scoreAt(passingTrainingConfig.landing.goodScoreDistance - 1e-6)).toBeCloseTo(70, 3);
    expect(scoreAt(passingTrainingConfig.landing.goodScoreDistance)).toBe(70);
    expect(scoreAt(passingTrainingConfig.landing.goodScoreDistance + 1e-6)).toBeCloseTo(70, 3);
    expect(scoreAt(2.5)).toBe(35);
  });

  test('keeps the former zero-score landing radius useful under the wider calibration', () => {
    const target = passingTrainingConfig.defaultTarget;
    const result = assessTrainingAttempt(passingTrainingConfig, target, {
      ...perfectAttempt,
      landing: { x: target.x + 2.25, z: target.z }
    });

    expect(result.components.landing).toBeCloseTo(46.67, 2);
    expect(result).toMatchObject({ total: 81, grade: 'A' });
  });

  test('uses passing weights for the final rounded total only', () => {
    const result = assessTrainingAttempt(passingTrainingConfig, { x: 0.75, z: -3 }, {
      landing: { x: 0.75, z: -3 },
      landingVelocity: { x: 10, y: 0, z: 0 },
      platformContact: { x: 1.3, y: 0 }
    });

    expect(result.components).toMatchObject({ landing: 100, speed: 0, descent: 0, contact: 0 });
    expect(result.total).toBe(35);
  });

  test('maps rounded totals to every grade boundary', () => {
    const config: TrainingConfig = {
      ...passingTrainingConfig,
      legalLanding: { minX: 0, maxX: 100, minZ: 0, maxZ: 1 },
      defaultTarget: { x: 0, z: 0 },
      landing: { fullScoreDistance: 0, goodScoreDistance: 30, zeroScoreDistance: 100 },
      weights: { landing: 1, speed: 0, descent: 0, contact: 0 }
    };
    const gradeFor = (distance: number) => assessTrainingAttempt(config, { x: 0, z: 0 }, {
      landing: { x: distance, z: 0 },
      landingVelocity: { x: 0, y: 0, z: 0 },
      platformContact: { x: 0, y: 0 }
    });

    expect(gradeFor(10)).toMatchObject({ total: 90, grade: 'SS' });
    expect(gradeFor(11)).toMatchObject({ total: 89, grade: 'S' });
    expect(gradeFor(18)).toMatchObject({ total: 82, grade: 'S' });
    expect(gradeFor(19)).toMatchObject({ total: 81, grade: 'A' });
    expect(gradeFor(30)).toMatchObject({ total: 70, grade: 'A' });
    expect(gradeFor(31)).toMatchObject({ total: 69, grade: 'B' });
    expect(gradeFor(45)).toMatchObject({ total: 55, grade: 'B' });
    expect(gradeFor(46)).toMatchObject({ total: 54, grade: 'C' });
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
      speed: { ...passingTrainingConfig.speed, fullScore: -1 }
    })).toThrow();
    expect(() => validateTrainingConfig({
      ...passingTrainingConfig,
      contact: { ...passingTrainingConfig.contact, goodScoreDistance: 1.3 }
    })).toThrow();
  });

  test('rejects non-finite curve thresholds and malformed weights', () => {
    expect(() => validateTrainingConfig({
      ...passingTrainingConfig,
      speed: { ...passingTrainingConfig.speed, zeroScore: Infinity }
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
    expect(() => validateTrainingConfig({
      ...passingTrainingConfig,
      gradeThresholds: { ...passingTrainingConfig.gradeThresholds, a: passingTrainingConfig.gradeThresholds.s }
    })).toThrow();
    expect(() => validateTrainingConfig({
      ...passingTrainingConfig,
      gradeThresholds: { ...passingTrainingConfig.gradeThresholds, b: 0 }
    })).toThrow();
  });
});
