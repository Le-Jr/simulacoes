export type Vec3 = {
  x: number;
  y: number;
  z: number;
};

export type Bounds3 = {
  min: Vec3;
  max: Vec3;
};

export type TrajectoryPoint = {
  x: number;
  y: number;
  z?: number;
};

const EMPTY_BOUNDS: Bounds3 = {
  min: { x: 0, y: 0, z: 0 },
  max: { x: 0, y: 0, z: 0 },
};

function includePoint(bounds: Bounds3, point: TrajectoryPoint): void {
  const z = point.z ?? 0;
  if (point.x < bounds.min.x) bounds.min.x = point.x;
  if (point.y < bounds.min.y) bounds.min.y = point.y;
  if (z < bounds.min.z) bounds.min.z = z;
  if (point.x > bounds.max.x) bounds.max.x = point.x;
  if (point.y > bounds.max.y) bounds.max.y = point.y;
  if (z > bounds.max.z) bounds.max.z = z;
}

export function trajectoryBounds(
  points: TrajectoryPoint[],
  landing?: TrajectoryPoint | null,
): Bounds3 {
  const first = points[0] ?? landing ?? null;
  if (!first) {
    return {
      min: { ...EMPTY_BOUNDS.min },
      max: { ...EMPTY_BOUNDS.max },
    };
  }

  const z = first.z ?? 0;
  const bounds: Bounds3 = {
    min: { x: first.x, y: first.y, z },
    max: { x: first.x, y: first.y, z },
  };

  for (let index = 1; index < points.length; index += 1) {
    includePoint(bounds, points[index]);
  }

  if (landing) includePoint(bounds, landing);

  return bounds;
}

export function fitDistance(
  bounds: Bounds3,
  fovDeg: number,
  aspect: number,
): number {
  const sizeX = bounds.max.x - bounds.min.x;
  const sizeY = bounds.max.y - bounds.min.y;
  const sizeZ = bounds.max.z - bounds.min.z;
  const radius = Math.hypot(sizeX, sizeY, sizeZ) / 2;
  const safeAspect = Math.max(aspect, 0.01);
  const verticalFov = (Math.max(fovDeg, 1) * Math.PI) / 180;
  const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * safeAspect);
  const verticalDistance = radius / Math.sin(verticalFov / 2);
  const horizontalDistance = radius / Math.sin(Math.max(horizontalFov / 2, 0.01));
  const distance = Math.max(verticalDistance, horizontalDistance);

  if (!Number.isFinite(distance) || distance <= 0) return 10;
  return distance * 1.15;
}
