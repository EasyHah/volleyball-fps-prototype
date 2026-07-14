import { NEAR_COURT_BOUNDS } from './NearCourtMovement';

export type ServePresetId = 'standard' | 'left' | 'right' | 'short' | 'deep' | 'high';
export type ServeSelectionId = ServePresetId | 'random';

export interface ServeRange {
  readonly min: number;
  readonly max: number;
}

export interface ServePresetConfig {
  readonly id: ServePresetId;
  readonly displayName: string;
  readonly originX: ServeRange;
  readonly originY: ServeRange;
  readonly originZ: ServeRange;
  readonly targetX: ServeRange;
  readonly targetY: ServeRange;
  readonly targetZ: ServeRange;
  readonly speed: ServeRange;
  readonly flightTime: ServeRange;
}

export interface RandomServePreset {
  readonly id: 'random';
  readonly displayName: 'Random';
}

const freezeRange = (min: number, max: number): ServeRange => Object.freeze({ min, max });

type PresetDefinition = Pick<ServePresetConfig, 'id' | 'displayName'> & {
  originX: readonly [number, number];
  originY: readonly [number, number];
  originZ: readonly [number, number];
  targetX: readonly [number, number];
  targetY: readonly [number, number];
  targetZ: readonly [number, number];
  speed: readonly [number, number];
  flightTime: readonly [number, number];
};

const freezePreset = (preset: PresetDefinition): ServePresetConfig => Object.freeze({
  id: preset.id,
  displayName: preset.displayName,
  originX: freezeRange(...preset.originX),
  originY: freezeRange(...preset.originY),
  originZ: freezeRange(...preset.originZ),
  targetX: freezeRange(...preset.targetX),
  targetY: freezeRange(...preset.targetY),
  targetZ: freezeRange(...preset.targetZ),
  speed: freezeRange(...preset.speed),
  flightTime: freezeRange(...preset.flightTime)
});

export const FIXED_SERVE_PRESETS: readonly ServePresetConfig[] = Object.freeze([
  freezePreset({
    id: 'standard', displayName: 'Standard', originX: [-0.2, 0.2], originY: [3.6, 3.9], originZ: [-4.7, -4.4],
    targetX: [-0.25, 0.25], targetY: [1.9, 2.1], targetZ: [-0.2, 0.2], speed: [7, 9], flightTime: [0.9, 1.1]
  }),
  freezePreset({
    id: 'left', displayName: 'Left', originX: [-2.2, -1.8], originY: [3.6, 3.9], originZ: [-4.7, -4.4],
    targetX: [-0.7, -0.35], targetY: [1.9, 2.1], targetZ: [-0.2, 0.2], speed: [7, 9], flightTime: [0.9, 1.1]
  }),
  freezePreset({
    id: 'right', displayName: 'Right', originX: [1.8, 2.2], originY: [3.6, 3.9], originZ: [-4.7, -4.4],
    targetX: [0.35, 0.7], targetY: [1.9, 2.1], targetZ: [-0.2, 0.2], speed: [7, 9], flightTime: [0.9, 1.1]
  }),
  freezePreset({
    id: 'short', displayName: 'Short', originX: [-0.2, 0.2], originY: [3.6, 3.9], originZ: [-4.7, -4.4],
    targetX: [-0.25, 0.25], targetY: [1.9, 2.1], targetZ: [-1.7, -1.3], speed: [7, 9], flightTime: [0.75, 0.9]
  }),
  freezePreset({
    id: 'deep', displayName: 'Deep', originX: [-0.2, 0.2], originY: [3.6, 3.9], originZ: [-4.7, -4.4],
    targetX: [-0.25, 0.25], targetY: [1.9, 2.1], targetZ: [1.3, 1.7], speed: [7, 9], flightTime: [1.1, 1.25]
  }),
  freezePreset({
    id: 'high', displayName: 'High', originX: [-0.2, 0.2], originY: [4.5, 4.8], originZ: [-4.7, -4.4],
    targetX: [-0.25, 0.25], targetY: [1.9, 2.1], targetZ: [-0.2, 0.2], speed: [7, 9], flightTime: [1.45, 1.65]
  })
]);

export const RANDOM_PRESET: RandomServePreset = Object.freeze({ id: 'random', displayName: 'Random' });

const rangeFields: readonly (keyof Pick<ServePresetConfig, 'originX' | 'originY' | 'originZ' | 'targetX' | 'targetY' | 'targetZ' | 'speed' | 'flightTime'>)[] = [
  'originX', 'originY', 'originZ', 'targetX', 'targetY', 'targetZ', 'speed', 'flightTime'
];

const isRangeInside = (range: ServeRange, min: number, max: number): boolean => (
  range.min >= min && range.max <= max
);

export const validateServePresets = (presets: readonly ServePresetConfig[]): void => {
  if (presets.length !== 6) {
    throw new Error('Serve presets must contain exactly six fixed configurations.');
  }

  const ids = new Set<string>();
  const names = new Set<string>();
  for (const preset of presets) {
    if (ids.has(preset.id) || names.has(preset.displayName)) {
      throw new Error('Serve preset configurations must not contain duplicate ids or display names.');
    }
    ids.add(preset.id);
    names.add(preset.displayName);
    for (const field of rangeFields) {
      const range = preset[field];
      if (!Number.isFinite(range.min) || !Number.isFinite(range.max)) {
        throw new Error(`Serve preset ${preset.id} has a non-finite ${field} range.`);
      }
      if (range.min > range.max) {
        throw new Error(`Serve preset ${preset.id} has an unordered ${field} range.`);
      }
    }
    if (
      !isRangeInside(preset.targetX, NEAR_COURT_BOUNDS.minX, NEAR_COURT_BOUNDS.maxX)
      || !isRangeInside(preset.targetZ, NEAR_COURT_BOUNDS.minZ, NEAR_COURT_BOUNDS.maxZ)
    ) {
      throw new Error(`Serve preset ${preset.id} has a target outside the near court.`);
    }
  }

  for (const id of ['standard', 'left', 'right', 'short', 'deep', 'high'] as const) {
    if (!ids.has(id)) {
      throw new Error(`Serve preset configurations are missing ${id}.`);
    }
  }
};

validateServePresets(FIXED_SERVE_PRESETS);

export const getServePreset = (id: ServePresetId): ServePresetConfig => {
  const preset = FIXED_SERVE_PRESETS.find((candidate) => candidate.id === id);
  if (preset === undefined) {
    throw new Error(`Unknown serve preset: ${id}`);
  }
  return preset;
};
