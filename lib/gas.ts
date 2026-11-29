import { step as stepWorld, type Particle, type Rule, type World } from "./engine";

export const PARTICLE_COUNT = 150;
export const PARTICLE_STEP = 10;
export const MAX_PARTICLES = 600;
export const BOX_WIDTH = 520;
export const BOX_HEIGHT = 360;
export const MIN_PISTON_X = 80;
export const PISTON_STEP = BOX_WIDTH / 10;
export const DT = 1 / 240;
export const DEFAULT_TEMPERATURE = 300;
export const MIN_TEMPERATURE = 100;
export const MAX_TEMPERATURE = 800;
export const PRESSURE_WINDOW_SECONDS = 0.5;
export const DIVIDER_MASS = 800;
export const MIN_CHAMBER_WIDTH = 18;

const MASS = 1;
const RADIUS = 3.5;
const TEMPERATURE_SCALE = 400;
const CUTOFF = 2 * RADIUS + 0.5;
const MIN_DISTANCE = 1e-6;
const MAX_PISTON_SPEED = 300;
const COLLISION_EPSILON = 0.01;
const PRESSURE_SAMPLE_COUNT = 8;
const MAX_GRAPH_SAMPLES = 80;
const DEFAULT_SEED = 0x51f15e;

export type GasGraphSample = {
  pressure: number;
  volume: number;
};

export type GasMode = "single" | "two";
export type ChamberSide = "left" | "right";

export type ChamberGauge = {
  pressure: number;
  windowImpulse: number;
  windowTime: number;
  pressureSamples: number[];
  graphSamples: GasGraphSample[];
};

export type Divider = {
  x: number;
  vx: number;
  mass: number;
};

