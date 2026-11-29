"use client";

import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  AIR_TEMPERATURE_MAX_C,
  AIR_TEMPERATURE_MIN_C,
  AMPLITUDE_MAX,
  AMPLITUDE_MIN,
  BALL_COUNT,
  DT,
  DEFAULT_AMPLITUDE,
  DEFAULT_FREQUENCY,
  DEFAULT_MEDIUM,
  DEFAULT_TEMPERATURE_C,
  FREQUENCY_MAX,
  FREQUENCY_MIN,
  HIGHLIGHT_INDEX,
  SPACING,
  SPRING_COUNT,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  createWaveSystem,
  displacementAt,
  eraseSprings,
  isSpringRemoved,
  pulseCrossingElapsed,
  pulseElapsed,
  pulseFrontIndex,
  resetWaves,
  setAirTemperature,
  setAmplitude,
  setContinuous,
  setEndType,
  setFrequency,
  setMedium as setWaveMedium,
  startPulse,
  stepWave,
  type EndType,
  type Medium,
  type WaveSystem,
} from "@/lib/waves";

const STEPS_PER_SECOND = Math.round(1 / DT);
const MAX_STEPS_PER_FRAME = 8;
const PANEL_INTERVAL_MS = 100;
const TAU = Math.PI * 2;
const SPRING_SEGMENTS = 4;
const SPRING_HEIGHT = 3;
const RULER_MIN_SPAN = SPACING * 2;
const RULER_HIT_ZONE = 16;
const RULER_TOP = 30;
const RULER_BOTTOM = WORLD_HEIGHT - 30;
const RULER_LABEL_Y = 18;
const SOUND_GAIN = 0.05;
const SOUND_FREQUENCY_SCALE = 220;

type DrawMode = "side" | "curve";
type Ruler = { start: number; end: number };
type RulerDrag = "start" | "end" | "ruler" | null;
type ViewPoint = { x: number; y: number };

type Panel = {
  elapsed: number;
  crossing: number | null;
  highlightDisplacement: number;
  front: number;
};

type ReadingProps = {
  label: string;
  value: string;
};

const drawOptions: { value: DrawMode; label: string }[] = [
  { value: "side", label: "Lado a lado" },
  { value: "curve", label: "Curva" },
];

const endOptions: { value: EndType; label: string }[] = [
  { value: "fixed", label: "Fixas" },
  { value: "free", label: "Livre" },
  { value: "absorbing", label: "Absorvente" },
];

const mediumOptions: { value: Medium; label: string }[] = [
  { value: "air", label: "Ar" },
  { value: "water", label: "Água" },
  { value: "steel", label: "Aço" },
];

const timeFormat = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const displacementFormat = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
});
const rulerFormat = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const temperatureFormat = new Intl.NumberFormat("pt-BR", {
  maximumFractionDigits: 0,
});

function buttonClass(active: boolean): string {
  return `rounded-lg border px-3 py-2.5 font-mono text-xs tracking-wide transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:text-sm ${
    active
      ? "border-primary bg-primary/15 text-primary"
      : "border-primary/35 bg-background/40 text-foreground/75 hover:border-secondary hover:text-secondary"
  }`;
}

function Reading({ label, value }: ReadingProps) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-xs uppercase tracking-widest text-foreground/70">{label}</dt>
      <dd className="font-mono text-lg text-foreground">{value}</dd>
    </div>
  );
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

function worldXFromPointer(canvas: HTMLCanvasElement, clientX: number): number {
  const rect = canvas.getBoundingClientRect();
  return ((clientX - rect.left) / rect.width) * WORLD_WIDTH;
}

function nearestRulerHandle(ruler: Ruler, x: number): RulerDrag {
  const startDistance = Math.abs(x - ruler.start);
  const endDistance = Math.abs(x - ruler.end);
  if (Math.min(startDistance, endDistance) <= RULER_HIT_ZONE) {
    return startDistance <= endDistance ? "start" : "end";
  }
  if (x > Math.min(ruler.start, ruler.end) && x < Math.max(ruler.start, ruler.end)) {
    return "ruler";
  }
  return null;
}

function viewPoint(system: WaveSystem, index: number, mode: DrawMode): ViewPoint {
  const particle = system.particles[index];
  if (mode === "curve") {
    return { x: system.restX[index], y: WORLD_HEIGHT / 2 + displacementAt(system, index) };
  }
  return { x: particle.x, y: particle.y };
}

