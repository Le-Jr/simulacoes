import { compact, computeForces, step as stepWorld } from "@/lib/engine";
import type { Pair, PairForce, Particle, Rule, World } from "@/lib/engine";

export type { Particle } from "@/lib/engine";

export type Mode = "off" | "heat" | "cool" | "fastCool";

export type System = {
  particles: Particle[];
  width: number;
  height: number;
  sigma: number;
  epsilon: number;
  cutoff: number;
  freeSurfaceY: number;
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
const EPSILON = 1;
const CUTOFF_FACTOR = 2.5;
const MIN_DISTANCE_FACTOR = 0.85;
const MAX_FORCE = 250;
const VAPOR_NEIGHBOR_RADIUS_FACTOR = 1.2;
const LATTICE_SPACING = 2 ** (1 / 6) * SIGMA;
const ROW_SPACING = (LATTICE_SPACING * Math.sqrt(3)) / 2;
const WALL_PADDING = 0.6;
const INITIAL_TEMPERATURE = 0.9;
const COLUMNS = 14;

function ljPotential(r: number, sigma: number): number {
  const sr2 = (sigma * sigma) / (r * r);
  const sr6 = sr2 * sr2 * sr2;
  return 4 * EPSILON * (sr6 * sr6 - sr6);
}

function ljForce(r: number, sigma: number): number {
  const sr2 = (sigma * sigma) / (r * r);
  const sr6 = sr2 * sr2 * sr2;
  return ((24 * EPSILON) / r) * (2 * sr6 * sr6 - sr6);
}

const POTENTIAL_AT_CUTOFF = ljPotential(CUTOFF_FACTOR * SIGMA, SIGMA);
const FORCE_AT_CUTOFF = ljForce(CUTOFF_FACTOR * SIGMA, SIGMA);

export function pairPotential(r: number, epsilon = 1, sigma = SIGMA): number {
  const cutoff = CUTOFF_FACTOR * sigma;
  if (r >= cutoff) return 0;
  const distance = Math.max(r, MIN_DISTANCE_FACTOR * sigma);
  return epsilon * (
    ljPotential(distance, sigma) - POTENTIAL_AT_CUTOFF +
    (FORCE_AT_CUTOFF / sigma) * (distance - cutoff)
  );
}

export function pairForce(r: number, epsilon = 1, sigma = SIGMA): number {
  const cutoff = CUTOFF_FACTOR * sigma;
  if (r >= cutoff) return 0;
  const distance = Math.max(r, MIN_DISTANCE_FACTOR * sigma);
  return epsilon * (ljForce(distance, sigma) - FORCE_AT_CUTOFF / sigma);
}

function gaussian(random: () => number): number {
  const u = Math.max(random(), Number.EPSILON);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random());
}

export function createSystem(
  count = PARTICLE_COUNT,
  width = BOX_WIDTH,
  height = BOX_HEIGHT,
  random: () => number = Math.random,
  epsilon = 1,
): System {
  const particles: Particle[] = [];
  const velocityScale = Math.sqrt(INITIAL_TEMPERATURE);
  const rows = Math.ceil(count / COLUMNS);
  const freeSurfaceY = height - WALL_PADDING - (rows - 1) * ROW_SPACING;
  let meanVx = 0;
  let meanVy = 0;

  for (let index = 0; index < count; index++) {
    const column = index % COLUMNS;
    const row = Math.floor(index / COLUMNS);
    const vx = gaussian(random) * velocityScale;
    const vy = gaussian(random) * velocityScale;
    particles.push({
      x: WALL_PADDING + column * LATTICE_SPACING + (row % 2) * (LATTICE_SPACING / 2) + (random() - 0.5) * 0.1,
      y: height - WALL_PADDING - row * ROW_SPACING + (random() - 0.5) * 0.1,
      vx,
      vy,
      mass: 1,
      radius: SIGMA / 2,
    });
    meanVx += vx;
    meanVy += vy;
  }

  meanVx /= count;
  meanVy /= count;
  for (const particle of particles) {
    particle.vx -= meanVx;
    particle.vy -= meanVy;
  }

  const cutoff = CUTOFF_FACTOR * SIGMA;
  const cellsX = Math.max(1, Math.floor(width / cutoff));
  const cellsY = Math.max(1, Math.floor(height / cutoff));

  return {
    particles,
    width,
    height,
    sigma: SIGMA,
    epsilon,
    cutoff,
    freeSurfaceY,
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
  };
}

