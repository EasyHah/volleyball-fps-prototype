import { describe, expect, test } from 'vitest';

import {
  FIXED_SERVE_PRESETS,
  RANDOM_PRESET,
  getServePreset,
  validateServePresets,
  type ServePresetConfig
} from './ServePresets';

const requiredIds = ['standard', 'left', 'right', 'short', 'deep', 'high'] as const;
const rangeFields = [
  'originX',
  'originY',
  'originZ',
  'targetX',
  'targetY',
  'targetZ',
  'speed',
  'flightTime'
] as const;

type MutablePreset = {
  -readonly [Key in keyof ServePresetConfig]: Key extends 'id' | 'displayName'
    ? ServePresetConfig[Key]
    : { min: number; max: number };
};

const mutableClone = (presets: readonly ServePresetConfig[]): MutablePreset[] =>
  structuredClone(presets) as MutablePreset[];

describe('serve presets', () => {
  test('defines the six fixed presets plus Random with ordered finite ranges', () => {
    expect(FIXED_SERVE_PRESETS.map((preset) => preset.id)).toEqual(requiredIds);
    expect(RANDOM_PRESET.id).toBe('random');
    expect(new Set(FIXED_SERVE_PRESETS.map((preset) => preset.displayName)).size).toBe(6);

    for (const preset of FIXED_SERVE_PRESETS) {
      for (const field of rangeFields) {
        const range = preset[field];
        expect(Number.isFinite(range.min)).toBe(true);
        expect(Number.isFinite(range.max)).toBe(true);
        expect(range.min).toBeLessThanOrEqual(range.max);
      }
    }
  });

  test('makes lateral, depth, and arc variants visibly distinct', () => {
    const standard = getServePreset('standard');
    const left = getServePreset('left');
    const right = getServePreset('right');
    const short = getServePreset('short');
    const deep = getServePreset('deep');
    const high = getServePreset('high');

    expect(left.originX.max).toBeLessThan(standard.originX.min);
    expect(right.originX.min).toBeGreaterThan(standard.originX.max);
    expect(short.targetZ.max).toBeLessThan(deep.targetZ.min);
    expect(high.flightTime.min).toBeGreaterThan(standard.flightTime.max);
  });

  test('rejects missing, non-finite, reversed, and duplicate configurations', () => {
    const valid = mutableClone(FIXED_SERVE_PRESETS);
    const missing = valid.slice(0, 5);
    const nonFinite = mutableClone(valid);
    nonFinite[0].speed.min = Number.NaN;
    const reversed = mutableClone(valid);
    reversed[0].flightTime = { min: 2, max: 1 };
    const duplicate = mutableClone(valid);
    duplicate[1].id = duplicate[0].id;
    const outsideCourt = mutableClone(valid);
    outsideCourt[0].targetZ = { min: 4, max: 5 };

    expect(() => validateServePresets(missing as ServePresetConfig[])).toThrow(/six/i);
    expect(() => validateServePresets(nonFinite as ServePresetConfig[])).toThrow(/finite/i);
    expect(() => validateServePresets(reversed as ServePresetConfig[])).toThrow(/ordered/i);
    expect(() => validateServePresets(duplicate as ServePresetConfig[])).toThrow(/duplicate/i);
    expect(() => validateServePresets(outsideCourt as ServePresetConfig[])).toThrow(/outside the near court/i);
  });

  test('looks up fixed presets by identifier', () => {
    expect(getServePreset('high').displayName).toBe('High');
  });
});
