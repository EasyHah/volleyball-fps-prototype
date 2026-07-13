export interface CourtPosition {
  x: number;
  z: number;
}

export const NEAR_COURT_BOUNDS = {
  minX: -4.25,
  maxX: 4.25,
  minZ: -3.5,
  maxZ: 4.5
} as const;

const SAFE_POSITION: CourtPosition = { x: 0, z: 0.5 };

export const clampToNearCourt = (position: CourtPosition): CourtPosition => {
  if (!Number.isFinite(position.x) || !Number.isFinite(position.z)) {
    return { ...SAFE_POSITION };
  }

  return {
    x: Math.min(NEAR_COURT_BOUNDS.maxX, Math.max(NEAR_COURT_BOUNDS.minX, position.x)),
    z: Math.min(NEAR_COURT_BOUNDS.maxZ, Math.max(NEAR_COURT_BOUNDS.minZ, position.z))
  };
};
