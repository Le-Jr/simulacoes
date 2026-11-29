import { describe, expect, it } from "vitest";
import {
  BALL_COUNT,
  DT,
  DEFAULT_AMPLITUDE,
  DEFAULT_FREQUENCY,
  FREQUENCY_MAX,
  FREQUENCY_MIN,
  HIGHLIGHT_INDEX,
  createWaveSystem,
  displacementAt,
  eraseSprings,
  estimateWavelength,
  pulseCrossingElapsed,
  pulseElapsed,
  pulseFrontIndex,
  resonanceFrequency,
  setContinuous,
  startPulse,
  stepWave,
  type Medium,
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

describe("wave shape measurements", () => {
  function measureWavelengthFor(frequency: number): number {
    const system = createWaveSystem(frequency, 3, "absorbing");
    setContinuous(system, true);

    const arrived = advanceUntil(
      system,
      () => Math.abs(displacementAt(system, FRONT_INDEX)) > 0.05,
    );
    expect(arrived).toBe(true);

    return estimateWavelength(system, WAVELENGTH_FROM, WAVELENGTH_TO);
  }

  function measureAmplitude(amplitude: number) {
    const system = createWaveSystem(1.2, amplitude, "absorbing");
    setContinuous(system, true);

    const threshold = amplitude * 0.05;
    const arrived = advanceUntil(
      system,
      () => Math.abs(displacementAt(system, FRONT_INDEX)) > threshold,
    );
    expect(arrived).toBe(true);

    advanceTo(system, system.time + 0.5);
    let peak = 0;
    for (let index = WAVELENGTH_FROM; index <= WAVELENGTH_TO; index += 1) {
      peak = Math.max(peak, Math.abs(displacementAt(system, index)));
    }

    return { peak, wavelength: estimateWavelength(system, WAVELENGTH_FROM, WAVELENGTH_TO) };
  }

  it("halves the wavelength when the frequency doubles", () => {
    const low = measureWavelengthFor(1.2);
    const high = measureWavelengthFor(2.4);

    expect(low).toBeGreaterThan(0);
    expect(high).toBeGreaterThan(0);
    expect(high / low).toBeCloseTo(0.5, 1);
  });

  it("increases motion but keeps the wavelength when amplitude grows", () => {
    const small = measureAmplitude(1);
    const large = measureAmplitude(3);

    expect(large.peak / small.peak).toBeGreaterThan(2);
    expect(large.wavelength / small.wavelength).toBeCloseTo(1, 1);
  });
});

describe("media and crossing stopwatch", () => {
  function crossingTime(medium: Medium): number {
    const system = createWaveSystem(1.2, 3, "absorbing", medium);
    startPulse(system);

    const crossed = advanceUntil(system, () => pulseCrossingElapsed(system) !== null, 4);
    expect(crossed).toBe(true);

    const crossing = pulseCrossingElapsed(system);
    if (crossing === null) throw new Error("pulse did not cross the row");
    return crossing;
  }

  it("carries a pulse much faster in steel than in air", () => {
    const air = crossingTime("air");
    const steel = crossingTime("steel");

    expect(air).toBeGreaterThan(0);
    expect(steel).toBeGreaterThan(0);
    expect(air / steel).toBeGreaterThan(3);
  });
});

describe("fixed ends resonance", () => {
  function peakAt(frequency: number): number {
    const system = createWaveSystem(frequency, 3, "fixed");
    setContinuous(system, true);
    advanceTo(system, 12, 13);

    let peak = 0;
    const limit = Math.round(3 / DT);
    for (let index = 0; index < limit; index += 1) {
      stepWave(system, DT);
      peak = Math.max(peak, Math.abs(displacementAt(system, HIGHLIGHT_INDEX)));
    }
    return peak;
  }

  it("resonates at the predicted frequencies with both ends fixed", () => {
    const reference = createWaveSystem(DEFAULT_FREQUENCY, DEFAULT_AMPLITUDE, "fixed");

    for (const mode of [5, 7]) {
      const frequency = resonanceFrequency(reference, mode);
      expect(frequency).toBeGreaterThan(FREQUENCY_MIN);
      expect(frequency).toBeLessThan(FREQUENCY_MAX);

      const peak = peakAt(frequency);
      expect(peakAt(frequency - 0.1)).toBeLessThan(peak / 2);
      expect(peakAt(frequency + 0.1)).toBeLessThan(peak / 2);
    }
  });
});

describe("vacuum gap", () => {
  it("does not let a pulse cross an erased stretch", () => {
    const system = createWaveSystem(1.2, 3, "absorbing");
    startPulse(system);
    eraseSprings(system, 20, 24);

    const beforeGap = 19;
    const afterGap = 26;
    let beforePeak = 0;

    const reachedGap = advanceUntil(system, () => {
      beforePeak = Math.max(beforePeak, Math.abs(displacementAt(system, beforeGap)));
      return pulseFrontIndex(system, 0.02) >= beforeGap;
    }, 4);

    expect(reachedGap).toBe(true);
    expect(beforePeak).toBeGreaterThan(0.02);

    advanceTo(system, system.time + 1.5);

    let afterPeak = 0;
    for (let index = afterGap; index < BALL_COUNT; index += 1) {
      afterPeak = Math.max(afterPeak, Math.abs(displacementAt(system, index)));
    }
    expect(afterPeak).toBeLessThan(0.02);
  });
});
