import { describe, expect, it } from "vitest";
import {
  BALL_COUNT,
  DT,
  HIGHLIGHT_INDEX,
  createWaveSystem,
  displacementAt,
  estimateWavelength,
  pulseElapsed,
  pulseFrontIndex,
  setContinuous,
  startPulse,
  stepWave,
  type WaveSystem,
} from "./waves";

const FRONT_INDEX = BALL_COUNT - 4;
const WAVELENGTH_FROM = 5;
const WAVELENGTH_TO = 45;

function advanceTo(system: WaveSystem, targetTime: number, maxSeconds = 6): boolean {
  const limit = Math.round(maxSeconds / DT);
  for (let index = 0; index < limit && system.time < targetTime; index += 1) {
    stepWave(system, DT);
  }
  return system.time >= targetTime;
}

function advanceUntil(system: WaveSystem, done: () => boolean, maxSeconds = 6): boolean {
  const limit = Math.round(maxSeconds / DT);
  for (let index = 0; index < limit; index += 1) {
    stepWave(system, DT);
    if (done()) return true;
  }
  return false;
}

function measureWave(frequency: number) {
  const system = createWaveSystem(frequency, 3, "absorbing");
  setContinuous(system, true);

  const arrived = advanceUntil(system, () => Math.abs(displacementAt(system, FRONT_INDEX)) > 0.05);
  expect(arrived).toBe(true);

  const speed = (system.restX[FRONT_INDEX] - system.restX[0]) / system.time;
  advanceTo(system, 1.8);
  const wavelength = estimateWavelength(system, WAVELENGTH_FROM, WAVELENGTH_TO);

  return { speed, wavelength };
}

describe("sound waves", () => {
  it("sends a single pulse across the row and leaves the highlighted ball at rest", () => {
    const system = createWaveSystem(1.2, 3, "absorbing");
    startPulse(system);

    let highlightPeak = 0;
    const crossed = advanceUntil(system, () => {
      highlightPeak = Math.max(highlightPeak, Math.abs(displacementAt(system, HIGHLIGHT_INDEX)));
      return pulseFrontIndex(system, 0.02) >= FRONT_INDEX;
    }, 4);

    expect(crossed).toBe(true);
    expect(highlightPeak).toBeGreaterThan(0.1);

    advanceTo(system, system.time + 0.75);

    expect(Math.abs(displacementAt(system, HIGHLIGHT_INDEX))).toBeLessThan(0.05);
    expect(Math.abs(system.particles[HIGHLIGHT_INDEX].vx)).toBeLessThan(0.5);
    expect(pulseElapsed(system)).toBeGreaterThan(1 / system.frequency);
    expect(Math.abs(displacementAt(system, 0))).toBeLessThan(1e-9);
  });

  it("keeps wave speed within 5% when frequency doubles", () => {
    const low = measureWave(1.2);
    const high = measureWave(2.4);

    const averageSpeed = (low.speed + high.speed) / 2;
    expect(Math.abs(low.speed - high.speed) / averageSpeed).toBeLessThanOrEqual(0.05);

    expect(low.wavelength).toBeGreaterThan(0);
    expect(high.wavelength).toBeGreaterThan(0);
    expect(high.wavelength / low.wavelength).toBeCloseTo(0.5, 1);
  });
});
