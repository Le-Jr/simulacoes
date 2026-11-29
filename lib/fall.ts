export const GRAVITY = 10;
export const START_HEIGHT = 20;
export const DT = 1 / 120;
export const TRAIL_INTERVAL = 0.1;
export const TRAIL_STEPS = Math.round(TRAIL_INTERVAL / DT);
export const SLOW_TIME_SCALE = 0.25;
export const MAX_FRAME_DELTA = 0.1;
export const MAX_STEPS_PER_FRAME = 30;
export type DragShape = "sphere" | "feather" | "brick";
export type Planet = "earth" | "moon" | "jupiter";

export const PLANET_GRAVITIES: Record<Planet, number> = {
  earth: 10,
  moon: 1.6,
  jupiter: 25,
};

export const MIN_MASS = 0.1;
export const DEFAULT_MASS = 1;
export const DEFAULT_SHAPE: DragShape = "sphere";

export const DRAG_COEFFICIENTS: Record<DragShape, number> = {
  sphere: 0.05,
  feather: 2,
  brick: 0.01,
};

export type TrailPoint = {
  x: number;
  y: number;
};

export type LandingPoint = {
  x: number;
  y: number;
  time: number;
  vx: number;
  vy: number;
};

export type VelocitySample = {
  time: number;
  speed: number;
};

export type LaunchSetup = {
  height?: number;
  angleDeg?: number;
  speed?: number;
  air?: boolean;
  mass?: number;
  shape?: DragShape;
  gravity?: number;
};

export type FallState = {
  time: number;
  velocity: number;
  height: number;
  steps: number;
  running: boolean;
  landed: boolean;
  trail: number[];
  x: number;
  vx: number;
  vy: number;
  initialHeight: number;
  angleDeg: number;
  speed: number;
  maxHeight: number;
  range: number;
  trailPoints: TrailPoint[];
  landing: LandingPoint | null;
  air: boolean;
  mass: number;
  shape: DragShape;
  gravity: number;
  velocitySamples: VelocitySample[];
};

function launchComponents(angleDeg: number, speed: number): { vx: number; vy: number } {
  const radians = (angleDeg * Math.PI) / 180;
  return {
    vx: speed * Math.cos(radians),
    vy: speed * Math.sin(radians),
  };
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

export function createFallState(setup: LaunchSetup = {}): FallState {
  const initialHeight = setup.height ?? START_HEIGHT;
  const angleDeg = setup.angleDeg ?? 0;
  const speed = setup.speed ?? 0;
  const air = setup.air ?? false;
  const mass = Math.max(MIN_MASS, setup.mass ?? DEFAULT_MASS);
  const shape = setup.shape ?? DEFAULT_SHAPE;
  const gravity = setup.gravity ?? GRAVITY;
  const { vx, vy } = launchComponents(angleDeg, speed);
  const velocity = Math.hypot(vx, vy);

  return {
    time: 0,
    velocity,
    height: initialHeight,
    steps: 0,
    running: false,
    landed: false,
    trail: [],
    x: 0,
    vx,
    vy,
    initialHeight,
    angleDeg,
    speed,
    maxHeight: initialHeight,
    range: 0,
    trailPoints: [{ x: 0, y: initialHeight }],
    landing: null,
    air,
    mass,
    shape,
    gravity,
    velocitySamples: [{ time: 0, speed: velocity }],
  };
}

export function resetFall(state: FallState): void {
  const { vx, vy } = launchComponents(state.angleDeg, state.speed);
  const velocity = Math.hypot(vx, vy);

  state.time = 0;
  state.velocity = velocity;
  state.height = state.initialHeight;
  state.steps = 0;
  state.running = false;
  state.landed = false;
  state.trail.length = 0;
  state.x = 0;
  state.vx = vx;
  state.vy = vy;
  state.maxHeight = state.initialHeight;
  state.range = 0;
  state.landing = null;
  state.trailPoints.length = 0;
  state.trailPoints.push({ x: 0, y: state.initialHeight });
  state.velocitySamples.length = 0;
  state.velocitySamples.push({ time: 0, speed: velocity });
}

export function configureLaunch(state: FallState, angleDeg: number, speed: number): void {
  state.angleDeg = angleDeg;
  state.speed = speed;
  resetFall(state);
}

export function configureAir(
  state: FallState,
  air: boolean,
  mass: number,
  shape: DragShape,
): void {
  state.air = air;
  state.mass = Math.max(MIN_MASS, mass);
  state.shape = shape;
  resetFall(state);
}

export function configurePlanet(state: FallState, gravity: number): void {
  state.gravity = gravity;
  resetFall(state);
}

export function dropFall(state: FallState): void {
  if (state.running || state.landed) return;
  if (state.time === 0) state.trail.push(state.height);
  state.running = true;
}

export function togglePauseFall(state: FallState): void {
  if (state.landed) return;
  if (state.running) {
    state.running = false;
  } else if (state.time > 0) {
    state.running = true;
  } else {
    dropFall(state);
  }
}

export function stepFall(state: FallState, dt = DT): void {
  if (!state.running || state.landed) return;

  const previousX = state.x;
  const previousY = state.height;
  const previousTime = state.time;

  if (state.air) {
    const speed = Math.hypot(state.vx, state.vy);
    const drag = (DRAG_COEFFICIENTS[state.shape] * speed) / state.mass;
    state.vx -= drag * state.vx * dt;
    state.vy -= (state.gravity + drag * state.vy) * dt;
  } else {
    state.vy -= state.gravity * dt;
  }
  state.x += state.vx * dt;
  state.height += state.vy * dt;
  state.time += dt;
  state.steps += 1;
  state.velocity = Math.hypot(state.vx, state.vy);
  state.maxHeight = Math.max(state.maxHeight, state.height);

  if (state.height <= 0) {
    const heightAfterStep = state.height;
    const fraction =
      previousY === heightAfterStep
        ? 1
        : clamp(previousY / (previousY - heightAfterStep), 0, 1);
    const landingX = previousX + (state.x - previousX) * fraction;
    const landingTime = previousTime + fraction * dt;

    state.height = 0;
    state.x = landingX;
    state.landing = {
      x: landingX,
      y: 0,
      time: landingTime,
      vx: state.vx,
      vy: state.vy,
    };
    state.range = landingX;
    state.running = false;
    state.landed = true;
    state.velocitySamples.push({ time: landingTime, speed: state.velocity });
  }

  if (state.steps % TRAIL_STEPS === 0) {
    state.trail.push(state.height);
    state.trailPoints.push({ x: state.x, y: state.height });
    if (!state.landed) {
      state.velocitySamples.push({ time: state.time, speed: state.velocity });
    }
  }
}

export function distanceFallen(state: FallState): number {
  return state.initialHeight - state.height;
}
