export type Mode = "off" | "heat" | "cool" | "fastCool";

export type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  mass: number;
  radius: number;
};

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

function computeForces(system: System): number {
  const {
    particles,
    grid,
    fx,
    fy,
    closeNeighborCounts,
    vapor,
    freeSurfaceY,
    cellsX,
    cellsY,
    cellWidth,
    cellHeight,
    epsilon,
    giantIndex,
  } = system;
  fx.fill(0);
  fy.fill(0);
  closeNeighborCounts.fill(0);

  for (const cell of grid) cell.length = 0;
  for (let i = 0; i < particles.length; i++) {
    const cx = Math.min(cellsX - 1, Math.max(0, Math.floor(particles[i].x / cellWidth)));
    const cy = Math.min(cellsY - 1, Math.max(0, Math.floor(particles[i].y / cellHeight)));
    grid[cy * cellsX + cx].push(i);
  }

  let potential = 0;
  const addPair = (i: number, j: number, pairSigma: number): void => {
    const dx = particles[i].x - particles[j].x;
    const dy = particles[i].y - particles[j].y;
    const distanceSquared = dx * dx + dy * dy;
    const cutoff = CUTOFF_FACTOR * pairSigma;
    if (distanceSquared >= cutoff * cutoff) return;
    const neighborRadius = VAPOR_NEIGHBOR_RADIUS_FACTOR * pairSigma;
    if (distanceSquared < neighborRadius * neighborRadius) {
      closeNeighborCounts[i] += 1;
      closeNeighborCounts[j] += 1;
    }
    const r = Math.max(Math.sqrt(distanceSquared), MIN_DISTANCE_FACTOR * pairSigma);
    const magnitude = Math.min(pairForce(r, epsilon, pairSigma), MAX_FORCE) / r;
    const forceX = magnitude * dx;
    const forceY = magnitude * dy;
    fx[i] += forceX;
    fy[i] += forceY;
    fx[j] -= forceX;
    fy[j] -= forceY;
    potential += pairPotential(r, epsilon, pairSigma);
  };

  for (let cy = 0; cy < cellsY; cy++) {
    for (let cx = 0; cx < cellsX; cx++) {
      const cell = grid[cy * cellsX + cx];
      for (let a = 0; a < cell.length; a++) {
        const i = cell[a];
        if (i === giantIndex) continue;
        for (let oy = -1; oy <= 1; oy++) {
          const ny = cy + oy;
          if (ny < 0 || ny >= cellsY) continue;
          for (let ox = -1; ox <= 1; ox++) {
            const nx = cx + ox;
            if (nx < 0 || nx >= cellsX) continue;
            const other = grid[ny * cellsX + nx];
            for (let b = 0; b < other.length; b++) {
              const j = other[b];
              if (j <= i || j === giantIndex) continue;
              addPair(i, j, particles[i].radius + particles[j].radius);
            }
          }
        }
      }
    }
  }

  if (giantIndex >= 0) {
    for (let j = 0; j < particles.length; j++) {
      if (j !== giantIndex) {
        addPair(giantIndex, j, particles[giantIndex].radius + particles[j].radius);
      }
    }
  }

  let vaporCount = 0;
  for (let i = 0; i < particles.length; i++) {
    const isVapor = closeNeighborCounts[i] === 0 && particles[i].y < freeSurfaceY ? 1 : 0;
    vapor[i] = isVapor;
    vaporCount += isVapor;
  }
  system.vaporCount = vaporCount;

  return potential;
}

function compactSystem(system: System, removed: number[]): void {
  const removedSet = new Set(removed);
  const keep: number[] = [];
  for (let index = 0; index < system.particles.length; index++) {
    if (!removedSet.has(index)) keep.push(index);
  }

  const nextIndex = new Map<number, number>();
  keep.forEach((index, position) => nextIndex.set(index, position));

  system.particles = keep.map((index) => system.particles[index]);
  system.closeNeighborCounts = Uint8Array.from(keep, (index) => system.closeNeighborCounts[index]);
  system.vapor = Uint8Array.from(keep, (index) => system.vapor[index]);
  system.previousVapor = Uint8Array.from(keep, (index) => system.previousVapor[index]);
  system.fx = new Float64Array(keep.length);
  system.fy = new Float64Array(keep.length);
  system.giantIndex = system.giantIndex >= 0 ? (nextIndex.get(system.giantIndex) ?? -1) : -1;
  system.vaporCount = system.vapor.reduce((sum, value) => sum + value, 0);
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
    compactSystem(system, [system.giantIndex]);
    system.giantIndex = -1;
  }
}

export function step(system: System, dt: number, mode: Mode, wind = false): void {
  computeForces(system);
  const { particles, vapor, previousVapor, fx, fy } = system;

  for (let i = 0; i < vapor.length; i++) {
    if (vapor[i] && !previousVapor[i]) system.evaporated += 1;
    previousVapor[i] = vapor[i];
  }

  const temperature = meanTemperature(system);
  let factor = 1;
  if (mode !== "off" && temperature > 0) {
    const coolingRate = mode === "cool" ? COOL_PER_TIME : FAST_COOL_PER_TIME;
    const change = (mode === "heat" ? HEAT_PER_TIME : -coolingRate) * dt;
    const target = Math.max(MIN_TEMPERATURE, temperature + change);
    factor = Math.sqrt(target / temperature);
  }

  const removed: number[] = [];
  for (let i = 0; i < particles.length; i++) {
    const particle = particles[i];
    particle.vx = (particle.vx + (fx[i] / particle.mass) * dt) * factor;
    particle.vy = (particle.vy + (fy[i] / particle.mass) * dt) * factor;
    particle.x += particle.vx * dt;

    const nextY = particle.y + particle.vy * dt;
    if (wind && vapor[i] && nextY < particle.radius) {
      removed.push(i);
      system.removedByWind += 1;
      continue;
    }
    particle.y = nextY;

    const minX = particle.radius;
    const maxX = system.width - particle.radius;
    const minY = particle.radius;
    const maxY = system.height - particle.radius;

    if (particle.x < minX) {
      particle.x = 2 * minX - particle.x;
      particle.vx = -particle.vx;
    } else if (particle.x > maxX) {
      particle.x = 2 * maxX - particle.x;
      particle.vx = -particle.vx;
    }
    if (particle.y < minY) {
      particle.y = 2 * minY - particle.y;
      particle.vy = -particle.vy;
    } else if (particle.y > maxY) {
      particle.y = 2 * maxY - particle.y;
      particle.vy = -particle.vy;
    }
  }

  if (removed.length > 0) compactSystem(system, removed);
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
  return kineticEnergy(system) + computeForces(system);
}
