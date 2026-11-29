import { step as stepWorld, type Particle, type Rule, type World } from "./engine";

export const PARTICLE_COUNT = 150;
export const MAX_PARTICLES = 600;
export const BOX_WIDTH = 520;
export const BOX_HEIGHT = 360;
export const DT = 1 / 240;
export const DEFAULT_TEMPERATURE = 300;
export const MIN_TEMPERATURE = 100;
export const MAX_TEMPERATURE = 800;
export const PRESSURE_WINDOW_SECONDS = 0.5;

const MASS = 1;
const RADIUS = 3.5;
const TEMPERATURE_SCALE = 400;
const CUTOFF = 2 * RADIUS + 0.5;
const MIN_DISTANCE = 1e-6;
const HIT_MARGIN = 1;
const PRESSURE_SAMPLE_COUNT = 4;
const DEFAULT_SEED = 0x51f15e;

export type GasSystem = World & {
  seed: number;
  targetTemperature: number;
  temperature: number;
  pressure: number;
  windowImpulse: number;
  windowTime: number;
  pressureSamples: number[];
  warmupSamples: number;
  previousX: Float64Array;
  previousY: Float64Array;
  previousVx: Float64Array;
  previousVy: Float64Array;
};

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

function random(system: GasSystem): number {
  system.seed = (system.seed + 0x6d2b79f5) | 0;
  let value = system.seed;
  value = Math.imul(value ^ (value >>> 15), value | 1);
  value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
  return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
}

function resizeBuffers(system: GasSystem, count: number): void {
  system.fx = new Float64Array(count);
  system.fy = new Float64Array(count);
  system.previousX = new Float64Array(count);
  system.previousY = new Float64Array(count);
  system.previousVx = new Float64Array(count);
  system.previousVy = new Float64Array(count);
}

function setParticleVelocity(system: GasSystem, particle: Particle, temperature: number): void {
  const angle = random(system) * Math.PI * 2;
  const speed = Math.sqrt((2 * TEMPERATURE_SCALE * temperature) / particle.mass);
  particle.vx = Math.cos(angle) * speed;
  particle.vy = Math.sin(angle) * speed;
}

function removeDrift(system: GasSystem): void {
  const count = system.particles.length;
  if (count === 0) return;

  let meanVx = 0;
  let meanVy = 0;
  for (const particle of system.particles) {
    meanVx += particle.vx;
    meanVy += particle.vy;
  }
  meanVx /= count;
  meanVy /= count;
  for (const particle of system.particles) {
    particle.vx -= meanVx;
    particle.vy -= meanVy;
  }
}

export function meanTemperature(system: GasSystem): number {
  const count = system.particles.length;
  if (count === 0) return 0;

  let energy = 0;
  for (const particle of system.particles) {
    energy += 0.5 * particle.mass * (particle.vx * particle.vx + particle.vy * particle.vy);
  }
  return energy / count / TEMPERATURE_SCALE;
}

function rescaleToTemperature(system: GasSystem, temperature: number): void {
  const current = meanTemperature(system);
  if (current <= 0) {
    for (const particle of system.particles) setParticleVelocity(system, particle, temperature);
    removeDrift(system);
    return;
  }

  const factor = Math.sqrt(temperature / current);
  for (const particle of system.particles) {
    particle.vx *= factor;
    particle.vy *= factor;
  }
}

function resetPressure(system: GasSystem): void {
  system.windowImpulse = 0;
  system.windowTime = 0;
  system.pressureSamples = [];
  system.warmupSamples = 2;
}

export function createGasSystem(
  count = PARTICLE_COUNT,
  temperature = DEFAULT_TEMPERATURE,
): GasSystem {
  const boundedCount = clamp(Math.round(count), 0, MAX_PARTICLES);
  const boundedTemperature = clamp(temperature, MIN_TEMPERATURE, MAX_TEMPERATURE);
  const system: GasSystem = {
    particles: [],
    width: BOX_WIDTH,
    height: BOX_HEIGHT,
    fx: new Float64Array(boundedCount),
    fy: new Float64Array(boundedCount),
    cutoff: CUTOFF,
    seed: DEFAULT_SEED,
    targetTemperature: boundedTemperature,
    temperature: boundedTemperature,
    pressure: 0,
    windowImpulse: 0,
    windowTime: 0,
    pressureSamples: [],
    warmupSamples: 0,
    previousX: new Float64Array(boundedCount),
    previousY: new Float64Array(boundedCount),
    previousVx: new Float64Array(boundedCount),
    previousVy: new Float64Array(boundedCount),
  };

  const columns = Math.max(1, Math.ceil(Math.sqrt((boundedCount * BOX_WIDTH) / BOX_HEIGHT)));
  const rows = Math.max(1, Math.ceil(boundedCount / columns));
  const cellWidth = BOX_WIDTH / columns;
  const cellHeight = BOX_HEIGHT / rows;
  const jitterX = Math.max(0, cellWidth / 2 - RADIUS - 1);
  const jitterY = Math.max(0, cellHeight / 2 - RADIUS - 1);

  for (let index = 0; index < boundedCount; index += 1) {
    const column = index % columns;
    const row = Math.floor(index / columns);
    system.particles.push({
      x: (column + 0.5) * cellWidth + (random(system) * 2 - 1) * jitterX,
      y: (row + 0.5) * cellHeight + (random(system) * 2 - 1) * jitterY,
      vx: 0,
      vy: 0,
      mass: MASS,
      radius: RADIUS,
    });
  }

  for (const particle of system.particles) setParticleVelocity(system, particle, boundedTemperature);
  removeDrift(system);
  rescaleToTemperature(system, boundedTemperature);
  system.temperature = meanTemperature(system);
  return system;
}

