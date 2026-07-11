import { describe, expect, test } from 'vitest';

import { isReceiveAssistActive } from './receiveAssistGate';

describe('isReceiveAssistActive', () => {
  test('requires a ball in the view window, held platform input, and ready arms', () => {
    expect(isReceiveAssistActive('receive', true, true)).toBe(true);
    expect(isReceiveAssistActive('freeLook', true, true)).toBe(false);
    expect(isReceiveAssistActive('receive', false, true)).toBe(false);
    expect(isReceiveAssistActive('receive', true, false)).toBe(false);
  });
});
