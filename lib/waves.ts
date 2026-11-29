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
export const SPRING_COUNT = BALL_COUNT - 1;
export const FREQUENCY_MIN = 0.6;
export const FREQUENCY_MAX = 2.6;
export const AMPLITUDE_MIN = 0.5;
export const AMPLITUDE_MAX = 4;
export const DEFAULT_FREQUENCY = 1.2;
export const DEFAULT_AMPLITUDE = 3;

export type Medium = "air" | "water" | "steel";

export const DEFAULT_MEDIUM: Medium = "air";
export const DEFAULT_TEMPERATURE_C = 20;
export const AIR_TEMPERATURE_MIN_C = -20;
export const AIR_TEMPERATURE_MAX_C = 50;
export const MEDIUM_STIFFNESS: Record<Medium, number> = {
  air: STIFFNESS,
  water: STIFFNESS * 4,
  steel: STIFFNESS * 16,
};
export const MEDIUM_MASS: Record<Medium, number> = {
  air: PARTICLE_MASS,
  water: PARTICLE_MASS,
  steel: PARTICLE_MASS / 2,
};
export const PULSE_TARGET_INDEX = BALL_COUNT - 4;

const LEFT_MARGIN = 45;
const TAU = Math.PI * 2;
const MEDIUM_DAMPING = 0.45;
const KELVIN_OFFSET = 273.15;
const PULSE_THRESHOLD = 0.02;

export type EndType = "fixed" | "free" | "absorbing";
export type SourceMode = "idle" | "continuous" | "pulse";

export type WaveSystem = World & {
  pairs: Pair[];
  springRemoved: Uint8Array;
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
  medium: Medium;
  temperatureC: number;
  stiffness: number;
  particleMass: number;
  sourceIndex: number;
  pulseCrossingTime: number | null;
};

