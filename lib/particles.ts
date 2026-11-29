import { compact, step as stepWorld } from "./engine";
import type { Pair, PairForce, Particle, Rule, World } from "./engine";

export type { Particle } from "@/lib/engine";

export type Mode = "off" | "heat" | "cool" | "fastCool";

export type System = {
  particles: Particle[];
  width: number;
  height: number;
  sigma: number;
  attraction: number;
  cutoff: number;
  cellWidth: number;
  cellHeight: number;
  cellsX: number;
  cellsY: number;
  grid: number[][];
  fx: Float64Array;
  fy: Float64Array;
  closeNeighborCounts: Uint8Array;
  vapor: Uint8Array;
  previousVapor: Uint8Array;
  giantIndex: number;
  vaporCount: number;
  evaporated: number;
  removedByWind: number;
  energySupplied: number;
  random: () => number;
};

export const PARTICLE_COUNT = 200;
export const BOX_WIDTH = 16.4;
export const BOX_HEIGHT = 22;
export const DT = 0.004;
export const HEAT_PER_TIME = 0.15;
export const COOL_PER_TIME = 0.06;
export const FAST_COOL_PER_TIME = 2;
export const MIN_TEMPERATURE = 0.01;
export const TEMP_SCALE = 2;
export const MIN_ATTRACTION = 0.6;
export const MAX_ATTRACTION = 1.5;
export const ATTRACTION_STEP = 0.05;
export const GIANT_RADIUS_FACTOR = 8;
export const GIANT_MASS_FACTOR = 50;

const SIGMA = 1;
const EPSILON = 0.25;
const CUTOFF_FACTOR = 2.5;
const MIN_DISTANCE_FACTOR = 0.9;
const VAPOR_NEIGHBOR_RADIUS_FACTOR = 1.2;
const VAPOR_SURFACE_OFFSET = 1.5;
const INITIAL_FILL_FRACTION = 0.68;
const INITIAL_SEPARATION_FACTOR = 0.8;
const PLACEMENT_ATTEMPTS = 240;
const WALL_PADDING = 0.6;
const INITIAL_TEMPERATURE = 0.9;
const GIANT_Y_FACTOR = 0.42;
const GIANT_WALL_PADDING = 1.5;
const LATENT_HEAT = 0.02;

function ljPotential(r: number, sigma: number, attraction: number): number {
  const sr2 = (sigma * sigma) / (r * r);
  const sr6 = sr2 * sr2 * sr2;
  return 4 * EPSILON * (sr6 * sr6 - attraction * sr6);
}

function ljForce(r: number, sigma: number, attraction: number): number {
  const sr2 = (sigma * sigma) / (r * r);
  const sr6 = sr2 * sr2 * sr2;
  return ((24 * EPSILON) / r) * (2 * sr6 * sr6 - attraction * sr6);
}

function coreDistance(sigma: number): number {
  return MIN_DISTANCE_FACTOR * sigma;
}

function cutoffDistance(sigma: number): number {
  return CUTOFF_FACTOR * sigma;
}

export function pairPotential(r: number, attraction = 1, sigma = SIGMA): number {
  const cutoff = cutoffDistance(sigma);
  if (r >= cutoff) return 0;

  const core = coreDistance(sigma);
  const distance = Math.max(r, core);
  const forceAtCutoff = ljForce(cutoff, sigma, attraction);
  const shifted =
    ljPotential(distance, sigma, attraction) -
    ljPotential(cutoff, sigma, attraction) +
    forceAtCutoff * (distance - cutoff);

  if (r >= core) return shifted;
  return shifted + (ljForce(core, sigma, attraction) - forceAtCutoff) * (core - r);
}

export function pairForce(r: number, attraction = 1, sigma = SIGMA): number {
  const cutoff = cutoffDistance(sigma);
  if (r >= cutoff) return 0;

  const distance = Math.max(r, coreDistance(sigma));
  return ljForce(distance, sigma, attraction) - ljForce(cutoff, sigma, attraction);
}

function gaussian(random: () => number): number {
  const u = Math.max(random(), Number.EPSILON);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random());
}

function dynamicSurfaceY(system: System): number {
  const heights: number[] = [];
  for (let i = 0; i < system.particles.length; i += 1) {
    if (i !== system.giantIndex) heights.push(system.particles[i].y);
  }
  if (heights.length === 0) return system.height;

  heights.sort((a, b) => a - b);
  const middle = Math.floor(heights.length / 2);
  return heights.length % 2 === 0 ? (heights[middle - 1] + heights[middle]) / 2 : heights[middle];
}