export type GasSystem = World & {
  seed: number;
  mode: GasMode;
  targetTemperature: number;
  temperature: number;
  pressure: number;
  windowImpulse: number;
  windowTime: number;
  pressureSamples: number[];
  graphSamples: GasGraphSample[];
  gauges: Record<ChamberSide, ChamberGauge>;
  divider: Divider;
  pistonX: number;
  pistonTargetX: number;
  pistonVx: number;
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

function makeGauge(): ChamberGauge {
  return {
    pressure: 0,
    windowImpulse: 0,
    windowTime: 0,
    pressureSamples: [],
    graphSamples: [],
  };
}

function resetGauge(gauge: ChamberGauge): void {
  gauge.pressure = 0;
  gauge.windowImpulse = 0;
  gauge.windowTime = 0;
  gauge.pressureSamples = [];
}

function addGaugeImpulse(gauge: ChamberGauge, impulse: number): void {
  gauge.windowImpulse += impulse;
}

function advanceGauge(gauge: ChamberGauge, dt: number, wallLength: number, volume: number): void {
  gauge.windowTime += dt;
  if (gauge.windowTime + dt / 2 < PRESSURE_WINDOW_SECONDS) return;

  const sample = gauge.windowImpulse / (wallLength * PRESSURE_WINDOW_SECONDS);
  gauge.windowImpulse = 0;
  gauge.windowTime = Math.max(0, gauge.windowTime - PRESSURE_WINDOW_SECONDS);
  gauge.pressureSamples.push(sample);
  if (gauge.pressureSamples.length > PRESSURE_SAMPLE_COUNT) gauge.pressureSamples.shift();
  gauge.pressure =
    gauge.pressureSamples.reduce((sum, value) => sum + value, 0) /
    gauge.pressureSamples.length;
  gauge.graphSamples.push({ pressure: gauge.pressure, volume });
  if (gauge.graphSamples.length > MAX_GRAPH_SAMPLES) gauge.graphSamples.shift();
}

function clampDivider(system: GasSystem): void {
  const maximum = Math.max(MIN_CHAMBER_WIDTH, system.pistonX - MIN_CHAMBER_WIDTH);
  system.divider.x = clamp(system.divider.x, MIN_CHAMBER_WIDTH, maximum);
  if (system.divider.x === MIN_CHAMBER_WIDTH && system.divider.vx < 0) system.divider.vx = 0;
  if (system.divider.x === maximum && system.divider.vx > 0) system.divider.vx = 0;
}

function resizeBuffers(system: GasSystem, count: number): void {
  system.fx = new Float64Array(count);
  system.fy = new Float64Array(count);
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

export function gasVolume(system: GasSystem, side?: ChamberSide): number {
  if (side === "left") return system.divider.x * system.height;
  if (side === "right") return (system.pistonX - system.divider.x) * system.height;
  return system.width * system.height;
}

export function particlesInChamber(system: GasSystem, side: ChamberSide): number {
  let count = 0;
  for (const particle of system.particles) {
    if ((particle.x < system.divider.x) === (side === "left")) count += 1;
  }
  return count;
}

function layoutChamber(system: GasSystem, side: ChamberSide, particles: readonly Particle[]): void {
  const count = particles.length;
  if (count === 0) return;

  const availableWidth =
    side === "left" ? system.divider.x : system.pistonX - system.divider.x;
  const width = Math.max(availableWidth, 2 * RADIUS);
  const maxColumns = Math.max(1, Math.floor(width / (2 * RADIUS)));
  const columns = Math.min(
    maxColumns,
    Math.max(1, Math.ceil(Math.sqrt((count * width) / system.height))),
  );
  const rows = Math.max(1, Math.ceil(count / columns));
  const cellWidth = width / columns;
  const cellHeight = system.height / rows;
  const jitterX = Math.max(0, cellWidth / 2 - RADIUS - 1);
  const jitterY = Math.max(0, cellHeight / 2 - RADIUS - 1);
  const offsetX = side === "left" ? 0 : system.divider.x;

  for (let index = 0; index < count; index += 1) {
    const column = index % columns;
    const row = Math.floor(index / columns);
    particles[index].x = clamp(
      offsetX + (column + 0.5) * cellWidth + (random(system) * 2 - 1) * jitterX,
      offsetX + RADIUS,
      offsetX + width - RADIUS,
    );
    particles[index].y = clamp(
      (row + 0.5) * cellHeight + (random(system) * 2 - 1) * jitterY,
      RADIUS,
      system.height - RADIUS,
    );
  }
}

function distributeParticles(system: GasSystem, leftCount: number): void {
  const left = clamp(Math.round(leftCount), 0, system.particles.length);
  layoutChamber(system, "left", system.particles.slice(0, left));
  layoutChamber(system, "right", system.particles.slice(left));
  removeDrift(system);
  system.temperature = meanTemperature(system);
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
  system.pressure = 0;
  resetGauge(system.gauges.left);
  resetGauge(system.gauges.right);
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
    rightWallVelocity: 0,
    seed: DEFAULT_SEED,
    mode: "single",
    targetTemperature: boundedTemperature,
    temperature: boundedTemperature,
    pressure: 0,
    windowImpulse: 0,
    windowTime: 0,
    pressureSamples: [],
    graphSamples: [],
    gauges: { left: makeGauge(), right: makeGauge() },
    divider: { x: BOX_WIDTH / 2, vx: 0, mass: DIVIDER_MASS },
    pistonX: BOX_WIDTH,
    pistonTargetX: BOX_WIDTH,
    pistonVx: 0,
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

export function setMode(system: GasSystem, mode: GasMode): void {
  if (system.mode === mode) return;

  system.mode = mode;
  system.divider.vx = 0;
  if (mode === "two") {
    system.width = system.pistonX;
    system.divider.x = system.pistonX / 2;
    clampDivider(system);
    distributeParticles(system, system.particles.length);
  } else {
    for (const particle of system.particles) {
      particle.x = clamp(particle.x, particle.radius, system.pistonX - particle.radius);
    }
    system.pistonTargetX = clamp(system.pistonTargetX, MIN_PISTON_X, BOX_WIDTH);
  }

  clearGasGraph(system);
  resetPressure(system);
  system.temperature = meanTemperature(system);
}

export function balanceChambers(system: GasSystem): void {
  if (system.mode !== "two") return;

  system.divider.x = system.pistonX / 2;
  system.divider.vx = 0;
  clampDivider(system);
  distributeParticles(system, Math.floor(system.particles.length / 2));
  clearGasGraph(system);
  resetPressure(system);
}

export function setPistonTarget(system: GasSystem, targetX: number): void {
  const minimum =
    system.mode === "two"
      ? Math.max(MIN_PISTON_X, system.divider.x + MIN_CHAMBER_WIDTH)
      : MIN_PISTON_X;
  system.pistonTargetX = clamp(targetX, minimum, BOX_WIDTH);
}

export function clearGasGraph(system: GasSystem): void {
  system.graphSamples = [];
  system.gauges.left.graphSamples = [];
  system.gauges.right.graphSamples = [];
}

function makeRule(system: GasSystem, previousWidth: number): Rule {
  const pairRule = (a: Particle, b: Particle): { x: number; y: number } => {
    if (system.mode === "two" && (a.x < system.divider.x) !== (b.x < system.divider.x)) {
      return { x: 0, y: 0 };
    }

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
    a.x = clamp(a.x - nx * correctionA, a.radius, Math.max(previousWidth - a.radius, a.radius));
    a.y = clamp(a.y - ny * correctionA, a.radius, BOX_HEIGHT - a.radius);
    b.x = clamp(b.x + nx * correctionB, b.radius, Math.max(previousWidth - b.radius, b.radius));
    b.y = clamp(b.y + ny * correctionB, b.radius, BOX_HEIGHT - b.radius);

    return { x: 0, y: 0 };
  };

  const onWallHit: NonNullable<Rule["onWallHit"]> = (
    world,
    index,
    side,
    incomingVelocity,
    wallVelocity,
  ) => {
    const particle = world.particles[index];
    const impulse = 2 * particle.mass * Math.abs(incomingVelocity - wallVelocity);
    if (system.mode === "two") addGaugeImpulse(system.gauges[side], impulse);
    else system.windowImpulse += impulse;
  };

  pairRule.onWallHit = onWallHit;
  return pairRule;
}

function resolveDividerCollisions(
  system: GasSystem,
  previousX: readonly number[],
  previousDividerX: number,
): { left: number; right: number } {
  const divider = system.divider;
  let leftImpulse = 0;
  let rightImpulse = 0;

  for (let index = 0; index < system.particles.length; index += 1) {
    const particle = system.particles[index];
    const cameFromLeft = previousX[index] < previousDividerX;
    const relative = particle.vx - divider.vx;

    if (cameFromLeft && particle.x + particle.radius > divider.x) {
      if (relative > 0) {
        const impulse =
          ((2 * particle.mass * divider.mass) / (particle.mass + divider.mass)) * relative;
        particle.vx -= impulse / particle.mass;
        divider.vx += impulse / divider.mass;
        leftImpulse += impulse;
      }
      particle.x = divider.x - particle.radius - COLLISION_EPSILON;
    } else if (!cameFromLeft && particle.x - particle.radius < divider.x) {
      if (relative < 0) {
        const impulse =
          ((2 * particle.mass * divider.mass) / (particle.mass + divider.mass)) * relative;
        particle.vx -= impulse / particle.mass;
        divider.vx += impulse / divider.mass;
        rightImpulse -= impulse;
      }
      particle.x = divider.x + particle.radius + COLLISION_EPSILON;
    }
  }

  clampDivider(system);
  return { left: leftImpulse, right: rightImpulse };
}

export function step(system: GasSystem, dt = DT): void {
  const count = system.particles.length;
  if (system.fx.length !== count) resizeBuffers(system, count);

  const previousWidth = system.width;
  const previousDividerX = system.divider.x;
  const pistonTarget =
    system.mode === "two"
      ? Math.min(
          BOX_WIDTH,
          Math.max(system.pistonTargetX, system.divider.x + MIN_CHAMBER_WIDTH),
        )
      : system.pistonTargetX;
  const pistonDelta = clamp(
    pistonTarget - system.pistonX,
    -MAX_PISTON_SPEED * dt,
    MAX_PISTON_SPEED * dt,
  );
  system.pistonVx = pistonDelta / dt;
  system.pistonX += pistonDelta;
  system.width = system.pistonX;
  system.rightWallVelocity = system.pistonVx;

  let previousX: number[] = [];
  if (system.mode === "two") {
    previousX = system.particles.map((particle) => particle.x);
    system.divider.x += system.divider.vx * dt;
    clampDivider(system);
  }

  stepWorld(system, makeRule(system, previousWidth), dt);

  if (system.mode === "two") {
    const impulses = resolveDividerCollisions(system, previousX, previousDividerX);
    addGaugeImpulse(system.gauges.left, impulses.left);
    addGaugeImpulse(system.gauges.right, impulses.right);
    const wallLength = 2 * system.height;
    advanceGauge(system.gauges.left, dt, wallLength, gasVolume(system, "left"));
    advanceGauge(system.gauges.right, dt, wallLength, gasVolume(system, "right"));
  } else {
    system.windowTime += dt;
    if (system.windowTime + dt / 2 >= PRESSURE_WINDOW_SECONDS) {
      const wallLength = 2 * system.height;
      const sample = system.windowImpulse / (wallLength * PRESSURE_WINDOW_SECONDS);
      system.windowImpulse = 0;
      system.windowTime = Math.max(0, system.windowTime - PRESSURE_WINDOW_SECONDS);
      system.pressureSamples.push(sample);
      if (system.pressureSamples.length > PRESSURE_SAMPLE_COUNT) system.pressureSamples.shift();
      system.pressure =
        system.pressureSamples.reduce((sum, value) => sum + value, 0) /
        system.pressureSamples.length;
      system.graphSamples.push({ pressure: system.pressure, volume: gasVolume(system) });
      if (system.graphSamples.length > MAX_GRAPH_SAMPLES) system.graphSamples.shift();
    }
  }

  system.temperature = meanTemperature(system);
}

export function addParticles(system: GasSystem, count: number): number {
  const currentCount = system.particles.length;
  const additions = clamp(Math.round(count), 0, MAX_PARTICLES - currentCount);
  if (additions <= 0) return currentCount;

  const temperature = system.temperature > 0 ? system.temperature : system.targetTemperature;
  for (let index = 0; index < additions; index += 1) {
    let x = 0;
    let y = 0;
    let placed = false;
    let minimumX = RADIUS;
    let maximumX = system.width - RADIUS;

    if (system.mode === "two") {
      const leftCount = particlesInChamber(system, "left");
      const total = system.particles.length;
      const chooseLeft = total === 0 || random(system) < leftCount / total;
      minimumX = chooseLeft ? RADIUS : system.divider.x + RADIUS;
      maximumX = chooseLeft ? system.divider.x - RADIUS : system.width - RADIUS;
    }

    minimumX = Math.min(minimumX, maximumX);
    for (let attempt = 0; attempt < 200 && !placed; attempt += 1) {
      x = minimumX + random(system) * Math.max(0, maximumX - minimumX);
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

export function removeParticles(system: GasSystem, count: number): number {
  const removals = clamp(Math.round(count), 0, system.particles.length);
  if (removals <= 0) return system.particles.length;

  system.particles.length -= removals;
  resizeBuffers(system, system.particles.length);
  system.temperature = meanTemperature(system);
  resetPressure(system);
  return system.particles.length;
}
