# Waves and sound

## Phenomenon
- Sound is a vibration passed from neighbor to neighbor
- The wave travels; each piece only goes back and forth
- v = wavelength * frequency; stiffer media carry the wave faster

## Proposal
- A row of about 60 balls joined by springs; ball 0 is the source
- The wave appears from the springs, never drawn with a sine curve

## Model
- Springs between neighbors (i, i+1): F = k * stretch
- Reuse `step(world, rule, dt)` from `lib/engine.ts` with the pair list
- Source: only ball 0 moves with `Math.sin`
- Ends: fixed (never moves), free (one neighbor), absorbing (damped tail)
- Medium: air, water, steel change k and mass

## Controls
- Frequency, amplitude, single pulse, medium, air temperature
- End type, erase a stretch (vacuum), sound on (only after a click)
- Show: highlighted ball, ruler for the wavelength, pulse stopwatch
- Two drawing modes: side to side and as a curve

## Simplifications
- One row of balls; speeds scaled to fit the screen

## Tests
- [ ] Single pulse: it crosses the row; the highlighted ball returns to rest
- [ ] Double the frequency: half the wavelength, same speed (±5%)
- [ ] Bigger amplitude: bigger motion, same wavelength
- [ ] Air → steel: a much faster wave
- [ ] Both ends fixed: resonance at the right frequencies
- [ ] Erase a stretch: the wave does not cross it