export function setTemperature(system: GasSystem, temperature: number): void {
  const next = clamp(temperature, MIN_TEMPERATURE, MAX_TEMPERATURE);
  rescaleToTemperature(system, next);
  system.targetTemperature = next;
  system.temperature = meanTemperature(system);
  resetPressure(system);
}

function makeRule(): Rule {
  const pairRule = (a: Particle, b: Particle): { x: number; y: number } => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const distanceSquared = dx * dx + dy * dy;
    const minimumDistance = a.radius + b.radius;
    if (distanceSquared >= minimumDistance * minimumDistance) return { x: 0, y: 0 };

    const distance = Math.max(Math.sqrt(distanceSquared), MIN_DISTANCE);
    const nx = dx / distance;
    const ny = dy / distance;
    const approach = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
    const inverseMassA = 1 / a.mass;
    const inverseMassB = 1 / b.mass;
    const inverseMassSum = inverseMassA + inverseMassB;

    if (approach > 0) {
      const impulse = (2 * approach) / inverseMassSum;
      a.vx -= (impulse * inverseMassA) * nx;
      a.vy -= (impulse * inverseMassA) * ny;
      b.vx += (impulse * inverseMassB) * nx;
      b.vy += (impulse * inverseMassB) * ny;
    }

    const overlap = minimumDistance - distance;
    const correctionA = overlap * (inverseMassA / inverseMassSum);
    const correctionB = overlap * (inverseMassB / inverseMassSum);
    a.x = clamp(a.x - nx * correctionA, a.radius, BOX_WIDTH - a.radius);
    a.y = clamp(a.y - ny * correctionA, a.radius, BOX_HEIGHT - a.radius);
    b.x = clamp(b.x + nx * correctionB, b.radius, BOX_WIDTH - b.radius);
    b.y = clamp(b.y + ny * correctionB, b.radius, BOX_HEIGHT - b.radius);

    return { x: 0, y: 0 };
  };

  return pairRule;
}

export function step(system: GasSystem, dt = DT): void {
  const count = system.particles.length;
  if (system.previousX.length !== count) resizeBuffers(system, count);

  for (let index = 0; index < count; index += 1) {
    const particle = system.particles[index];
    system.previousX[index] = particle.x;
    system.previousY[index] = particle.y;
    system.previousVx[index] = particle.vx;
    system.previousVy[index] = particle.vy;
  }

  stepWorld(system, makeRule(), dt);

  let hitImpulse = 0;
  for (let index = 0; index < count; index += 1) {
    const particle = system.particles[index];
    const previousVx = system.previousVx[index];
    const previousVy = system.previousVy[index];
    const minX = particle.radius;
    const maxX = system.width - particle.radius;
    const minY = particle.radius;
    const maxY = system.height - particle.radius;

    if (
      previousVx < 0 &&
      particle.vx > 0 &&
      particle.x < minX + particle.radius + HIT_MARGIN
    ) {
      hitImpulse += 2 * particle.mass * Math.abs(particle.vx);
    } else if (
      previousVx > 0 &&
      particle.vx < 0 &&
      particle.x > maxX - particle.radius - HIT_MARGIN
    ) {
      hitImpulse += 2 * particle.mass * Math.abs(particle.vx);
    }

    if (
      previousVy < 0 &&
      particle.vy > 0 &&
      particle.y < minY + particle.radius + HIT_MARGIN
    ) {
      hitImpulse += 2 * particle.mass * Math.abs(particle.vy);
    } else if (
      previousVy > 0 &&
      particle.vy < 0 &&
      particle.y > maxY - particle.radius - HIT_MARGIN
    ) {
      hitImpulse += 2 * particle.mass * Math.abs(particle.vy);
    }
  }

  system.windowImpulse += hitImpulse;
  system.windowTime += dt;
  if (system.windowTime >= PRESSURE_WINDOW_SECONDS) {
    const perimeter = 2 * (system.width + system.height);
    const sample = system.windowImpulse / (perimeter * system.windowTime);
    system.windowImpulse = 0;
    system.windowTime = 0;

    if (system.warmupSamples > 0) {
      system.warmupSamples -= 1;
    } else {
      system.pressureSamples.push(sample);
      if (system.pressureSamples.length > PRESSURE_SAMPLE_COUNT) system.pressureSamples.shift();
      system.pressure =
        system.pressureSamples.reduce((sum, value) => sum + value, 0) /
        system.pressureSamples.length;
    }
  }

  system.temperature = meanTemperature(system);
}

export function duplicateParticles(system: GasSystem): number {
  const currentCount = system.particles.length;
  const additions = Math.min(currentCount, MAX_PARTICLES - currentCount);
  if (additions <= 0) return currentCount;

  const temperature = system.temperature > 0 ? system.temperature : system.targetTemperature;
  for (let index = 0; index < additions; index += 1) {
    let x = 0;
    let y = 0;
    let placed = false;

    for (let attempt = 0; attempt < 200 && !placed; attempt += 1) {
      x = RADIUS + random(system) * (system.width - 2 * RADIUS);
      y = RADIUS + random(system) * (system.height - 2 * RADIUS);
      placed = system.particles.every(
        (other) => Math.hypot(other.x - x, other.y - y) >= 2 * RADIUS + 0.25,
      );
    }

    const particle: Particle = {
      x,
      y,
      vx: 0,
      vy: 0,
      mass: MASS,
      radius: RADIUS,
    };
    setParticleVelocity(system, particle, temperature);
    system.particles.push(particle);
  }

  removeDrift(system);
  rescaleToTemperature(system, temperature);
  resizeBuffers(system, system.particles.length);
  system.targetTemperature = temperature;
  system.temperature = meanTemperature(system);
  resetPressure(system);
  return system.particles.length;
}
