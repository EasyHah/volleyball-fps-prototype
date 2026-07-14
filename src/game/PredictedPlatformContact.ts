export interface PredictedVector3 {
  x: number;
  y: number;
  z: number;
}

export interface PredictedTrajectorySample {
  timeSeconds: number;
  position: PredictedVector3;
  velocity: PredictedVector3;
}

export interface PredictedSurfaceSnapshot {
  origin: PredictedVector3;
  normal: PredictedVector3;
  right: PredictedVector3;
  up: PredictedVector3;
  width: number;
  height: number;
}

export interface PredictedContact {
  timeSeconds: number;
  centerPosition: PredictedVector3;
  contactPoint: PredictedVector3;
  incomingVelocity: PredictedVector3;
  radius: number;
  surface: PredictedSurfaceSnapshot;
}

const isFiniteVector3 = (value: PredictedVector3): boolean => (
  Number.isFinite(value.x) && Number.isFinite(value.y) && Number.isFinite(value.z)
);

const subtract = (left: PredictedVector3, right: PredictedVector3): PredictedVector3 => ({
  x: left.x - right.x,
  y: left.y - right.y,
  z: left.z - right.z
});

const addScaled = (value: PredictedVector3, direction: PredictedVector3, scale: number): PredictedVector3 => ({
  x: value.x + direction.x * scale,
  y: value.y + direction.y * scale,
  z: value.z + direction.z * scale
});

const dot = (left: PredictedVector3, right: PredictedVector3): number => (
  left.x * right.x + left.y * right.y + left.z * right.z
);

const SURFACE_BASIS_ORTHOGONALITY_EPSILON = 1e-6;

const normalize = (value: PredictedVector3): PredictedVector3 | null => {
  const length = Math.hypot(value.x, value.y, value.z);
  if (!Number.isFinite(length) || length <= Number.EPSILON) {
    return null;
  }

  return { x: value.x / length, y: value.y / length, z: value.z / length };
};

const lerp = (start: PredictedVector3, end: PredictedVector3, alpha: number): PredictedVector3 => ({
  x: start.x + (end.x - start.x) * alpha,
  y: start.y + (end.y - start.y) * alpha,
  z: start.z + (end.z - start.z) * alpha
});

const cloneVector = (value: PredictedVector3): PredictedVector3 => ({ ...value });

const cloneSurface = (surface: PredictedSurfaceSnapshot): PredictedSurfaceSnapshot => ({
  origin: cloneVector(surface.origin),
  normal: cloneVector(surface.normal),
  right: cloneVector(surface.right),
  up: cloneVector(surface.up),
  width: surface.width,
  height: surface.height
});

const isValidSurface = (surface: PredictedSurfaceSnapshot): boolean => (
  isFiniteVector3(surface.origin)
  && isFiniteVector3(surface.normal)
  && isFiniteVector3(surface.right)
  && isFiniteVector3(surface.up)
  && Number.isFinite(surface.width)
  && surface.width > 0
  && Number.isFinite(surface.height)
  && surface.height > 0
);

const isValidSamples = (samples: readonly PredictedTrajectorySample[]): boolean => (
  samples.every((sample) => (
    Number.isFinite(sample.timeSeconds)
    && isFiniteVector3(sample.position)
    && isFiniteVector3(sample.velocity)
  ))
);

/**
 * Finds the first future centre path crossing of the surface's radius-offset
 * plane. All values are deliberately plain objects so prediction stays outside
 * of the rendering and collision implementations.
 */