function drawSpring(
  ctx: CanvasRenderingContext2D,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
): void {
  ctx.beginPath();
  ctx.moveTo(fromX, fromY);
  for (let segment = 1; segment < SPRING_SEGMENTS; segment += 1) {
    const amount = segment / SPRING_SEGMENTS;
    ctx.lineTo(
      fromX + (toX - fromX) * amount,
      fromY + (toY - fromY) * amount + (segment % 2 === 0 ? SPRING_HEIGHT : -SPRING_HEIGHT),
    );
  }
  ctx.lineTo(toX, toY);
  ctx.stroke();
}

function drawRuler(
  ctx: CanvasRenderingContext2D,
  ruler: Ruler,
  hover: RulerDrag,
  monoFont: string,
): void {
  ctx.save();
  ctx.strokeStyle = "#FFB347";
  ctx.fillStyle = "#FFB347";
  ctx.lineWidth = hover === "ruler" ? 3 : 2;
  ctx.setLineDash([5, 5]);
  for (const x of [ruler.start, ruler.end]) {
    ctx.beginPath();
    ctx.moveTo(x, RULER_TOP);
    ctx.lineTo(x, RULER_BOTTOM);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(ruler.start, RULER_TOP);
  ctx.lineTo(ruler.end, RULER_TOP);
  ctx.stroke();

  for (const [handle, x] of [
    ["start", ruler.start],
    ["end", ruler.end],
  ] as const) {
    const size = hover === handle ? 9 : 7;
    ctx.fillRect(x - size / 2, RULER_TOP - size / 2, size, size);
  }

  const label = `λ ${rulerFormat.format(Math.abs(ruler.end - ruler.start))} u`;
  const middle = (ruler.start + ruler.end) / 2;
  ctx.font = `12px ${monoFont}`;
  ctx.textAlign = "center";
  const labelWidth = ctx.measureText(label).width;
  ctx.fillStyle = "#071A14";
  ctx.fillRect(middle - labelWidth / 2 - 6, RULER_LABEL_Y - 13, labelWidth + 12, 18);
  ctx.fillStyle = "#FFB347";
  ctx.fillText(label, middle, RULER_LABEL_Y);
  ctx.restore();
}

function draw(
  ctx: CanvasRenderingContext2D,
  system: WaveSystem,
  monoFont: string,
  mode: DrawMode,
  ruler: Ruler,
  rulerHover: RulerDrag,
): void {
  ctx.fillStyle = "#071A14";
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

  if (system.endType === "absorbing") {
    const start = system.restX[BALL_COUNT - 10];
    ctx.fillStyle = "rgba(0, 197, 83, 0.08)";
    ctx.fillRect(start - 8, 0, WORLD_WIDTH - start, WORLD_HEIGHT);
  }

  ctx.strokeStyle = "rgba(0, 255, 106, 0.16)";
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 8]);
  ctx.beginPath();
  ctx.moveTo(system.restX[0], WORLD_HEIGHT / 2);
  ctx.lineTo(system.restX[BALL_COUNT - 1], WORLD_HEIGHT / 2);
  ctx.stroke();
  ctx.setLineDash([]);

  if (system.endType === "fixed") {
    ctx.strokeStyle = "rgba(0, 255, 106, 0.55)";
    ctx.lineWidth = 2;
    for (const index of [0, BALL_COUNT - 1]) {
      const end = viewPoint(system, index, mode);
      ctx.beginPath();
      ctx.moveTo(end.x, end.y - 18);
      ctx.lineTo(end.x, end.y + 18);
      ctx.stroke();
    }
  }

  ctx.strokeStyle = "rgba(0, 197, 83, 0.8)";
  ctx.lineWidth = 1.5;
  ctx.lineJoin = "round";
  for (let index = 0; index < BALL_COUNT - 1; index += 1) {
    if (isSpringRemoved(system, index)) continue;
    const first = viewPoint(system, index, mode);
    const second = viewPoint(system, index + 1, mode);
    drawSpring(ctx, first.x, first.y, second.x, second.y);
  }

  system.particles.forEach((particle, index) => {
    const point = viewPoint(system, index, mode);
    const highlighted = index === HIGHLIGHT_INDEX;
    ctx.fillStyle = index === 0 ? "#00FF6A" : highlighted ? "#FFB347" : "#F5F7EF";
    if (highlighted) {
      ctx.shadowColor = "#FFB347";
      ctx.shadowBlur = 14;
    }

    ctx.beginPath();
    ctx.arc(point.x, point.y, particle.radius + (highlighted ? 1 : 0), 0, TAU);
    ctx.fill();
    ctx.shadowBlur = 0;

    if (!highlighted) {
      ctx.strokeStyle = "rgba(0, 255, 106, 0.35)";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  });

  const source = viewPoint(system, system.sourceIndex, mode);
  ctx.fillStyle = "rgba(0, 255, 106, 0.85)";
  ctx.font = `12px ${monoFont}`;
  ctx.textAlign = "center";
  ctx.fillText("fonte", source.x, source.y - 16);
  drawRuler(ctx, ruler, rulerHover, monoFont);
}

