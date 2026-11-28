# Particles in motion

## Phenomenon
- Matter is made of particles that never stop moving
- Close particles attract; too close, they push each other away
- Temperature is the average agitation of the particles
- Solid, liquid and gas are the same particles, more or less agitated

## Proposal
- A 2D box with about 200 particles
- Heat and cool: solid, liquid and gas appear by themselves,
  never drawn or switched by hand

## Model
- Particle: position, velocity, mass, radius
- Pairs closer than a cutoff interact with a Lennard-Jones-like force:
  strong push when overlapping, weak pull a bit farther, zero beyond the cutoff
- Motion: a = F / m; v += a * dt; x += v * dt (fixed dt)
- Walls: particles bounce back with no energy loss
- Temperature: mean kinetic energy, m * v² / 2
- Heater: multiply all speeds by a factor near 1 each step
- Wind: remove vapor particles that reach the top
- Neighbor grid so only nearby pairs are checked

## Controls
- Heat / cool buttons, attraction strength slider
- Wind toggle, giant particle toggle, pause, slow motion
- Show: thermometer, temperature × energy-supplied graph,
  vapor counter, total energy
- Colors by speed: blue = slow, red = fast

## Simplifications
- Flat world, a few hundred particles
- Same attraction in every direction
- The heater changes speeds directly

## Tests
- [ ] Heater off: total energy stays constant (small wobble is fine)
- [ ] Slow cooling: an ordered crystal appears
- [ ] Slow heating: two plateaus on the graph (melting, boiling)
- [ ] More attraction: melts and boils at higher temperatures
- [ ] Free space above the liquid: the liquid cools down
- [ ] Wind on: evaporation speeds up
- [ ] Giant particle: random jiggle (Brownian motion)
- [ ] Fast cooling: a messy solid, no crystal
