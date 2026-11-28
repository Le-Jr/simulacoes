export type Mode = "off" | "heat" | "cool";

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
export const MIN_TEMPERATURE = 0.01;
export const TEMP_SCALE = 2;
export const MIN_ATTRACTION = 0.6;
export const MAX_ATTRACTION = 1.5;
export const ATTRACTION_STEP = 0.05;

const SIGMA = 1;
const EPSILON = 1;
const CUTOFF = 2.5 * SIGMA;
const MIN_DISTANCE = 0.85 * SIGMA;
const MAX_FORCE = 250;
const VAPOR_NEIGHBOR_RADIUS = 1.2 * SIGMA;
const VAPOR_NEIGHBOR_RADIUS_SQUARED = VAPOR_NEIGHBOR_RADIUS * VAPOR_NEIGHBOR_RADIUS;
const LATTICE_SPACING = 2 ** (1 / 6) * SIGMA;
const ROW_SPACING = (LATTICE_SPACING * Math.sqrt(3)) / 2;
const WALL_PADDING = 0.6;
const INITIAL_TEMPERATURE = 0.9;
const COLUMNS = 14;

function ljPotential(r: number): number {
  const sr2 = (SIGMA * SIGMA) / (r * r);
  const sr6 = sr2 * sr2 * sr2;
  return 4 * EPSILON * (sr6 * sr6 - sr6);
}

function ljForce(r: number): number {
  const sr2 = (SIGMA * SIGMA) / (r * r);
  const sr6 = sr2 * sr2 * sr2;
  return ((24 * EPSILON) / r) * (2 * sr6 * sr6 - sr6);
}

const POTENTIAL_AT_CUTOFF = ljPotential(CUTOFF);
const FORCE_AT_CUTOFF = ljForce(CUTOFF);

export function pairPotential(r: number, epsilon = 1): number {
  if (r >= CUTOFF) return 0;
  const distance = Math.max(r, MIN_DISTANCE);
  return epsilon * (
    ljPotential(distance) - POTENTIAL_AT_CUTOFF + FORCE_AT_CUTOFF * (distance - CUTOFF)
  );
}

export function pairForce(r: number, epsilon = 1): number {
  if (r >= CUTOFF) return 0;
  const distance = Math.max(r, MIN_DISTANCE);
  return epsilon * (ljForce(distance) - FORCE_AT_CUTOFF);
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

  const cellsX = Math.max(1, Math.floor(width / CUTOFF));
  const cellsY = Math.max(1, Math.floor(height / CUTOFF));

  return {
    particles,
    width,
    height,
    sigma: SIGMA,
    epsilon,
    cutoff: CUTOFF,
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
    cutoff,
    epsilon,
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
  for (let cy = 0; cy < cellsY; cy++) {
    for (let cx = 0; cx < cellsX; cx++) {
      const cell = grid[cy * cellsX + cx];
      for (let a = 0; a < cell.length; a++) {
        const i = cell[a];
        for (let oy = -1; oy <= 1; oy++) {
          const ny = cy + oy;
          if (ny < 0 || ny >= cellsY) continue;
          for (let ox = -1; ox <= 1; ox++) {
            const nx = cx + ox;
            if (nx < 0 || nx >= cellsX) continue;
            const other = grid[ny * cellsX + nx];
            for (let b = 0; b < other.length; b++) {
              const j = other[b];
              if (j <= i) continue;
              const dx = particles[i].x - particles[j].x;
              const dy = particles[i].y - particles[j].y;
              const distanceSquared = dx * dx + dy * dy;
              if (distanceSquared >= cutoff * cutoff) continue;
              if (distanceSquared < VAPOR_NEIGHBOR_RADIUS_SQUARED) {
                closeNeighborCounts[i] += 1;
                closeNeighborCounts[j] += 1;
              }
              const r = Math.max(Math.sqrt(distanceSquared), MIN_DISTANCE);
              const magnitude = Math.min(pairForce(r, epsilon), MAX_FORCE) / r;
              const forceX = magnitude * dx;
              const forceY = magnitude * dy;
              fx[i] += forceX;
              fy[i] += forceY;
              fx[j] -= forceX;
              fy[j] -= forceY;
              potential += pairPotential(r, epsilon);
            }
          }
        }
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

  system.particles = keep.map((index) => system.particles[index]);
  system.closeNeighborCounts = Uint8Array.from(keep, (index) => system.closeNeighborCounts[index]);
  system.vapor = Uint8Array.from(keep, (index) => system.vapor[index]);
  system.previousVapor = Uint8Array.from(keep, (index) => system.previousVapor[index]);
  system.fx = new Float64Array(keep.length);
  system.fy = new Float64Array(keep.length);
  system.vaporCount = system.vapor.reduce((sum, value) => sum + value, 0);
}

export function step(system: System, dt: number, mode: Mode, wind = false): void {
  computeForces(system);
  const { particles, vapor, previousVapor, fx, fy } = system;

  for (let i = 0; i < vapor.length; i++) {
    if (vapor[i] && !previousVapor[i]) system.evaporated += 1;
    previousVapor[i] = vapor[i];
  }

  let factor = 1;
  if (mode !== "off") {
    const temperature = meanTemperature(system);
    const change = (mode === "heat" ? HEAT_PER_TIME : -COOL_PER_TIME) * dt;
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
