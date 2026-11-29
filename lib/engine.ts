// world: mutable particles plus box bounds, force buffers and grid state; rule: pair-force function with optional hooks;
// dt: fixed timestep; pairs: optional [i, j] pairs, defaulting to a 3x3 neighbor grid.

export type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  mass: number;
  radius: number;
};

export type Pair = readonly [number, number];

export type PairForce = {
  x: number;
  y: number;
  potential?: number;
};

export type World = {
  particles: Particle[];
  width: number;
  height: number;
  fx: Float64Array;
  fy: Float64Array;
  cutoff: number;
  cellWidth?: number;
  cellHeight?: number;
  cellsX?: number;
  cellsY?: number;
  grid?: number[][];
  rightWallVelocity?: number;
};

export type Rule = {
  (a: Particle, b: Particle, i: number, j: number): PairForce;
  reset?: (world: World) => void;
  excludeFromGrid?: (world: World, i: number) => boolean;
  extraPairs?: (world: World) => readonly Pair[];
  afterForces?: (world: World) => void;
  velocityFactor?: (world: World, dt: number) => number;
  shouldRemove?: (world: World, i: number, nextY: number) => boolean;
  onRemove?: (world: World, i: number) => void;
  reindex?: (world: World, keep: readonly number[]) => void;
  onWallHit?: (
    world: World,
    index: number,
    side: "left" | "right",
    incomingVelocity: number,
    wallVelocity: number,
  ) => void;
};

type GridState = {
  cellWidth: number;
  cellHeight: number;
  cellsX: number;
  cellsY: number;
  grid: number[][];
};

function ensureGrid(world: World): GridState {
  let cellsX = world.cellsX;
  let cellsY = world.cellsY;
  let rebuilt = false;
  if (
    cellsX === undefined ||
    cellsY === undefined ||
    world.grid === undefined ||
    world.grid.length !== cellsX * cellsY
  ) {
    cellsX = Math.max(1, Math.floor(world.width / world.cutoff));
    cellsY = Math.max(1, Math.floor(world.height / world.cutoff));
    rebuilt = true;
  }

  const cellWidth = rebuilt ? world.width / cellsX : (world.cellWidth ?? world.width / cellsX);
  const cellHeight = rebuilt ? world.height / cellsY : (world.cellHeight ?? world.height / cellsY);
  const grid =
    !rebuilt && world.grid !== undefined
      ? world.grid
      : Array.from({ length: cellsX * cellsY }, () => [] as number[]);

  world.cellWidth = cellWidth;
  world.cellHeight = cellHeight;
  world.cellsX = cellsX;
  world.cellsY = cellsY;
  world.grid = grid;

  return { cellWidth, cellHeight, cellsX, cellsY, grid };
}

function neighborPairs(world: World, rule: Rule): Pair[] {
  const { cellWidth, cellHeight, cellsX, cellsY, grid } = ensureGrid(world);
  for (const cell of grid) cell.length = 0;

  for (let i = 0; i < world.particles.length; i++) {
    if (rule.excludeFromGrid?.(world, i)) continue;
    const cx = Math.min(cellsX - 1, Math.max(0, Math.floor(world.particles[i].x / cellWidth)));
    const cy = Math.min(cellsY - 1, Math.max(0, Math.floor(world.particles[i].y / cellHeight)));
    grid[cy * cellsX + cx].push(i);
  }

  const pairs: Pair[] = [];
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
              pairs.push([i, j]);
            }
          }
        }
      }
    }
  }

  return pairs;
}

export function computeForces(world: World, rule: Rule, pairs?: readonly Pair[]): number {
  world.fx.fill(0);
  world.fy.fill(0);
  rule.reset?.(world);

  const broadPhase = pairs ?? neighborPairs(world, rule);
  const allPairs = [...broadPhase, ...(rule.extraPairs?.(world) ?? [])];
  let potential = 0;

  for (const [i, j] of allPairs) {
    const force = rule(world.particles[i], world.particles[j], i, j);
    world.fx[i] += force.x;
    world.fy[i] += force.y;
    world.fx[j] -= force.x;
    world.fy[j] -= force.y;
    potential += force.potential ?? 0;
  }

  rule.afterForces?.(world);
  return potential;
}

export function compact(world: World, removed: readonly number[], rule?: Rule): void {
  if (removed.length === 0) return;

  const removedSet = new Set(removed);
  const keep: number[] = [];
  for (let index = 0; index < world.particles.length; index++) {
    if (!removedSet.has(index)) keep.push(index);
  }

  rule?.reindex?.(world, keep);
  world.particles = keep.map((index) => world.particles[index]);
  world.fx = new Float64Array(keep.length);
  world.fy = new Float64Array(keep.length);
}

export function step(world: World, rule: Rule, dt: number, pairs?: readonly Pair[]): void {
  computeForces(world, rule, pairs);
  const factor = rule.velocityFactor?.(world, dt) ?? 1;
  const { particles, fx, fy, width, height } = world;
  const removed: number[] = [];

  for (let i = 0; i < particles.length; i++) {
    const particle = particles[i];
    particle.vx = (particle.vx + (fx[i] / particle.mass) * dt) * factor;
    particle.vy = (particle.vy + (fy[i] / particle.mass) * dt) * factor;
    particle.x += particle.vx * dt;

    const nextY = particle.y + particle.vy * dt;
    if (rule.shouldRemove?.(world, i, nextY)) {
      removed.push(i);
      rule.onRemove?.(world, i);
      continue;
    }
    particle.y = nextY;

    const minX = particle.radius;
    const maxX = width - particle.radius;
    const minY = particle.radius;
    const maxY = height - particle.radius;

    if (particle.x < minX) {
      const incomingVelocity = particle.vx;
      particle.x = 2 * minX - particle.x;
      particle.vx = -incomingVelocity;
      rule.onWallHit?.(world, i, "left", incomingVelocity, 0);
    } else if (particle.x > maxX) {
      const incomingVelocity = particle.vx;
      const wallVelocity = world.rightWallVelocity ?? 0;
      particle.x = 2 * maxX - particle.x;
      particle.vx = 2 * wallVelocity - incomingVelocity;
      rule.onWallHit?.(world, i, "right", incomingVelocity, wallVelocity);
    }
    if (particle.y < minY) {
      particle.y = 2 * minY - particle.y;
      particle.vy = -particle.vy;
    } else if (particle.y > maxY) {
      particle.y = 2 * maxY - particle.y;
      particle.vy = -particle.vy;
    }
  }

  if (removed.length > 0) compact(world, removed, rule);
}
