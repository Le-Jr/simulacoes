import { step as stepWorld, type Pair, type Particle, type Rule, type World } from "./engine";

export const BALL_COUNT = 60;
export const HIGHLIGHT_INDEX = 30;
export const DT = 1 / 240;
export const WORLD_WIDTH = 720;
export const WORLD_HEIGHT = 220;
export const BALL_RADIUS = 4;
export const SPACING = 10;
export const STIFFNESS = 900;
export const PARTICLE_MASS = 1;
export const FREQUENCY_MIN = 0.6;
export const FREQUENCY_MAX = 2.6;
export const AMPLITUDE_MIN = 0.5;
export const AMPLITUDE_MAX = 4;
export const DEFAULT_FREQUENCY = 1.2;
export const DEFAULT_AMPLITUDE = 3;

const LEFT_MARGIN = 45;
const TAU = Math.PI * 2;
const MEDIUM_DAMPING = 0.45;
const ABSORBING_DAMPING = Math.sqrt(STIFFNESS * PARTICLE_MASS);

export type EndType = "fixed" | "free" | "absorbing";
export type SourceMode = "idle" | "continuous" | "pulse";

export type WaveSystem = World & {
  pairs: Pair[];
  restX: Float64Array;
  rule: Rule;
  time: number;
  sourceMode: SourceMode;
  endType: EndType;
  frequency: number;
  amplitude: number;
  continuousStart: number;
  pulseStart: number;
  sourceDisplacement: number;
};

function makeRule(system: WaveSystem): Rule {
  const rule: Rule = (a: Particle, b: Particle) => ({
    x: STIFFNESS * (b.x - a.x - SPACING),
    y: 0,
  });

  rule.afterForces = (world: World) => {
    world.particles.forEach((particle, index) => {
      if (!Number.isFinite(particle.mass)) return;
      world.fx[index] -= MEDIUM_DAMPING * particle.mass * particle.vx;
      world.fy[index] -= MEDIUM_DAMPING * particle.mass * particle.vy;
    });

    if (system.endType !== "absorbing") return;

    const last = world.particles.length - 1;
    const particle = world.particles[last];
    if (!Number.isFinite(particle.mass)) return;

    world.fx[last] -= ABSORBING_DAMPING * particle.vx;
    world.fy[last] -= ABSORBING_DAMPING * particle.vy;
  };

  return rule;
}

export function createWaveSystem(
  frequency = DEFAULT_FREQUENCY,
  amplitude = DEFAULT_AMPLITUDE,
  endType: EndType = "absorbing",
): WaveSystem {
  const restX = Float64Array.from(
    { length: BALL_COUNT },
    (_, index) => LEFT_MARGIN + index * SPACING,
  );
  const particles: Particle[] = Array.from({ length: BALL_COUNT }, (_, index) => ({
    x: restX[index],
    y: WORLD_HEIGHT / 2,
    vx: 0,
    vy: 0,
    mass: PARTICLE_MASS,
    radius: BALL_RADIUS,
  }));
  const pairs: Pair[] = Array.from({ length: BALL_COUNT - 1 }, (_, index) => [index, index + 1]);

  const system: WaveSystem = {
    particles,
    width: WORLD_WIDTH,
    height: WORLD_HEIGHT,
    fx: new Float64Array(BALL_COUNT),
    fy: new Float64Array(BALL_COUNT),
    cutoff: SPACING * 2,
    pairs,
    restX,
    rule: () => ({ x: 0, y: 0 }),
    time: 0,
    sourceMode: "continuous",
    endType,
    frequency,
    amplitude,
    continuousStart: 0,
    pulseStart: 0,
    sourceDisplacement: 0,
  };

  system.rule = makeRule(system);
  setEndType(system, endType);
  return system;
}

export function setEndType(system: WaveSystem, endType: EndType): void {
  system.endType = endType;
  const last = system.particles[BALL_COUNT - 1];
  last.mass = endType === "fixed" ? Infinity : PARTICLE_MASS;

  if (endType === "fixed") {
    last.x = system.restX[BALL_COUNT - 1];
    last.y = WORLD_HEIGHT / 2;
    last.vx = 0;
    last.vy = 0;
  }
}

