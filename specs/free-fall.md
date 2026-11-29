# Fall and launch 3D

## Phenomenon
- Weight pulls everything down: P = m * g
- Without air, all masses fall together
- A launch mixes steady sideways motion with the fall: a parabola
- With air, drag grows with speed until it balances the weight

## Proposal
- A 3D scene (Three.js) with a launcher, a floor grid and distance marks
- Launch an object and watch the trail, the velocity arrows and the panel
- The curve comes from small steps, never from a parabola formula

## Model
- Physics in `lib/fall.ts`, pure TypeScript, no Three.js inside
- Every step (dt = 1/240 s): a = F / m; v += a * dt; x += v * dt (x and y)
- Weight only in y, down; air drag = k * |v| * v, against the motion
- Ground: find the exact landing point between the last two steps
- 1 unit in the scene = 1 meter

## Controls
- Height, angle (0° to 90°), speed, mass, shape (changes k)
- Air on/off, planet: Earth 10, Moon 1.6, Jupiter 25 (m/s²)
- Show: trail, velocity arrows (total, x and y), panel
  (time, range, max height, speed), v × t graph
- Camera: orbit and zoom; button "Vista lateral" to reset

## Simplifications
- No wind, no spin, flat ground, constant g

## Tests (Vitest, tolerance ±0.1 unless noted)
- [ ] No air, g = 10: 1 s → 10 m/s and 5 m fallen
- [ ] 2 s → 20 m/s and 20 m · 3 s → 30 m/s and 45 m
- [ ] 1 kg and 100 kg land at the same time (no air)
- [ ] From the ground (height 0), no air: 45° goes farthest;
      30° and 60° land at the same distance (±1%)
- [ ] With air: speed stops growing (terminal speed)
- [ ] On the Moon: slower fall and longer range
