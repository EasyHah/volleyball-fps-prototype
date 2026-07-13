import {
  FIXED_SERVE_PRESETS,
  getServePreset,
  type ServePresetConfig,
  type ServePresetId,
  type ServeSelectionId
} from './ServePresets';

const copyRange = ({ min, max }: ServePresetConfig['speed']) => Object.freeze({ min, max });

const copyPreset = (preset: ServePresetConfig): ServePresetConfig => Object.freeze({
  id: preset.id,
  displayName: preset.displayName,
  originX: copyRange(preset.originX),
  originY: copyRange(preset.originY),
  originZ: copyRange(preset.originZ),
  targetX: copyRange(preset.targetX),
  targetY: copyRange(preset.targetY),
  targetZOffset: copyRange(preset.targetZOffset),
  speed: copyRange(preset.speed),
  flightTime: copyRange(preset.flightTime)
});

export class ServePresetController {
  private selected: ServeSelectionId = 'standard';
  private active: ServePresetId | null = null;

  get selectedPresetId(): ServeSelectionId {
    return this.selected;
  }

  get activePresetId(): ServePresetId | null {
    return this.active;
  }

  select(id: ServeSelectionId): void {
    if (id !== 'random') {
      getServePreset(id);
    }
    this.selected = id;
  }

  resolveNext(random: () => number = Math.random): ServePresetConfig {
    const id = this.selected === 'random' ? this.randomFixedId(random) : this.selected;
    this.active = id;
    return copyPreset(getServePreset(id));
  }

  private randomFixedId(random: () => number): ServePresetId {
    const value = random();
    const index = Number.isFinite(value)
      ? Math.min(FIXED_SERVE_PRESETS.length - 1, Math.max(0, Math.floor(value * FIXED_SERVE_PRESETS.length)))
      : 0;
    return FIXED_SERVE_PRESETS[index].id;
  }
}
