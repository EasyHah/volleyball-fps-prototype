import { HemisphereLight, LineSegments, Mesh } from 'three';
import { describe, expect, test } from 'vitest';

import { createCourtEnvironment } from './CourtEnvironment';

describe('createCourtEnvironment', () => {
  test('contains named floor, boundary lines, net, and hemisphere light', () => {
    const environment = createCourtEnvironment();

    expect(environment.name).toBe('CourtEnvironment');
    expect(environment.getObjectByName('CourtFloor')).toBeInstanceOf(Mesh);
    expect(environment.getObjectByName('CourtBoundaryLines')).toBeInstanceOf(LineSegments);
    expect(environment.getObjectByName('VolleyballNet')).toBeTruthy();
    expect(environment.getObjectByName('CourtHemisphereLight')).toBeInstanceOf(HemisphereLight);
  });

  test('keeps visual geometry out of collision concerns', () => {
    const environment = createCourtEnvironment();

    expect(environment.userData.collidable).toBe(false);
    expect(environment.getObjectByName('VolleyballNet')?.userData.collidable).toBe(false);
  });
});
