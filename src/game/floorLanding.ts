export interface Position3 {
  x: number;
  y: number;
  z: number;
}

export interface FloorLanding {
  x: number;
  z: number;
}

export const findFloorLanding = (
  previous: Position3,
  next: Position3,
  radius: number
): FloorLanding | null => {
  const start = previous.y - radius;
  const end = next.y - radius;
  if (start <= 0 || end > 0) return null;

  const alpha = start / (start - end);
  return {
    x: previous.x + (next.x - previous.x) * alpha,
    z: previous.z + (next.z - previous.z) * alpha
  };
};
