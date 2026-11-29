import { describe, expect, it } from "vitest";
import {
  DT,
  PLANET_GRAVITIES,
  SLOW_TIME_SCALE,
  TRAIL_INTERVAL,
  createFallState,
  distanceFallen,
  dropFall,
  resetFall,
  stepFall,
  type FallState,
} from "./fall";

function advance(state: FallState, seconds: number): void {
  const steps = Math.round(seconds / DT);
  for (let index = 0; index < steps; index += 1) stepFall(state);
}

function droppedState(): FallState {
  const state = createFallState();
  dropFall(state);
  return state;
}

function launchRange(angleDeg: number, speed: number): number {
  const state = createFallState({ height: 0, angleDeg, speed });
  dropFall(state);

  for (let index = 0; index < 10000 && !state.landed; index += 1) stepFall(state);
  if (!state.landing) throw new Error("Launch did not land");

  return state.landing.x;
}

describe("free fall", () => {
  it("reaches 10 m/s and 5 m after one second", () => {
    const state = droppedState();
    advance(state, 1);

    expect(state.time).toBeCloseTo(1, 1);
    expect(state.velocity).toBeCloseTo(10, 1);
    expect(distanceFallen(state)).toBeCloseTo(5, 1);
    expect(state.landed).toBe(false);
  });

  it("lands at 20 m with 20 m/s after two seconds", () => {
    const state = droppedState();
    advance(state, 2);

    expect(state.time).toBeCloseTo(2, 1);
    expect(state.velocity).toBeCloseTo(20, 1);
    expect(distanceFallen(state)).toBeCloseTo(20, 1);
    expect(state.height).toBeCloseTo(0, 1);
    expect(state.landed).toBe(true);
  });

  it("makes each trail gap larger than the previous one", () => {
    const state = droppedState();
    advance(state, 2);
    const gaps = state.trail.slice(1).map((height, index) => state.trail[index] - height);

    expect(state.trail.length).toBe(Math.round(2 / TRAIL_INTERVAL) + 1);
    expect(gaps.length).toBeGreaterThan(1);
    for (let index = 1; index < gaps.length; index += 1) {
      expect(gaps[index]).toBeGreaterThan(gaps[index - 1]);
    }
  });

  it("keeps the same numbers in slow motion at the same simulated time", () => {
    const normal = droppedState();
    const slow = droppedState();

    for (let index = 0; index < Math.round(1 / DT); index += 1) stepFall(normal);
    for (let index = 0; index < Math.round((4 * SLOW_TIME_SCALE) / DT); index += 1) {
      stepFall(slow);
    }

    expect(slow.time).toBeCloseTo(normal.time, 1);
    expect(slow.velocity).toBeCloseTo(normal.velocity, 1);
    expect(distanceFallen(slow)).toBeCloseTo(distanceFallen(normal), 1);
  });

  it("puts everything back at the start on reset", () => {
    const state = droppedState();
    advance(state, 1);
    resetFall(state);

    expect(state.time).toBe(0);
    expect(state.velocity).toBe(0);
    expect(state.height).toBe(20);
    expect(state.steps).toBe(0);
    expect(state.running).toBe(false);
    expect(state.landed).toBe(false);
    expect(state.trail).toEqual([]);
  });

  it("sends 45 degrees farthest and ties 30 and 60 degrees from the ground", () => {
    const speed = 20;
    const range30 = launchRange(30, speed);
    const range45 = launchRange(45, speed);
    const range60 = launchRange(60, speed);
    const average = (range30 + range60) / 2;

    expect(range45).toBeGreaterThan(range30 * 1.01);
    expect(range45).toBeGreaterThan(range60 * 1.01);
    expect(Math.abs(range30 - range60) / average).toBeLessThanOrEqual(0.01);
  });

  it("stops growing at terminal speed with air", () => {
    const state = createFallState({ height: 500, air: true });
    dropFall(state);
    advance(state, 20);
    const earlierSpeed = state.velocity;
    advance(state, 1);

    expect(state.landed).toBe(false);
    expect(state.velocity).toBeGreaterThan(10);
    expect(Math.abs(state.velocity - earlierSpeed)).toBeLessThan(0.1);
  });

  it("lands 1 kg and 100 kg together without air", () => {
    const light = createFallState({ mass: 1 });
    const heavy = createFallState({ mass: 100 });
    dropFall(light);
    dropFall(heavy);
    advance(light, 2);
    advance(heavy, 2);

    expect(light.landed).toBe(true);
    expect(heavy.landing).toEqual(light.landing);
  });

  it("falls slower and reaches farther on the Moon", () => {
    const earthFall = createFallState();
    const moonFall = createFallState({ gravity: PLANET_GRAVITIES.moon });
    dropFall(earthFall);
    dropFall(moonFall);
    advance(earthFall, 1);
    advance(moonFall, 1);

    expect(moonFall.velocity).toBeLessThan(earthFall.velocity);
    expect(distanceFallen(moonFall)).toBeLessThan(distanceFallen(earthFall));

    const earthLaunch = createFallState({ height: 0, angleDeg: 45, speed: 20 });
    const moonLaunch = createFallState({
      height: 0,
      angleDeg: 45,
      speed: 20,
      gravity: PLANET_GRAVITIES.moon,
    });
    dropFall(earthLaunch);
    dropFall(moonLaunch);

    for (
      let index = 0;
      index < 20000 && (!earthLaunch.landed || !moonLaunch.landed);
      index += 1
    ) {
      stepFall(earthLaunch);
      stepFall(moonLaunch);
    }

    expect(earthLaunch.landing).not.toBeNull();
    expect(moonLaunch.landing).not.toBeNull();
    expect(moonLaunch.landing!.time).toBeGreaterThan(earthLaunch.landing!.time);
    expect(moonLaunch.landing!.x).toBeGreaterThan(earthLaunch.landing!.x);
  });
});
