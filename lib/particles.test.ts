import { describe, expect, it } from "vitest";
import {
  DT,
  MAX_ATTRACTION,
  MIN_ATTRACTION,
  crystalOrder,
  createSystem,
  meanLiquidTemperature,
  meanTemperature,
  setAttraction,
  setGiant,
  setTemperature,
  step,
  totalEnergy,
  type Mode,
  type System,
} from "./particles";

type Sample = { energy: number; temperature: number };

function seededRandom(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 0x100000000;
  };
}

function createTestSystem(seed: number, attraction = 1, count = 48): System {
  return createSystem(count, 10, 14, seededRandom(seed), attraction);
}

function advance(system: System, seconds: number, mode: Mode = "off", wind = false): void {
  const steps = Math.round(seconds / DT);
  for (let index = 0; index < steps; index += 1) step(system, DT, mode, wind);
}

function heatSamples(system: System, seconds: number, interval = 25): Sample[] {
  const samples: Sample[] = [];
  const steps = Math.round(seconds / DT);
  for (let index = 0; index < steps; index += 1) {
    step(system, DT, "heat");
    if (index % interval === 0) {
      samples.push({ energy: system.energySupplied, temperature: meanTemperature(system) });
    }
  }
  return samples;
}

function plateauCount(samples: Sample[]): number {
  const smoothed = samples.map((sample, index) => {
    const window = samples.slice(Math.max(0, index - 4), index + 1);
    return {
      energy: sample.energy,
      temperature: window.reduce((sum, item) => sum + item.temperature, 0) / window.length,
    };
  });
  const baseline =
    (smoothed[smoothed.length - 1].temperature - smoothed[0].temperature) /
    Math.max(smoothed[smoothed.length - 1].energy - smoothed[0].energy, Number.EPSILON);
  let plateaus = 0;
  let run = 0;

  for (let index = 1; index < smoothed.length; index += 1) {
    const slope =
      (smoothed[index].temperature - smoothed[index - 1].temperature) /
      Math.max(smoothed[index].energy - smoothed[index - 1].energy, Number.EPSILON);
    if (slope < baseline * 1.5) run += 1;
    else {
      if (run >= 6) plateaus += 1;
      run = 0;
    }
  }
  if (run >= 6) plateaus += 1;
  return plateaus;
}

describe("particles spec", () => {
  it("keeps total energy nearly constant with the heater off", () => {
    const system = createTestSystem(1);
    advance(system, 0.5);
    const before = totalEnergy(system);
    advance(system, 1);
    const after = totalEnergy(system);

    expect(Math.abs(after - before) / Math.max(1, Math.abs(before))).toBeLessThan(0.05);
  });

  it("forms an ordered crystal under slow cooling", () => {
    const system = createTestSystem(8);
    const before = crystalOrder(system);
    advance(system, 30, "cool");

    expect(crystalOrder(system)).toBeGreaterThan(before + 0.05);
  });

  it("shows two plateaus under slow heating", () => {
    const system = createTestSystem(3);
    advance(system, 30, "cool");
    const samples = heatSamples(system, 40);

    expect(plateauCount(samples)).toBeGreaterThanOrEqual(2);
  });

  it("melts and boils at higher temperatures with more attraction", () => {
    function transitionTemperatures(attraction: number) {
      const system = createTestSystem(4, attraction);
      setAttraction(system, attraction);
      advance(system, 6);
      setTemperature(system, 1);
      const solidOrder = crystalOrder(system);
      let melting: number | null = null;
      let boiling: number | null = null;

      for (let index = 0; index < Math.round(40 / DT); index += 1) {
        step(system, DT, "heat");
        const temperature = meanTemperature(system);
        if (melting === null && crystalOrder(system) < solidOrder * 0.9) melting = temperature;
        if (boiling === null && system.vaporCount > system.particles.length * 0.25) {
          boiling = temperature;
        }
        if (melting !== null && boiling !== null) break;
      }

      if (melting === null || boiling === null) throw new Error("Transition not reached");
      return { melting, boiling };
    }

    const weak = transitionTemperatures(MIN_ATTRACTION);
    const strong = transitionTemperatures(MAX_ATTRACTION);

    expect(strong.melting).toBeGreaterThan(weak.melting);
    expect(strong.boiling).toBeGreaterThan(weak.boiling);
  });

  it("cools the liquid when particles evaporate into free space", () => {
    const system = createTestSystem(5);
    advance(system, 8, "heat");
    const before = meanLiquidTemperature(system);
    advance(system, 2);

    expect(system.vaporCount).toBeGreaterThan(0);
    expect(meanLiquidTemperature(system)).toBeLessThan(before);
  });

  it("evaporates faster when wind is on", () => {
    function evaporationPerParticle(wind: boolean): number {
      const system = createTestSystem(6);
      advance(system, 12, "heat", wind);
      return system.evaporated / system.particles.length;
    }

    expect(evaporationPerParticle(true)).toBeGreaterThan(evaporationPerParticle(false));
  });

  it("jiggles a giant particle from particle collisions", () => {
    const jostled = createTestSystem(7, 1, 36);
    setGiant(jostled, true);
    const giantIndex = jostled.giantIndex;
    const startX = jostled.particles[giantIndex].x;
    const startY = jostled.particles[giantIndex].y;
    advance(jostled, 3);
    const jostledTravel = Math.hypot(
      jostled.particles[giantIndex].x - startX,
      jostled.particles[giantIndex].y - startY,
    );

    const isolated = createTestSystem(7, 1, 0);
    setGiant(isolated, true);
    const isolatedIndex = isolated.giantIndex;
    const isolatedStartX = isolated.particles[isolatedIndex].x;
    const isolatedStartY = isolated.particles[isolatedIndex].y;
    advance(isolated, 3);
    const isolatedTravel = Math.hypot(
      isolated.particles[isolatedIndex].x - isolatedStartX,
      isolated.particles[isolatedIndex].y - isolatedStartY,
    );

    expect(jostledTravel).toBeGreaterThan(isolatedTravel);
  });

  it("leaves a messy solid under fast cooling", () => {
    const slow = createTestSystem(2);
    const fast = createTestSystem(2);
    advance(slow, 12, "heat");
    advance(fast, 12, "heat");
    advance(slow, 45, "cool");
    advance(fast, 45, "fastCool");

    expect(crystalOrder(slow)).toBeGreaterThan(crystalOrder(fast) + 0.05);
  });
});