function makeRule(system: System, mode: Mode, wind: boolean): Rule {
  const pairRule = (a: Particle, b: Particle, i: number, j: number): PairForce => {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    const distanceSquared = dx * dx + dy * dy;
    const pairSigma = a.radius + b.radius;
    const cutoff = CUTOFF_FACTOR * pairSigma;
    if (distanceSquared >= cutoff * cutoff) return { x: 0, y: 0, potential: 0 };

    const neighborRadius = VAPOR_NEIGHBOR_RADIUS_FACTOR * pairSigma;
    if (distanceSquared < neighborRadius * neighborRadius) {
      system.closeNeighborCounts[i] += 1;
      system.closeNeighborCounts[j] += 1;
    }

    const r = Math.max(Math.sqrt(distanceSquared), MIN_DISTANCE_FACTOR * pairSigma);
    const magnitude = Math.min(pairForce(r, system.epsilon, pairSigma), MAX_FORCE) / r;
    return {
      x: magnitude * dx,
      y: magnitude * dy,
      potential: pairPotential(r, system.epsilon, pairSigma),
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
      for (let j = 0; j < world.particles.length; j++) {
        if (j !== giant) pairs.push([giant, j]);
      }
      return pairs;
    },
    afterForces: (world: World): void => {
      let vaporCount = 0;
      for (let i = 0; i < world.particles.length; i++) {
        const isVapor =
          system.closeNeighborCounts[i] === 0 && world.particles[i].y < system.freeSurfaceY ? 1 : 0;
        system.vapor[i] = isVapor;
        vaporCount += isVapor;
      }
      system.vaporCount = vaporCount;
    },
    velocityFactor: (_world: World, dt: number): number => {
      const { vapor, previousVapor } = system;
      for (let i = 0; i < vapor.length; i++) {
        if (vapor[i] && !previousVapor[i]) system.evaporated += 1;
        previousVapor[i] = vapor[i];
      }

      const temperature = meanTemperature(system);
      if (mode === "off" || temperature <= 0) return 1;
      const coolingRate = mode === "cool" ? COOL_PER_TIME : FAST_COOL_PER_TIME;
      const change = (mode === "heat" ? HEAT_PER_TIME : -coolingRate) * dt;
      const target = Math.max(MIN_TEMPERATURE, temperature + change);
      return Math.sqrt(target / temperature);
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

export function setGiant(system: System, enabled: boolean): void {
  if (enabled && system.giantIndex < 0) {
    const radius = (SIGMA / 2) * GIANT_RADIUS_FACTOR;
    const index = system.particles.length;
    system.particles.push({
      x: system.width / 2,
      y: Math.min(
        system.height - radius - 1.5,
        Math.max(radius + 1.5, system.freeSurfaceY - radius - 0.5),
      ),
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
    return;
  }

  if (!enabled && system.giantIndex >= 0) {
    compact(system, [system.giantIndex], makeRule(system, "off", false));
    system.giantIndex = -1;
  }
}

export function step(system: System, dt: number, mode: Mode, wind = false): void {
  stepWorld(system, makeRule(system, mode, wind), dt);
}

export function kineticEnergy(system: System): number {
  let energy = 0;
  for (const particle of system.particles) {
    energy += 0.5 * particle.mass * (particle.vx * particle.vx + particle.vy * particle.vy);
  }
  return energy;
}

export function meanTemperature(system: System): number {
  return system.particles.length > 0 ? kineticEnergy(system) / system.particles.length : 0;
}

export function meanLiquidTemperature(system: System): number {
  let energy = 0;
  let count = 0;
  for (let i = 0; i < system.particles.length; i++) {
    if (system.vapor[i]) continue;
    const particle = system.particles[i];
    energy += 0.5 * particle.mass * (particle.vx * particle.vx + particle.vy * particle.vy);
    count += 1;
  }
  return count > 0 ? energy / count : 0;
}

export function totalEnergy(system: System): number {
  return kineticEnergy(system) + computeForces(system, makeRule(system, "off", false));
}
