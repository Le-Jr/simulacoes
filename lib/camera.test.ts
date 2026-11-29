import { describe, expect, it } from "vitest";
import { fitDistance, trajectoryBounds } from "./camera";
import { createFallState, dropFall, stepFall } from "./fall";

function simulate(setup: Parameters<typeof createFallState>[0]) {
  const state = createFallState(setup);
  dropFall(state);
  for (let index = 0; index < 20000 && !state.landed; index += 1) stepFall(state);
  if (!state.landing) throw new Error("Launch did not land");
  return state;
}

describe("camera bounds", () => {
  it("contains every trajectory point, including the landing point", () => {
    const state = simulate({ height: 20, angleDeg: 45, speed: 20, gravity: 10 });
    const bounds = trajectoryBounds(state.trailPoints, state.landing);
    const landing = state.landing!;

    for (const point of state.trailPoints) {
      expect(point.x).toBeGreaterThanOrEqual(bounds.min.x - 1e-9);
      expect(point.x).toBeLessThanOrEqual(bounds.max.x + 1e-9);
      expect(point.y).toBeGreaterThanOrEqual(bounds.min.y - 1e-9);
      expect(point.y).toBeLessThanOrEqual(bounds.max.y + 1e-9);
    }

    expect(landing.x).toBeGreaterThanOrEqual(bounds.min.x - 1e-9);
    expect(landing.x).toBeLessThanOrEqual(bounds.max.x + 1e-9);
    expect(landing.y).toBeGreaterThanOrEqual(bounds.min.y - 1e-9);
    expect(landing.y).toBeLessThanOrEqual(bounds.max.y + 1e-9);
    expect(bounds.min.y).toBeLessThanOrEqual(0);
  });
});

describe("camera fit distance", () => {
  it("grows when the trajectory grows (Moon > Earth > Jupiter, same launch)", () => {
    const setup = { height: 20, angleDeg: 45, speed: 20 };
    const moon = simulate({ ...setup, gravity: 1.6 });
    const earth = simulate({ ...setup, gravity: 10 });
    const jupiter = simulate({ ...setup, gravity: 25 });
    const aspect = 16 / 9;
    const fov = 50;

    const moonDistance = fitDistance(trajectoryBounds(moon.trailPoints, moon.landing), fov, aspect);
    const earthDistance = fitDistance(trajectoryBounds(earth.trailPoints, earth.landing), fov, aspect);
    const jupiterDistance = fitDistance(
      trajectoryBounds(jupiter.trailPoints, jupiter.landing),
      fov,
      aspect,
    );

    expect(moonDistance).toBeGreaterThan(earthDistance);
    expect(earthDistance).toBeGreaterThan(jupiterDistance);
  });
});
