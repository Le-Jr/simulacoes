"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  AMPLITUDE_MAX,
  AMPLITUDE_MIN,
  BALL_COUNT,
  DT,
  DEFAULT_AMPLITUDE,
  DEFAULT_FREQUENCY,
  FREQUENCY_MAX,
  FREQUENCY_MIN,
  HIGHLIGHT_INDEX,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  createWaveSystem,
  displacementAt,
  pulseElapsed,
  pulseFrontIndex,
  resetWaves,
  setAmplitude,
  setContinuous,
  setEndType,
  setFrequency,
  startPulse,
  stepWave,
  type EndType,
  type WaveSystem,
} from "@/lib/waves";

const STEPS_PER_SECOND = Math.round(1 / DT);
const MAX_STEPS_PER_FRAME = 8;
const PANEL_INTERVAL_MS = 100;
const TAU = Math.PI * 2;
const SPRING_SEGMENTS = 4;
const SPRING_HEIGHT = 3;

type Panel = {
  elapsed: number;
  highlightDisplacement: number;
  front: number;
};

type ReadingProps = {
  label: string;
  value: string;
};

const endOptions: { value: EndType; label: string }[] = [
  { value: "fixed", label: "Fixa" },
  { value: "free", label: "Livre" },
  { value: "absorbing", label: "Absorvente" },
];

const timeFormat = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const displacementFormat = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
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

function draw(ctx: CanvasRenderingContext2D, system: WaveSystem, monoFont: string): void {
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
    const last = system.particles[BALL_COUNT - 1];
    ctx.strokeStyle = "rgba(0, 255, 106, 0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(last.x, last.y - 18);
    ctx.lineTo(last.x, last.y + 18);
    ctx.stroke();
  }

  ctx.strokeStyle = "rgba(0, 197, 83, 0.8)";
  ctx.lineWidth = 1.5;
  ctx.lineJoin = "round";
  for (let index = 0; index < BALL_COUNT - 1; index += 1) {
    const first = system.particles[index];
    const second = system.particles[index + 1];
    drawSpring(ctx, first.x, first.y, second.x, second.y);
  }

  system.particles.forEach((particle, index) => {
    const highlighted = index === HIGHLIGHT_INDEX;
    ctx.fillStyle = index === 0 ? "#00FF6A" : highlighted ? "#FFB347" : "#F5F7EF";
    if (highlighted) {
      ctx.shadowColor = "#FFB347";
      ctx.shadowBlur = 14;
    }

    ctx.beginPath();
    ctx.arc(particle.x, particle.y, particle.radius + (highlighted ? 1 : 0), 0, TAU);
    ctx.fill();
    ctx.shadowBlur = 0;

    if (!highlighted) {
      ctx.strokeStyle = "rgba(0, 255, 106, 0.35)";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  });

  const source = system.particles[0];
  ctx.fillStyle = "rgba(0, 255, 106, 0.85)";
  ctx.font = `12px ${monoFont}`;
  ctx.textAlign = "center";
  ctx.fillText("fonte", source.x, source.y - 16);
}

export default function WaveSim() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const systemRef = useRef<WaveSystem | null>(null);
  const continuousRef = useRef(true);
  const pausedRef = useRef(false);
  const [continuous, setContinuousSource] = useState(true);
  const [paused, setPaused] = useState(false);
  const [frequency, setFrequencyState] = useState(DEFAULT_FREQUENCY);
  const [amplitude, setAmplitudeState] = useState(DEFAULT_AMPLITUDE);
  const [endType, setEndTypeState] = useState<EndType>("absorbing");
  const [panel, setPanel] = useState<Panel>({
    elapsed: 0,
    highlightDisplacement: 0,
    front: 0,
  });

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

      draw(ctx, system, monoFont);

      if (now - lastPanelUpdate >= PANEL_INTERVAL_MS) {
        lastPanelUpdate = now;
        setPanel({
          elapsed: pulseElapsed(system),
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

  const changeFrequency = (event: ChangeEvent<HTMLInputElement>) => {
    const value = Number(event.target.value);
    setFrequencyState(value);
    const system = systemRef.current;
    if (!system) return;
    setFrequency(system, value);
    if (continuousRef.current) setContinuous(system, true);
  };

  const changeAmplitude = (event: ChangeEvent<HTMLInputElement>) => {
    const value = Number(event.target.value);
    setAmplitudeState(value);
    if (systemRef.current) setAmplitude(systemRef.current, value);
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
          aria-label="Fileira de bolas ligadas por molas; a bola destacada oscila quando a onda passa"
          className="block h-auto w-full rounded-lg border border-primary/25 bg-background"
        />
        <p className="mt-4 font-mono text-xs leading-relaxed text-foreground/65">
          Cada bola só vai e volta. Quem atravessa a fila é a perturbação.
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
        </div>

        <div className="mt-6">
          <p className="font-mono text-xs uppercase tracking-widest text-foreground/70">Fim da fila</p>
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
            <Reading label="Cronômetro" value={`${timeFormat.format(panel.elapsed)} s`} />
            <Reading label="Bola 30" value={`${displacementFormat.format(panel.highlightDisplacement)} u`} />
            <Reading label="Frente" value={`bola ${panel.front}`} />
          </dl>
        </div>
      </aside>
    </div>
  );
}
