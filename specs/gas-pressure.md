# The air pushes

## Phenomenon
- Gas particles fly fast and hit everything around them
- Each hit on a wall is a tiny push
- Pressure is the sum of the pushes divided by the wall size

## Proposal
- A box of gas with a movable wall (piston)
- The gauge only adds up the hits: no ready-made pressure formula
- The gas laws appear by themselves

## Model
- Particles move in straight lines, no attraction
- Particle-particle hits: elastic, like billiard balls
- Wall hit: flip the perpendicular speed; push = 2 * m * |v⊥|
- Moving piston: particles bounce back faster (or slower if it retreats)
- Pressure = sum of pushes / (wall length * time), averaged every 0.5 s
- Temperature in kelvin, from the mean kinetic energy
- Uses `step(world, rule, dt)` from `lib/engine.ts`

## Controls
- Piston (drag slow or fast), heater, pump (add / remove particles)
- Two-chamber mode with a free divider
- Show: pressure gauge, volume, thermometer (K), P × V graph

## Simplifications
- Ideal gas: no attraction, tiny particles
- Flat world, a few hundred particles
- Walls do not take energy

## Tests
- [x] Fixed temperature, half the volume: pressure doubles (±10%)
- [x] Fast piston push: temperature rises
- [ ] 300 K → 600 K, same volume: pressure doubles (±10%)
- [x] Double the particles: pressure doubles (±10%)
- [x] Two chambers, one empty: the divider moves to the empty side
- [x] Equal chambers: divider stays near the middle
- [x] Remove almost all particles: pressure ≈ 0