export function setFrequency(system: WaveSystem, frequency: number): void {
  system.frequency = Math.max(FREQUENCY_MIN, Math.min(FREQUENCY_MAX, frequency));
}

export function setAmplitude(system: WaveSystem, amplitude: number): void {
  system.amplitude = Math.max(AMPLITUDE_MIN, Math.min(AMPLITUDE_MAX, amplitude));
}

export function resetWaves(system: WaveSystem): void {
  system.particles.forEach((particle, index) => {
    particle.x = system.restX[index];
    particle.y = WORLD_HEIGHT / 2;
    particle.vx = 0;
    particle.vy = 0;
  });
  system.fx.fill(0);
  system.fy.fill(0);
  system.time = 0;
  system.continuousStart = 0;
  system.pulseStart = 0;
  system.sourceDisplacement = 0;
  system.sourceMode = "idle";
}

export function startPulse(system: WaveSystem): void {
  resetWaves(system);
  system.sourceMode = "pulse";
  system.pulseStart = 0;
}

export function setContinuous(system: WaveSystem, enabled: boolean): void {
  if (!enabled) {
    system.sourceMode = "idle";
    return;
  }

  resetWaves(system);
  system.sourceMode = "continuous";
  system.continuousStart = 0;
}

export function pulseElapsed(system: WaveSystem): number {
  if (system.sourceMode !== "pulse") return 0;
  return Math.max(0, system.time - system.pulseStart);
}

export function isPulseActive(system: WaveSystem): boolean {
  return system.sourceMode === "pulse" && pulseElapsed(system) <= 1 / system.frequency;
}

function sourceDisplacement(system: WaveSystem): number {
  if (system.sourceMode === "continuous") {
    return system.amplitude * Math.sin(TAU * system.frequency * (system.time - system.continuousStart));
  }

  if (system.sourceMode === "pulse") {
    const elapsed = system.time - system.pulseStart;
    if (elapsed < 0 || elapsed > 1 / system.frequency) return 0;
    return system.amplitude * Math.sin(TAU * system.frequency * elapsed);
  }

  return 0;
}

function applyKinematics(system: WaveSystem, displacement: number): void {
  const source = system.particles[0];
  source.x = system.restX[0] + displacement;
  source.y = WORLD_HEIGHT / 2;
  source.vx = 0;
  source.vy = 0;

  if (system.endType === "fixed") {
    const last = system.particles[BALL_COUNT - 1];
    last.x = system.restX[BALL_COUNT - 1];
    last.y = WORLD_HEIGHT / 2;
    last.vx = 0;
    last.vy = 0;
  }
}

export function stepWave(system: WaveSystem, dt = DT): void {
  system.time += dt;
  const displacement = sourceDisplacement(system);
  system.sourceDisplacement = displacement;
  applyKinematics(system, displacement);
  stepWorld(system, system.rule, dt, system.pairs);
  applyKinematics(system, displacement);
}

export function displacementAt(system: WaveSystem, index: number): number {
  return system.particles[index].x - system.restX[index];
}

export function pulseFrontIndex(system: WaveSystem, threshold = 0.05): number {
  let front = 0;
  for (let index = 1; index < BALL_COUNT; index += 1) {
    if (Math.abs(displacementAt(system, index)) > threshold) front = index;
  }
  return front;
}

export function estimateWavelength(system: WaveSystem, from = 5, to = 50): number {
  const crossings: number[] = [];

  for (let index = from + 1; index <= to; index += 1) {
    const previous = displacementAt(system, index - 1);
    const current = displacementAt(system, index);
    if (previous <= 0 && current > 0) {
      const amount = previous === current ? 0 : -previous / (current - previous);
      crossings.push(system.restX[index - 1] + amount * SPACING);
    }
  }

  if (crossings.length < 2) return 0;

  let total = 0;
  for (let index = 1; index < crossings.length; index += 1) {
    total += crossings[index] - crossings[index - 1];
  }
  return total / (crossings.length - 1);
}