function coolLiquid(system: System, amount: number): void {
  const liquid: number[] = [];
  let energy = 0;
  for (let i = 0; i < system.particles.length; i += 1) {
    if (system.vapor[i] === 1) continue;
    const particle = system.particles[i];
    liquid.push(i);
    energy += 0.5 * particle.mass * (particle.vx * particle.vx + particle.vy * particle.vy);
  }

  const removable = Math.max(0, energy - liquid.length * MIN_TEMPERATURE);
  const removed = Math.min(amount, removable);
  if (removed <= 0 || energy <= 0) return;

  const factor = Math.sqrt((energy - removed) / energy);
  for (const index of liquid) {
    system.particles[index].vx *= factor;
    system.particles[index].vy *= factor;
  }
}

function updateVaporFlags(system: System, countEvaporation: boolean): void {
  const { vapor, previousVapor, closeNeighborCounts, particles } = system;
  const surfaceY = dynamicSurfaceY(system) - VAPOR_SURFACE_OFFSET;
  let vaporCount = 0;
  let newVaporCount = 0;

  for (let i = 0; i < particles.length; i += 1) {
    const isVapor = closeNeighborCounts[i] === 0 && particles[i].y < surfaceY ? 1 : 0;
    if (countEvaporation && isVapor === 1 && previousVapor[i] === 0) {
      system.evaporated += 1;
      newVaporCount += 1;
    }
    vapor[i] = isVapor;
    previousVapor[i] = isVapor;
    vaporCount += isVapor;
  }

  system.vaporCount = vaporCount;
  if (countEvaporation && newVaporCount > 0) {
    coolLiquid(system, newVaporCount * LATENT_HEAT);
  }
}

export function refreshVapor(system: System): void {
  const { particles } = system;
  system.closeNeighborCounts.fill(0);

  for (let i = 0; i < particles.length; i += 1) {
    for (let j = i + 1; j < particles.length; j += 1) {
      const dx = particles[i].x - particles[j].x;
      const dy = particles[i].y - particles[j].y;
      const neighborRadius = VAPOR_NEIGHBOR_RADIUS_FACTOR * (particles[i].radius + particles[j].radius);
      if (dx * dx + dy * dy >= neighborRadius * neighborRadius) continue;
      if (system.closeNeighborCounts[i] < 255) system.closeNeighborCounts[i] += 1;
      if (system.closeNeighborCounts[j] < 255) system.closeNeighborCounts[j] += 1;
    }
  }

  updateVaporFlags(system, false);
}

export function createSystem(
  count = PARTICLE_COUNT,
  width = BOX_WIDTH,
  height = BOX_HEIGHT,
  random: () => number = Math.random,
  attraction = 1,
): System {
  const particles: Particle[] = [];
  const velocityScale = Math.sqrt(INITIAL_TEMPERATURE);
  const minX = WALL_PADDING;
  const maxX = width - WALL_PADDING;
  const minY = height - WALL_PADDING - (height - 2 * WALL_PADDING) * INITIAL_FILL_FRACTION;
  const maxY = height - WALL_PADDING;
  const minDistance = SIGMA * INITIAL_SEPARATION_FACTOR;
  const minDistanceSquared = minDistance * minDistance;
  let meanVx = 0;
  let meanVy = 0;

  for (let index = 0; index < count; index += 1) {
    let x = minX + random() * (maxX - minX);
    let y = minY + random() * (maxY - minY);

    for (let attempt = 0; attempt < PLACEMENT_ATTEMPTS; attempt += 1) {
      const candidateX = minX + random() * (maxX - minX);
      const candidateY = minY + random() * (maxY - minY);
      const separated = particles.every((particle) => {
        const dx = particle.x - candidateX;
        const dy = particle.y - candidateY;
        return dx * dx + dy * dy >= minDistanceSquared;
      });
      if (separated) {
        x = candidateX;
        y = candidateY;
        break;
      }
    }

    const vx = gaussian(random) * velocityScale;
    const vy = gaussian(random) * velocityScale;
    particles.push({
      x,
      y,
      vx,
      vy,
      mass: 1,
      radius: SIGMA / 2,
    });
    meanVx += vx;
    meanVy += vy;
  }

  if (count > 0) {
    meanVx /= count;
    meanVy /= count;
    for (const particle of particles) {
      particle.vx -= meanVx;
      particle.vy -= meanVy;
    }
  }

  const cutoff = cutoffDistance(SIGMA);
  const cellsX = Math.max(1, Math.floor(width / cutoff));
  const cellsY = Math.max(1, Math.floor(height / cutoff));
  const system: System = {
    particles,
    width,
    height,
    sigma: SIGMA,
    attraction,
    cutoff,
    cellWidth: width / cellsX,
    cellHeight: height / cellsY,
    cellsX,
    cellsY,
    grid: Array.from({ length: cellsX * cellsY }, () => [] as number[]),
    fx: new Float64Array(count),
    fy: new Float64Array(count),
    closeNeighborCounts: new Uint8Array(count),
    vapor: new Uint8Array(count),
    previousVapor: new Uint8Array(count),
    giantIndex: -1,
    vaporCount: 0,
    evaporated: 0,
    removedByWind: 0,
    energySupplied: 0,
    random,
  };

  refreshVapor(system);
  return system;
}

