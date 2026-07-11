import { describe, expect, test } from 'vitest';

import { shouldResetPlatformOnRelease } from './platformReleaseReset';

describe('shouldResetPlatformOnRelease', () => {
  test('returns true only when held platform input is released', () => {
    expect(shouldResetPlatformOnRelease(true, false)).toBe(true);
    expect(shouldResetPlatformOnRelease(true, true)).toBe(false);
    expect(shouldResetPlatformOnRelease(false, false)).toBe(false);
    expect(shouldResetPlatformOnRelease(false, true)).toBe(false);
  });
});