function makeRule(system: WaveSystem): Rule {
  const rule: Rule = (a: Particle, b: Particle) => ({
    x: system.stiffness * (b.x - a.x - SPACING),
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

    const damping = Math.sqrt(system.stiffness * system.particleMass);
    world.fx[last] -= damping * particle.vx;
    world.fy[last] -= damping * particle.vy;
  };

  return rule;
}

function bound(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

function rebuildPairs(system: WaveSystem): void {
  const pairs: Pair[] = [];
  for (let index = 0; index < SPRING_COUNT; index += 1) {
    if (system.springRemoved[index] === 0) pairs.push([index, index + 1]);
  }
  system.pairs = pairs;
}

function massForMedium(medium: Medium, temperatureC: number): number {
  if (medium !== "air") return MEDIUM_MASS[medium];
  const temperatureK = Math.max(1, temperatureC + KELVIN_OFFSET);
  return MEDIUM_MASS.air * ((DEFAULT_TEMPERATURE_C + KELVIN_OFFSET) / temperatureK);
}

function sourceIndexFor(endType: EndType): number {
  return endType === "fixed" ? 1 : 0;
}

export function createWaveSystem(
  frequency = DEFAULT_FREQUENCY,
  amplitude = DEFAULT_AMPLITUDE,
  endType: EndType = "absorbing",
  medium: Medium = DEFAULT_MEDIUM,
  temperatureC = DEFAULT_TEMPERATURE_C,
): WaveSystem {
  const boundedTemperature = bound(
    temperatureC,
    AIR_TEMPERATURE_MIN_C,
    AIR_TEMPERATURE_MAX_C,
  );
  const particleMass = massForMedium(medium, boundedTemperature);
  const restX = Float64Array.from(
    { length: BALL_COUNT },
    (_, index) => LEFT_MARGIN + index * SPACING,
  );
  const particles: Particle[] = Array.from({ length: BALL_COUNT }, (_, index) => ({
    x: restX[index],
    y: WORLD_HEIGHT / 2,
    vx: 0,
    vy: 0,
    mass: particleMass,
    radius: BALL_RADIUS,
  }));

  const system: WaveSystem = {
    particles,
    width: WORLD_WIDTH,
    height: WORLD_HEIGHT,
    fx: new Float64Array(BALL_COUNT),
    fy: new Float64Array(BALL_COUNT),
    cutoff: SPACING * 2,
    pairs: [],
    springRemoved: new Uint8Array(SPRING_COUNT),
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
    medium,
    temperatureC: boundedTemperature,
    stiffness: MEDIUM_STIFFNESS[medium],
    particleMass,
    sourceIndex: sourceIndexFor(endType),
    pulseCrossingTime: null,
  };

  system.rule = makeRule(system);
  rebuildPairs(system);
  setEndType(system, endType);
  return system;
}

export function setEndType(system: WaveSystem, endType: EndType): void {
  system.endType = endType;
  system.sourceIndex = sourceIndexFor(endType);

  const first = system.particles[0];
  first.mass = endType === "fixed" ? Infinity : system.particleMass;
  const last = system.particles[BALL_COUNT - 1];
  last.mass = endType === "fixed" ? Infinity : system.particleMass;

  if (endType === "fixed") {
    for (const index of [0, BALL_COUNT - 1]) {
      const particle = system.particles[index];
      particle.x = system.restX[index];
      particle.y = WORLD_HEIGHT / 2;
      particle.vx = 0;
      particle.vy = 0;
    }
  }
}

export function setMedium(
  system: WaveSystem,
  medium: Medium,
  temperatureC = system.temperatureC,
): void {
  system.medium = medium;
  system.temperatureC = bound(temperatureC, AIR_TEMPERATURE_MIN_C, AIR_TEMPERATURE_MAX_C);
  system.stiffness = MEDIUM_STIFFNESS[medium];
  system.particleMass = massForMedium(medium, system.temperatureC);
  system.particles.forEach((particle) => {
    particle.mass = system.particleMass;
  });
  setEndType(system, system.endType);
}

export function setAirTemperature(system: WaveSystem, temperatureC: number): void {
  setMedium(system, system.medium, temperatureC);
}

export function resonanceFrequency(system: WaveSystem, mode: number): number {
  const segments = system.endType === "fixed" ? BALL_COUNT - 2 : BALL_COUNT - 1;
  if (!Number.isInteger(mode) || mode < 1 || mode >= segments) return 0;
  const waveNumber = (mode * Math.PI) / (2 * segments);
  return (Math.sqrt(system.stiffness / system.particleMass) / Math.PI) * Math.sin(waveNumber);
}

export function setFrequency(system: WaveSystem, frequency: number): void {
  system.frequency = Math.max(FREQUENCY_MIN, Math.min(FREQUENCY_MAX, frequency));
}

export function setAmplitude(system: WaveSystem, amplitude: number): void {
  system.amplitude = Math.max(AMPLITUDE_MIN, Math.min(AMPLITUDE_MAX, amplitude));
}

export function eraseSprings(system: WaveSystem, from: number, to: number): void {
  const start = Math.max(0, Math.min(from, to));
  const end = Math.min(SPRING_COUNT - 1, Math.max(from, to));
  let changed = false;
  for (let index = start; index <= end; index += 1) {
    if (system.springRemoved[index] === 0) {
      system.springRemoved[index] = 1;
      changed = true;
    }
  }
  if (changed) rebuildPairs(system);
}

export function isSpringRemoved(system: WaveSystem, index: number): boolean {
  return system.springRemoved[index] === 1;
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
  system.springRemoved.fill(0);
  rebuildPairs(system);
  system.time = 0;
  system.continuousStart = 0;
  system.pulseStart = 0;
  system.sourceDisplacement = 0;
  system.pulseCrossingTime = null;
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

export function pulseCrossingElapsed(system: WaveSystem): number | null {
  return system.pulseCrossingTime;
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
  const source = system.particles[system.sourceIndex];
  source.x = system.restX[system.sourceIndex] + displacement;
  source.y = WORLD_HEIGHT / 2;
  source.vx = 0;
  source.vy = 0;

  if (system.endType === "fixed") {
    for (const index of [0, BALL_COUNT - 1]) {
      const particle = system.particles[index];
      particle.x = system.restX[index];
      particle.y = WORLD_HEIGHT / 2;
      particle.vx = 0;
      particle.vy = 0;
    }
  }
}

export function stepWave(system: WaveSystem, dt = DT): void {
  system.time += dt;
  const displacement = sourceDisplacement(system);
  system.sourceDisplacement = displacement;
  applyKinematics(system, displacement);
  stepWorld(system, system.rule, dt, system.pairs);
  applyKinematics(system, displacement);

  if (
    system.sourceMode === "pulse" &&
    system.pulseCrossingTime === null &&
    pulseFrontIndex(system, PULSE_THRESHOLD) >= PULSE_TARGET_INDEX
  ) {
    system.pulseCrossingTime = pulseElapsed(system);
  }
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