function makeRule(system: System, wind: boolean): Rule {
  const pairRule = (a: Particle, b: Particle, i: number, j: number): PairForce => {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    const distanceSquared = dx * dx + dy * dy;
    const pairSigma = a.radius + b.radius;
    const cutoff = cutoffDistance(pairSigma);
    if (distanceSquared >= cutoff * cutoff) return { x: 0, y: 0, potential: 0 };

    const neighborRadius = VAPOR_NEIGHBOR_RADIUS_FACTOR * pairSigma;
    if (distanceSquared < neighborRadius * neighborRadius) {
      if (system.closeNeighborCounts[i] < 255) system.closeNeighborCounts[i] += 1;
      if (system.closeNeighborCounts[j] < 255) system.closeNeighborCounts[j] += 1;
    }

    const r = Math.max(Math.sqrt(distanceSquared), Number.EPSILON);
    const magnitude = pairForce(r, system.attraction, pairSigma) / r;
    return {
      x: magnitude * dx,
      y: magnitude * dy,
      potential: pairPotential(r, system.attraction, pairSigma),
    };
  };

  return Object.assign(pairRule, {
    reset: (): void => {
      system.closeNeighborCounts.fill(0);
    },
    excludeFromGrid: (_world: World, i: number): boolean => i === system.giantIndex,
    extraPairs: (world: World): readonly Pair[] => {
      if (system.giantIndex < 0) return [];
      const giant = system.giantIndex;
      const pairs: Pair[] = [];
      for (let j = 0; j < world.particles.length; j += 1) {
        if (j !== giant) pairs.push([giant, j]);
      }
      return pairs;
    },
    afterForces: (): void => {
      updateVaporFlags(system, true);
    },
    shouldRemove: (_world: World, i: number, nextY: number): boolean =>
      wind && system.vapor[i] === 1 && nextY < system.particles[i].radius,
    onRemove: (): void => {
      system.removedByWind += 1;
    },
    reindex: (_world: World, keep: readonly number[]): void => {
      system.closeNeighborCounts = Uint8Array.from(keep, (index) => system.closeNeighborCounts[index]);
      system.vapor = Uint8Array.from(keep, (index) => system.vapor[index]);
      system.previousVapor = Uint8Array.from(keep, (index) => system.previousVapor[index]);
      const nextIndex = new Map<number, number>();
      keep.forEach((index, position) => nextIndex.set(index, position));
      system.giantIndex = system.giantIndex >= 0 ? (nextIndex.get(system.giantIndex) ?? -1) : -1;
      system.vaporCount = system.vapor.reduce((sum, value) => sum + value, 0);
    },
  });
}

function setKineticEnergy(system: System, target: number): number {
  const current = kineticEnergy(system);
  if (current <= Number.EPSILON) {
    const massSum = system.particles.reduce((sum, particle) => sum + particle.mass, 0);
    if (massSum <= 0 || target <= 0) return 0;
    const speed = Math.sqrt((2 * target) / massSum);
    for (const particle of system.particles) {
      const angle = system.random() * 2 * Math.PI;
      particle.vx = Math.cos(angle) * speed;
      particle.vy = Math.sin(angle) * speed;
    }
    return kineticEnergy(system);
  }

  const factor = Math.sqrt(Math.max(0, target) / current);
  for (const particle of system.particles) {
    particle.vx *= factor;
    particle.vy *= factor;
  }
  return kineticEnergy(system);
}

function controlTemperature(system: System, mode: Mode, dt: number): void {
  const count = system.particles.length;
  if (count === 0 || mode === "off") return;

  const current = kineticEnergy(system);
  if (mode === "heat") {
    const next = setKineticEnergy(system, current + count * HEAT_PER_TIME * dt);
    system.energySupplied += Math.max(0, next - current);
    return;
  }

  const rate = mode === "fastCool" ? FAST_COOL_PER_TIME : COOL_PER_TIME;
  const floor = count * MIN_TEMPERATURE;
  const removable = Math.max(0, current - floor);
  setKineticEnergy(system, current - Math.min(count * rate * dt, removable));
}

export function setTemperature(system: System, temperature: number): void {
  setKineticEnergy(system, temperature * system.particles.length);
}

