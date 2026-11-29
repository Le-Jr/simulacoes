export const GRAVITY = 10;
export const START_HEIGHT = 20;
export const DT = 1 / 120;
export const TRAIL_INTERVAL = 0.1;
export const TRAIL_STEPS = Math.round(TRAIL_INTERVAL / DT);
export const SLOW_TIME_SCALE = 0.25;
export const MAX_FRAME_DELTA = 0.1;
export const MAX_STEPS_PER_FRAME = 30;

export type FallState = {
  time: number;
  velocity: number;
  height: number;
  steps: number;
  running: boolean;
  landed: boolean;
  trail: number[];
};

export function createFallState(): FallState {
  return {
    time: 0,
    velocity: 0,
    height: START_HEIGHT,
    steps: 0,
    running: false,
    landed: false,
    trail: [],
  };
}

export function resetFall(state: FallState): void {
  state.time = 0;
  state.velocity = 0;
  state.height = START_HEIGHT;
  state.steps = 0;
  state.running = false;
  state.landed = false;
  state.trail.length = 0;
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

  state.velocity += GRAVITY * dt;
  state.height -= state.velocity * dt;
  state.time += dt;
  state.steps += 1;

  if (state.height <= 0) {
    state.height = 0;
    state.running = false;
    state.landed = true;
  }

  if (state.steps % TRAIL_STEPS === 0) state.trail.push(state.height);
}

export function distanceFallen(state: FallState): number {
  return START_HEIGHT - state.height;
}
