import { Vector3 } from 'three';

const EPSILON = 1e-6;
const RAD_TO_DEG = 180 / Math.PI;

export const WORLD_UP_VALUES = [0, 1, 0] as const;
export const PLAYER_FORWARD_VALUES = [0, 0, -1] as const;

export function createWorldUp(): Vector3 {
  return new Vector3(...WORLD_UP_VALUES);
}

export function createPlayerForward(): Vector3 {
  return new Vector3(...PLAYER_FORWARD_VALUES);
}

export const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

export const safeNormalize = (vector: Vector3, fallback: Vector3): Vector3 => {
  const source = vector.lengthSq() > EPSILON * EPSILON ? vector : fallback;

  return source.clone().normalize();
};

export const reflectVector = (incoming: Vector3, normal: Vector3): Vector3 => {
  const normalizedNormal = safeNormalize(normal, createWorldUp());

  return incoming.clone().sub(normalizedNormal.multiplyScalar(2 * incoming.dot(normalizedNormal)));
};

export const angleBetweenDeg = (a: Vector3, b: Vector3): number => {
  const normalizedA = safeNormalize(a, createWorldUp());
  const normalizedB = safeNormalize(b, createWorldUp());
  const cosine = Math.min(1, Math.max(-1, normalizedA.dot(normalizedB)));

  return Math.acos(cosine) * RAD_TO_DEG;
};

export const lerpVector = (a: Vector3, b: Vector3, alpha: number): Vector3 => (
  a.clone().lerp(b, clamp01(alpha))
);