export function step(system: System, dt: number, mode: Mode = "off", wind = false): void {
  stepWorld(system, makeRule(system, wind), dt);
  controlTemperature(system, mode, dt);
}

export function setAttraction(system: System, value: number): void {
  system.attraction = value;
}

export function resetEnergySupplied(system: System): void {
  system.energySupplied = 0;
}

export function setGiant(system: System, enabled: boolean): void {
  if (enabled && system.giantIndex < 0) {
    const radius = (system.sigma / 2) * GIANT_RADIUS_FACTOR;
    const index = system.particles.length;
    const x = Math.min(
      system.width - radius - GIANT_WALL_PADDING,
      Math.max(radius + GIANT_WALL_PADDING, system.width / 2),
    );
    const y = Math.min(
      system.height - radius - GIANT_WALL_PADDING,
      Math.max(radius + GIANT_WALL_PADDING, system.height * GIANT_Y_FACTOR),
    );
    system.particles.push({
      x,
      y,
      vx: 0,
      vy: 0,
      mass: GIANT_MASS_FACTOR,
      radius,
    });

    const fx = new Float64Array(system.fx.length + 1);
    fx.set(system.fx);
    const fy = new Float64Array(system.fy.length + 1);
    fy.set(system.fy);
    const closeNeighborCounts = new Uint8Array(system.closeNeighborCounts.length + 1);
    closeNeighborCounts.set(system.closeNeighborCounts);
    const vapor = new Uint8Array(system.vapor.length + 1);
    vapor.set(system.vapor);
    const previousVapor = new Uint8Array(system.previousVapor.length + 1);
    previousVapor.set(system.previousVapor);

    system.fx = fx;
    system.fy = fy;
    system.closeNeighborCounts = closeNeighborCounts;
    system.vapor = vapor;
    system.previousVapor = previousVapor;
    system.giantIndex = index;
    refreshVapor(system);
    return;
  }

  if (!enabled && system.giantIndex >= 0) {
    compact(system, [system.giantIndex], makeRule(system, false));
    system.giantIndex = -1;
    refreshVapor(system);
  }
}

export function kineticEnergy(system: System): number {
  let energy = 0;
  for (const particle of system.particles) {
    energy += 0.5 * particle.mass * (particle.vx * particle.vx + particle.vy * particle.vy);
  }
  return energy;
}

export function potentialEnergy(system: System): number {
  let energy = 0;
  for (let i = 0; i < system.particles.length; i += 1) {
    for (let j = i + 1; j < system.particles.length; j += 1) {
      const a = system.particles[i];
      const b = system.particles[j];
      const pairSigma = a.radius + b.radius;
      const cutoff = cutoffDistance(pairSigma);
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      const distanceSquared = dx * dx + dy * dy;
      if (distanceSquared >= cutoff * cutoff) continue;
      energy += pairPotential(
        Math.max(Math.sqrt(distanceSquared), Number.EPSILON),
        system.attraction,
        pairSigma,
      );
    }
  }
  return energy;
}

export function totalEnergy(system: System): number {
  return kineticEnergy(system) + potentialEnergy(system);
}

export function meanTemperature(system: System): number {
  return system.particles.length > 0 ? kineticEnergy(system) / system.particles.length : 0;
}

export function meanLiquidTemperature(system: System): number {
  let energy = 0;
  let count = 0;
  for (let i = 0; i < system.particles.length; i += 1) {
    if (system.vapor[i]) continue;
    const particle = system.particles[i];
    energy += 0.5 * particle.mass * (particle.vx * particle.vx + particle.vy * particle.vy);
    count += 1;
  }
  return count > 0 ? energy / count : 0;
}

export function crystalOrder(system: System): number {
  const nearestDistances: number[] = [];

  for (let i = 0; i < system.particles.length; i += 1) {
    if (i === system.giantIndex) continue;
    let nearest = Number.POSITIVE_INFINITY;
    for (let j = 0; j < system.particles.length; j += 1) {
      if (j === i || j === system.giantIndex) continue;
      const dx = system.particles[j].x - system.particles[i].x;
      const dy = system.particles[j].y - system.particles[i].y;
      const distanceSquared = dx * dx + dy * dy;
      if (distanceSquared < nearest) nearest = distanceSquared;
    }
    if (Number.isFinite(nearest)) nearestDistances.push(Math.sqrt(nearest));
  }

  if (nearestDistances.length === 0) return 0;
  const mean = nearestDistances.reduce((sum, distance) => sum + distance, 0) / nearestDistances.length;
  if (mean <= 0) return 0;
  const variance =
    nearestDistances.reduce((sum, distance) => sum + (distance - mean) ** 2, 0) /
    nearestDistances.length;
  return 1 / (1 + Math.sqrt(variance) / mean);
}