export default function WaveSim() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const systemRef = useRef<WaveSystem | null>(null);
  const continuousRef = useRef(true);
  const pausedRef = useRef(false);
  const drawModeRef = useRef<DrawMode>("side");
  const rulerRef = useRef<Ruler>({ start: 95, end: 345 });
  const rulerDragRef = useRef<RulerDrag>(null);
  const rulerDragOffsetRef = useRef(0);
  const rulerHoverRef = useRef<RulerDrag>(null);
  const eraseModeRef = useRef(false);
  const eraseDragRef = useRef(false);
  const lastEraseIndexRef = useRef<number | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const oscillatorRef = useRef<OscillatorNode | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const [continuous, setContinuousSource] = useState(true);
  const [paused, setPaused] = useState(false);
  const [drawMode, setDrawModeState] = useState<DrawMode>("side");
  const [rulerReading, setRulerReading] = useState(250);
  const [rulerHover, setRulerHover] = useState<RulerDrag>(null);
  const [eraseMode, setEraseMode] = useState(false);
  const [soundOn, setSoundOn] = useState(false);
  const [frequency, setFrequencyState] = useState(DEFAULT_FREQUENCY);
  const [amplitude, setAmplitudeState] = useState(DEFAULT_AMPLITUDE);
  const [medium, setMediumState] = useState<Medium>(DEFAULT_MEDIUM);
  const [temperatureC, setTemperatureState] = useState(DEFAULT_TEMPERATURE_C);
  const [endType, setEndTypeState] = useState<EndType>("absorbing");
  const [panel, setPanel] = useState<Panel>({
    elapsed: 0,
    crossing: null,
    highlightDisplacement: 0,
    front: 0,
  });

  const stopSound = async () => {
    const oscillator = oscillatorRef.current;
    const gain = gainRef.current;
    const context = audioContextRef.current;
    oscillatorRef.current = null;
    gainRef.current = null;
    audioContextRef.current = null;
    if (oscillator) {
      try {
        oscillator.stop();
      } catch {}
      try {
        oscillator.disconnect();
      } catch {}
    }
    if (gain) {
      try {
        gain.disconnect();
      } catch {}
    }
    if (context) {
      try {
        await context.close();
      } catch {}
    }
  };

  useEffect(() => {
    return () => {
      void stopSound();
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(WORLD_WIDTH * ratio);
    canvas.height = Math.round(WORLD_HEIGHT * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);

    const monoFont =
      getComputedStyle(canvas).getPropertyValue("--font-mono").trim() || "monospace";
    const system = createWaveSystem();
    systemRef.current = system;
    rulerRef.current = { start: system.restX[5], end: system.restX[30] };
    setRulerReading(system.restX[30] - system.restX[5]);
    setContinuous(system, true);

    let frameId = 0;
    let previous = performance.now();
    let accumulator = 0;
    let lastPanelUpdate = 0;

    const frame = (now: number) => {
      const elapsed = Math.min((now - previous) / 1000, 0.05);
      previous = now;

      if (!pausedRef.current) {
        accumulator += elapsed * STEPS_PER_SECOND;
        let steps = 0;
        while (accumulator >= 1 && steps < MAX_STEPS_PER_FRAME) {
          stepWave(system, DT);
          accumulator -= 1;
          steps += 1;
        }
        if (accumulator > MAX_STEPS_PER_FRAME) accumulator = 0;
      }

      draw(ctx, system, monoFont, drawModeRef.current, rulerRef.current, rulerHoverRef.current);

      if (now - lastPanelUpdate >= PANEL_INTERVAL_MS) {
        lastPanelUpdate = now;
        setPanel({
          elapsed: pulseElapsed(system),
          crossing: pulseCrossingElapsed(system),
          highlightDisplacement: displacementAt(system, HIGHLIGHT_INDEX),
          front: pulseFrontIndex(system),
        });
      }

      frameId = requestAnimationFrame(frame);
    };

    frameId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(frameId);
      systemRef.current = null;
    };
  }, []);

  const changeDrawMode = (next: DrawMode) => {
    drawModeRef.current = next;
    setDrawModeState(next);
  };

  const updateRulerFromPointer = (target: Exclude<RulerDrag, null>, x: number) => {
    const system = systemRef.current;
    if (!system) return;

    const minimum = system.restX[0];
    const maximum = system.restX[BALL_COUNT - 1];
    const current = rulerRef.current;

    if (target === "start") {
      rulerRef.current = {
        ...current,
        start: clamp(x, minimum, current.end - RULER_MIN_SPAN),
      };
    } else if (target === "end") {
      rulerRef.current = {
        ...current,
        end: clamp(x, current.start + RULER_MIN_SPAN, maximum),
      };
    } else {
      const span = current.end - current.start;
      const start = clamp(x - rulerDragOffsetRef.current, minimum, maximum - span);
      rulerRef.current = { start, end: start + span };
    }

    setRulerReading(rulerRef.current.end - rulerRef.current.start);
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!systemRef.current) return;
    if (eraseModeRef.current) {
      eraseDragRef.current = true;
      lastEraseIndexRef.current = null;
      event.currentTarget.setPointerCapture(event.pointerId);
      eraseAtPointer(event.currentTarget, event.clientX);
      return;
    }

    const x = worldXFromPointer(event.currentTarget, event.clientX);
    const target = nearestRulerHandle(rulerRef.current, x);
    if (!target) return;

    rulerDragRef.current = target;
    rulerDragOffsetRef.current = target === "ruler" ? x - rulerRef.current.start : 0;
    rulerHoverRef.current = target;
    setRulerHover(target);
    event.currentTarget.setPointerCapture(event.pointerId);
    updateRulerFromPointer(target, x);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (eraseDragRef.current) {
      eraseAtPointer(event.currentTarget, event.clientX);
      return;
    }
    if (eraseModeRef.current) return;

    const x = worldXFromPointer(event.currentTarget, event.clientX);
    if (rulerDragRef.current) {
      updateRulerFromPointer(rulerDragRef.current, x);
      return;
    }

    const target = nearestRulerHandle(rulerRef.current, x);
    if (target !== rulerHoverRef.current) {
      rulerHoverRef.current = target;
      setRulerHover(target);
    }
  };

  const handlePointerEnd = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (
      (rulerDragRef.current || eraseDragRef.current) &&
      event.currentTarget.hasPointerCapture(event.pointerId)
    ) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    eraseDragRef.current = false;
    lastEraseIndexRef.current = null;
    rulerDragRef.current = null;
    rulerHoverRef.current = null;
    setRulerHover(null);
  };

  const springIndexFromPointer = (canvas: HTMLCanvasElement, clientX: number): number => {
    const worldX = worldXFromPointer(canvas, clientX);
    const system = systemRef.current;
    const first = system ? system.restX[0] : 45;
    return clamp(Math.floor((worldX - first) / SPACING), 0, SPRING_COUNT - 1);
  };

  const eraseAtPointer = (canvas: HTMLCanvasElement, clientX: number) => {
    const system = systemRef.current;
    if (!system) return;
    const index = springIndexFromPointer(canvas, clientX);
    const last = lastEraseIndexRef.current;
    eraseSprings(system, last ?? index, index);
    lastEraseIndexRef.current = index;
  };

  const changeFrequency = (event: ChangeEvent<HTMLInputElement>) => {
    const value = Number(event.target.value);
    setFrequencyState(value);
    const system = systemRef.current;
    if (!system) return;
    setFrequency(system, value);
    if (continuousRef.current) setContinuous(system, true);
    const oscillator = oscillatorRef.current;
    if (oscillator) oscillator.frequency.value = value * SOUND_FREQUENCY_SCALE;
  };

  const changeAmplitude = (event: ChangeEvent<HTMLInputElement>) => {
    const value = Number(event.target.value);
    setAmplitudeState(value);
    if (systemRef.current) setAmplitude(systemRef.current, value);
  };

  const restartSource = (system: WaveSystem) => {
    resetWaves(system);
    if (continuousRef.current) setContinuous(system, true);
  };

  const changeMedium = (next: Medium) => {
    setMediumState(next);
    const system = systemRef.current;
    if (!system) return;
    setWaveMedium(system, next, temperatureC);
    restartSource(system);
  };

  const changeTemperature = (event: ChangeEvent<HTMLInputElement>) => {
    const value = Number(event.target.value);
    setTemperatureState(value);
    const system = systemRef.current;
    if (!system) return;
    setAirTemperature(system, value);
    restartSource(system);
  };

  const changeEndType = (next: EndType) => {
    setEndTypeState(next);
    const system = systemRef.current;
    if (!system) return;
    setEndType(system, next);
    resetWaves(system);
    if (continuousRef.current) setContinuous(system, true);
  };

  const triggerPulse = () => {
    continuousRef.current = false;
    setContinuousSource(false);
    if (systemRef.current) startPulse(systemRef.current);
  };

  const toggleContinuousSource = () => {
    const next = !continuousRef.current;
    continuousRef.current = next;
    setContinuousSource(next);
    if (systemRef.current) setContinuous(systemRef.current, next);
  };

  const toggleEraseMode = () => {
    const next = !eraseModeRef.current;
    eraseModeRef.current = next;
    eraseDragRef.current = false;
    lastEraseIndexRef.current = null;
    rulerDragRef.current = null;
    rulerHoverRef.current = null;
    setRulerHover(null);
    setEraseMode(next);
  };

  const toggleSound = async () => {
    if (soundOn) {
      setSoundOn(false);
      await stopSound();
      return;
    }

    try {
      const context = new AudioContext();
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = "sine";
      oscillator.frequency.value = frequency * SOUND_FREQUENCY_SCALE;
      gain.gain.value = SOUND_GAIN;
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start();
      if (context.state === "suspended") await context.resume();
      audioContextRef.current = context;
      oscillatorRef.current = oscillator;
      gainRef.current = gain;
      setSoundOn(true);
    } catch {
      setSoundOn(false);
      await stopSound();
    }
  };

  const togglePaused = () => {
    const next = !pausedRef.current;
    pausedRef.current = next;
    setPaused(next);
  };

  const reset = () => {
    const system = systemRef.current;
    if (!system) return;
    resetWaves(system);
    if (continuousRef.current) setContinuous(system, true);
  };

  return (
    <div className="mt-8 grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <section className="card-glow rounded-xl border border-primary/40 bg-surface/60 p-4 sm:p-5">
        <h2 className="mb-4 font-mono text-sm tracking-widest text-secondary">
          <span className="text-primary">&gt;_</span> Onda mecânica
        </h2>
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={`Fileira de bolas ligadas por molas; a bola destacada oscila quando a onda passa; régua medindo ${rulerFormat.format(rulerReading)} unidades`}
          className={`block h-auto w-full touch-none rounded-lg border border-primary/25 bg-background ${
            eraseMode ? "cursor-cell" : rulerHover ? "cursor-ew-resize" : "cursor-default"
          }`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          onPointerLeave={() => {
            if (!rulerDragRef.current) {
              rulerHoverRef.current = null;
              setRulerHover(null);
            }
          }}
        />
        <p className="mt-4 font-mono text-xs leading-relaxed text-foreground/65">
          Cada bola só vai e volta. Quem atravessa a fila é a perturbação. Arraste as marcas laranjas
          da régua para medir o comprimento de onda. Com apagar trecho ativo, arraste na fila para criar
          vácuo.
        </p>
      </section>

      <aside className="card-glow rounded-xl border border-primary/40 bg-surface/60 p-4 sm:p-5">
        <h2 className="font-mono text-sm tracking-widest text-secondary">
          <span className="text-primary">&gt;_</span> Controles<span className="cursor-blink">_</span>
        </h2>

        <div className="mt-5 grid gap-2">
          <button
            type="button"
            onClick={triggerPulse}
            className="rounded-lg border border-primary bg-primary/15 px-3 py-3 font-mono text-sm text-primary transition-colors hover:bg-primary/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            Pulso único
          </button>
          <button type="button" onClick={toggleContinuousSource} className={buttonClass(continuous)}>
            Fonte contínua
          </button>
          <button type="button" onClick={() => void toggleSound()} className={buttonClass(soundOn)}>
            {soundOn ? "Desligar som" : "Ligar som"}
          </button>
          <button type="button" onClick={toggleEraseMode} className={buttonClass(eraseMode)}>
            Apagar trecho
          </button>
        </div>

        <div className="mt-6">
          <p className="font-mono text-xs uppercase tracking-widest text-foreground/70">Desenho</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {drawOptions.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => changeDrawMode(option.value)}
                className={buttonClass(drawMode === option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-6">
          <p className="font-mono text-xs uppercase tracking-widest text-foreground/70">Meio</p>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {mediumOptions.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => changeMedium(option.value)}
                className={buttonClass(medium === option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-6 space-y-5">
          <label className="block">
            <span className="flex items-baseline justify-between gap-3 font-mono text-xs uppercase tracking-widest text-foreground/70">
              <span>Frequência</span>
              <span className="text-primary">{frequency.toFixed(2)} Hz</span>
            </span>
            <input
              type="range"
              min={FREQUENCY_MIN}
              max={FREQUENCY_MAX}
              step={0.1}
              value={frequency}
              onChange={changeFrequency}
              className="mt-3 w-full accent-primary"
            />
          </label>
          <label className="block">
            <span className="flex items-baseline justify-between gap-3 font-mono text-xs uppercase tracking-widest text-foreground/70">
              <span>Amplitude</span>
              <span className="text-primary">{amplitude.toFixed(1)} u</span>
            </span>
            <input
              type="range"
              min={AMPLITUDE_MIN}
              max={AMPLITUDE_MAX}
              step={0.1}
              value={amplitude}
              onChange={changeAmplitude}
              className="mt-3 w-full accent-primary"
            />
          </label>
          <label className="block">
            <span className="flex items-baseline justify-between gap-3 font-mono text-xs uppercase tracking-widest text-foreground/70">
              <span>Temperatura do ar</span>
              <span className={medium === "air" ? "text-primary" : "text-foreground/50"}>
                {temperatureFormat.format(temperatureC)} °C
              </span>
            </span>
            <input
              type="range"
              min={AIR_TEMPERATURE_MIN_C}
              max={AIR_TEMPERATURE_MAX_C}
              step={1}
              value={temperatureC}
              disabled={medium !== "air"}
              onChange={changeTemperature}
              className="mt-3 w-full accent-primary disabled:cursor-not-allowed disabled:opacity-40"
            />
          </label>
          <p className="font-mono text-xs leading-relaxed text-foreground/55">
            No ar, o calor reduz a massa e acelera a onda.
          </p>
        </div>

        <div className="mt-6">
          <p className="font-mono text-xs uppercase tracking-widest text-foreground/70">Contorno</p>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {endOptions.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => changeEndType(option.value)}
                className={buttonClass(endType === option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-2">
          <button type="button" onClick={togglePaused} className={buttonClass(paused)}>
            {paused ? "Retomar" : "Pausar"}
          </button>
          <button type="button" onClick={reset} className={buttonClass(false)}>
            Reiniciar
          </button>
        </div>

        <div className="mt-6 border-t border-primary/20 pt-4">
          <h3 className="font-mono text-xs tracking-widest text-secondary">
            <span className="text-primary">&gt;_</span> Leituras
          </h3>
          <dl className="mt-3 space-y-2">
            <Reading
              label="Cronômetro"
              value={
                panel.crossing === null
                  ? `${timeFormat.format(panel.elapsed)} s`
                  : `${timeFormat.format(panel.crossing)} s · ida`
              }
            />
            <Reading label="Bola 30" value={`${displacementFormat.format(panel.highlightDisplacement)} u`} />
            <Reading label="Frente" value={`bola ${panel.front}`} />
            <Reading label="Régua" value={`${rulerFormat.format(rulerReading)} u`} />
          </dl>
        </div>
      </aside>
    </div>
  );
}