const findSurfacePlaneCrossing = (
  samples: readonly PredictedTrajectorySample[],
  surface: PredictedSurfaceSnapshot,
  radius: number,
  requireSurfaceBounds: boolean
): PredictedContact | null => {
  if (
    samples.length < 2
    || !isValidSamples(samples)
    || !isValidSurface(surface)
    || !Number.isFinite(radius)
    || radius < 0
  ) {
    return null;
  }

  const normal = normalize(surface.normal);
  const right = normalize(surface.right);
  const up = normalize(surface.up);
  if (
    !normal
    || !right
    || !up
    || Math.abs(dot(normal, right)) > SURFACE_BASIS_ORTHOGONALITY_EPSILON
    || Math.abs(dot(normal, up)) > SURFACE_BASIS_ORTHOGONALITY_EPSILON
    || Math.abs(dot(right, up)) > SURFACE_BASIS_ORTHOGONALITY_EPSILON
  ) {
    return null;
  }

  for (let index = 0; index < samples.length - 1; index += 1) {
    const start = samples[index]!;
    const end = samples[index + 1]!;
    const duration = end.timeSeconds - start.timeSeconds;
    if (!Number.isFinite(duration) || duration <= 0) {
      return null;
    }

    const startDistance = dot(subtract(start.position, surface.origin), normal) - radius;
    const endDistance = dot(subtract(end.position, surface.origin), normal) - radius;
    if (startDistance < 0 || endDistance > 0) {
      continue;
    }

    const alpha = startDistance / (startDistance - endDistance);
    if (!Number.isFinite(alpha) || alpha < 0 || alpha > 1) {
      continue;
    }

    const incomingVelocity = lerp(start.velocity, end.velocity, alpha);
    if (dot(incomingVelocity, normal) >= 0) {
      continue;
    }

    const centerPosition = lerp(start.position, end.position, alpha);
    const contactPoint = addScaled(centerPosition, normal, -radius);
    const relativeContactPoint = subtract(contactPoint, surface.origin);
    const horizontalOffset = dot(relativeContactPoint, right);
    const verticalOffset = dot(relativeContactPoint, up);
    if (requireSurfaceBounds && (
      Math.abs(horizontalOffset) > surface.width / 2 + radius
      || Math.abs(verticalOffset) > surface.height / 2 + radius
    )) {
      continue;
    }

    return {
      timeSeconds: start.timeSeconds + duration * alpha,
      centerPosition,
      contactPoint,
      incomingVelocity,
      radius,
      surface: cloneSurface(surface)
    };
  }

  return null;
}

/** Finds the first approaching radius-offset plane crossing without tray extent checks. */
export const findPredictedSurfacePlaneCrossing = (
  samples: readonly PredictedTrajectorySample[],
  surface: PredictedSurfaceSnapshot,
  radius: number
): PredictedContact | null => findSurfacePlaneCrossing(samples, surface, radius, false);

/**
 * Finds the descending contact whose contact point can become the centre of a
 * horizontally translated platform. Unlike a crossing against the platform's
 * current infinite plane, the returned point keeps the platform origin's world
 * height. Moving the player so the standard platform origin reaches this point
 * therefore preserves the predicted contact on tilted platforms.
 */
export const findPredictedCenteredPlatformContact = (
  samples: readonly PredictedTrajectorySample[],
  surface: PredictedSurfaceSnapshot,
  radius: number
): PredictedContact | null => {
  if (
    samples.length < 2
    || !isValidSamples(samples)
    || !isValidSurface(surface)
    || !Number.isFinite(radius)
    || radius < 0
  ) {
    return null;
  }

  const normal = normalize(surface.normal);
  const right = normalize(surface.right);
  const up = normalize(surface.up);
  if (
    !normal
    || !right
    || !up
    || normal.y <= Number.EPSILON
    || Math.abs(dot(normal, right)) > SURFACE_BASIS_ORTHOGONALITY_EPSILON
    || Math.abs(dot(normal, up)) > SURFACE_BASIS_ORTHOGONALITY_EPSILON
    || Math.abs(dot(right, up)) > SURFACE_BASIS_ORTHOGONALITY_EPSILON
  ) {
    return null;
  }

  const centerContactHeight = surface.origin.y + normal.y * radius;
  for (let index = 0; index < samples.length - 1; index += 1) {
    const start = samples[index]!;
    const end = samples[index + 1]!;
    const duration = end.timeSeconds - start.timeSeconds;
    if (!Number.isFinite(duration) || duration <= 0) {
      return null;
    }

    const startHeight = start.position.y - centerContactHeight;
    const endHeight = end.position.y - centerContactHeight;
    if (startHeight < 0 || endHeight > 0) {
      continue;
    }

    const alpha = startHeight / (startHeight - endHeight);
    if (!Number.isFinite(alpha) || alpha < 0 || alpha > 1) {
      continue;
    }

    const incomingVelocity = lerp(start.velocity, end.velocity, alpha);
    if (dot(incomingVelocity, normal) >= 0) {
      continue;
    }

    const centerPosition = lerp(start.position, end.position, alpha);
    const contactPoint = addScaled(centerPosition, normal, -radius);
    return {
      timeSeconds: start.timeSeconds + duration * alpha,
      centerPosition,
      contactPoint,
      incomingVelocity,
      radius,
      surface: cloneSurface(surface)
    };
  }

  return null;
};

/** Finds the first approaching crossing that is physically inside the current tray bounds. */
export const findPredictedPlatformContact = (
  samples: readonly PredictedTrajectorySample[],
  surface: PredictedSurfaceSnapshot,
  radius: number
): PredictedContact | null => findSurfacePlaneCrossing(samples, surface, radius, true);
