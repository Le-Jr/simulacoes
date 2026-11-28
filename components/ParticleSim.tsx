"use client";

import { useEffect, useRef, useState } from "react";
import TempGraph, { type GraphSample } from "@/components/TempGraph";
import {
  ATTRACTION_STEP,
  BOX_HEIGHT,
  BOX_WIDTH,
  DT,
  HEAT_PER_TIME,
  MAX_ATTRACTION,
  MIN_ATTRACTION,
  TEMP_SCALE,
  createSystem,
  meanLiquidTemperature,
  meanTemperature,
  setGiant,
  step,
  totalEnergy,
  type Mode,
  type System,
} from "@/lib/particles";

const CANVAS_WIDTH = 600;
const CANVAS_HEIGHT = 740;
const VIEW_PADDING = 20;
const VIEW_SCALE = Math.min(
  (CANVAS_WIDTH - 2 * VIEW_PADDING) / BOX_WIDTH,
  (CANVAS_HEIGHT - 2 * VIEW_PADDING) / BOX_HEIGHT,
);
const BOX_PIXEL_WIDTH = BOX_WIDTH * VIEW_SCALE;
const BOX_PIXEL_HEIGHT = BOX_HEIGHT * VIEW_SCALE;
const VIEW_OFFSET_X = (CANVAS_WIDTH - BOX_PIXEL_WIDTH) / 2;
const VIEW_OFFSET_Y = (CANVAS_HEIGHT - BOX_PIXEL_HEIGHT) / 2;
const STEPS_PER_SECOND = 240;
const SLOW_MOTION_FACTOR = 0.25;
const MAX_STEPS_PER_FRAME = 8;
const PANEL_INTERVAL_MS = 100;
const SPEED_SCALE = 1.8;

type Rgb = [number, number, number];

type Panel = {
  temperature: number;
  liquidTemperature: number;
  energy: number;
  vapor: number;
  evaporated: number;
  removed: number;
};

type ReadingProps = {
  label: string;
  value: string;
  accent?: boolean;
};

function mixColor(from: Rgb, to: Rgb, amount: number): string {
  const red = Math.round(from[0] + (to[0] - from[0]) * amount);
  const green = Math.round(from[1] + (to[1] - from[1]) * amount);
  const blue = Math.round(from[2] + (to[2] - from[2]) * amount);
  return `rgb(${red} ${green} ${blue})`;
}

function createSpeedRamp(steps: number): string[] {
  const cold: Rgb = [59, 130, 246];
  const middle: Rgb = [168, 85, 247];
  const hot: Rgb = [239, 68, 68];
  return Array.from({ length: steps }, (_, index) => {
    const amount = index / (steps - 1);
    return amount < 0.5
      ? mixColor(cold, middle, amount * 2)
      : mixColor(middle, hot, (amount - 0.5) * 2);
  });
}

function draw(ctx: CanvasRenderingContext2D, system: System): void {
  ctx.fillStyle = "#071A14";
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  ctx.strokeStyle = "rgba(0, 255, 106, 0.7)";
  ctx.lineWidth = 2;
  ctx.strokeRect(
    VIEW_OFFSET_X + 1,
    VIEW_OFFSET_Y + 1,
    BOX_PIXEL_WIDTH - 2,
    BOX_PIXEL_HEIGHT - 2,
  );

  system.particles.forEach((particle, index) => {
    const speed = Math.hypot(particle.vx, particle.vy);
    const colorIndex = Math.min(
      SPEED_RAMP.length - 1,
      Math.floor((speed / SPEED_SCALE) * SPEED_RAMP.length),
    );
    ctx.fillStyle = SPEED_RAMP[colorIndex];
    ctx.beginPath();
    ctx.arc(
      VIEW_OFFSET_X + particle.x * VIEW_SCALE,
      VIEW_OFFSET_Y + particle.y * VIEW_SCALE,
      particle.radius * VIEW_SCALE,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    if (index === system.giantIndex) {
      ctx.strokeStyle = "rgba(245, 247, 239, 0.85)";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  });
}

function buttonClass(active: boolean): string {
  return `flex-1 rounded-lg border px-3 py-3 font-mono text-xs tracking-wide transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:text-sm ${
    active
      ? "border-primary bg-primary/15 text-primary"
      : "border-primary/35 bg-background/40 text-foreground/75 hover:border-secondary hover:text-secondary"
  }`;
}

function Reading({ label, value, accent = false }: ReadingProps) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-xs uppercase tracking-widest text-foreground/70">{label}</dt>
      <dd className={`text-xl sm:text-2xl ${accent ? "text-primary" : "text-foreground"}`}>
        {value}
      </dd>
    </div>
  );
}

const SPEED_RAMP = createSpeedRamp(24);
const temperatureFormat = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const energyFormat = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const attractionFormat = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export default function ParticleSim() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const systemRef = useRef<System | null>(null);
  const modeRef = useRef<Mode>("off");
  const windRef = useRef(false);
  const attractionRef = useRef(1);
  const pausedRef = useRef(false);
  const slowMotionRef = useRef(false);
  const giantRef = useRef(false);
  const [mode, setMode] = useState<Mode>("off");
  const [wind, setWind] = useState(false);
  const [attraction, setAttraction] = useState(1);
  const [paused, setPaused] = useState(false);
  const [slowMotion, setSlowMotion] = useState(false);
  const [giant, setGiantEnabled] = useState(false);
  const [panel, setPanel] = useState<Panel>({
    temperature: 0,
    liquidTemperature: 0,
    energy: 0,
    vapor: 0,
    evaporated: 0,
    removed: 0,
  });
  const [graphSamples, setGraphSamples] = useState<GraphSample[]>([]);
  const energySuppliedRef = useRef(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(CANVAS_WIDTH * ratio);
    canvas.height = Math.round(CANVAS_HEIGHT * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);

    const system = createSystem();
    systemRef.current = system;
    energySuppliedRef.current = 0;
    setGraphSamples([]);

    let frameId = 0;
    let previous = performance.now();
    let accumulator = 0;
    let lastPanelUpdate = 0;

    const frame = (now: number) => {
      const elapsed = Math.min((now - previous) / 1000, 0.05);
      previous = now;
      let stepped = false;

      if (!pausedRef.current) {
        const stepsPerSecond = slowMotionRef.current
          ? STEPS_PER_SECOND * SLOW_MOTION_FACTOR
          : STEPS_PER_SECOND;
        accumulator += elapsed * stepsPerSecond;

        let steps = 0;
        while (accumulator >= 1 && steps < MAX_STEPS_PER_FRAME) {
          if (modeRef.current === "heat") {
            energySuppliedRef.current += system.particles.length * HEAT_PER_TIME * DT;
          }
          step(system, DT, modeRef.current, windRef.current);
          accumulator -= 1;
          steps += 1;
          stepped = true;
        }
        if (accumulator > MAX_STEPS_PER_FRAME) accumulator = 0;
      }

      draw(ctx, system);
      if (now - lastPanelUpdate >= PANEL_INTERVAL_MS) {
        lastPanelUpdate = now;
        const temperature = meanTemperature(system);
        const energy = totalEnergy(system);
        setPanel({
          temperature,
          liquidTemperature: meanLiquidTemperature(system),
          energy,
          vapor: system.vaporCount,
          evaporated: system.evaporated,
          removed: system.removedByWind,
        });
        if (stepped && modeRef.current === "heat") {
          setGraphSamples((previous) => [
            ...previous,
            { energy: energySuppliedRef.current, temperature },
          ]);
        }
      }

      frameId = requestAnimationFrame(frame);
    };

    frameId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(frameId);
      systemRef.current = null;
    };
  }, []);

  const selectMode = (next: Exclude<Mode, "off">) => {
    const selected: Mode = modeRef.current === next ? "off" : next;
    modeRef.current = selected;
    setMode(selected);
  };

  const clearGraph = () => {
    energySuppliedRef.current = 0;
    setGraphSamples([]);
  };

  const togglePaused = () => {
    const next = !pausedRef.current;
    pausedRef.current = next;
    setPaused(next);
  };

  const toggleSlowMotion = () => {
    const next = !slowMotionRef.current;
    slowMotionRef.current = next;
    setSlowMotion(next);
  };

  const toggleGiantParticle = () => {
    const next = !giantRef.current;
    giantRef.current = next;
    setGiantEnabled(next);
    if (systemRef.current) setGiant(systemRef.current, next);
    clearGraph();
  };

  const toggleWind = () => {
    const next = !windRef.current;
    windRef.current = next;
    setWind(next);
  };

  const changeAttraction = (value: number) => {
    attractionRef.current = value;
    setAttraction(value);
    if (systemRef.current) systemRef.current.epsilon = value;
    clearGraph();
  };

  const thermometerPercent = Math.max(0, Math.min(100, (panel.temperature / TEMP_SCALE) * 100));

  return (
    <section className="mt-8 grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="flex flex-col gap-5">
        <div className="card-glow rounded-xl border border-primary/30 bg-surface/50 p-3 sm:p-4">
          <canvas
            ref={canvasRef}
            role="img"
            aria-label="Caixa com partículas em movimento"
            className="block h-auto w-full rounded-lg"
          />
        </div>
        <TempGraph samples={graphSamples} onClear={clearGraph} />
      </div>

      <div className="flex flex-col gap-5">
        <div className="card-glow rounded-xl border border-primary/30 bg-surface/50 p-5">
          <h2 className="font-mono text-sm tracking-widest text-secondary">
            <span className="text-primary">&gt;_</span> Controles
          </h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <button
              type="button"
              onClick={() => selectMode("heat")}
              aria-pressed={mode === "heat"}
              className={buttonClass(mode === "heat")}
            >
              &gt;_ Aquecer
            </button>
            <button
              type="button"
              onClick={() => selectMode("cool")}
              aria-pressed={mode === "cool"}
              className={buttonClass(mode === "cool")}
            >
              &gt;_ Esfriar
            </button>
            <button
              type="button"
              onClick={() => selectMode("fastCool")}
              aria-pressed={mode === "fastCool"}
              className={buttonClass(mode === "fastCool")}
            >
              &gt;_ Esfriar rápido
            </button>
          </div>
          <p className="mt-3 font-mono text-xs text-foreground/60">
            Clique de novo para desligar<span className="cursor-blink">_</span>
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={togglePaused}
              aria-pressed={paused}
              className={buttonClass(paused)}
            >
              &gt;_ {paused ? "Continuar" : "Pausar"}
            </button>
            <button
              type="button"
              onClick={toggleSlowMotion}
              aria-pressed={slowMotion}
              className={buttonClass(slowMotion)}
            >
              &gt;_ Câmera lenta <span className="text-foreground/50">0,25×</span>
            </button>
          </div>
          <button
            type="button"
            onClick={toggleGiantParticle}
            aria-pressed={giant}
            className={`mt-3 w-full rounded-lg border px-3 py-3 font-mono text-xs tracking-wide transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:text-sm ${
              giant
                ? "border-primary bg-primary/15 text-primary"
                : "border-primary/35 bg-background/40 text-foreground/75 hover:border-secondary hover:text-secondary"
            }`}
          >
            &gt;_ Partícula gigante
          </button>
          <button
            type="button"
            onClick={toggleWind}
            aria-pressed={wind}
            className={`mt-3 w-full rounded-lg border px-3 py-3 font-mono text-xs tracking-wide transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:text-sm ${
              wind
                ? "border-primary bg-primary/15 text-primary"
                : "border-primary/35 bg-background/40 text-foreground/75 hover:border-secondary hover:text-secondary"
            }`}
          >
            &gt;_ Vento
          </button>
          <div className="mt-5 border-t border-primary/20 pt-4">
            <label
              htmlFor="attraction"
              className="flex items-baseline justify-between gap-3 font-mono text-xs uppercase tracking-widest text-foreground/70"
            >
              <span>Força de atração</span>
              <span className="text-primary">{attractionFormat.format(attraction)}×</span>
            </label>
            <input
              id="attraction"
              type="range"
              min={MIN_ATTRACTION}
              max={MAX_ATTRACTION}
              step={ATTRACTION_STEP}
              value={attraction}
              onChange={(event) => changeAttraction(Number(event.target.value))}
              className="mt-3 w-full accent-primary"
            />
            <p className="mt-2 font-mono text-xs text-foreground/60">
              Mover o controle limpa o gráfico<span className="cursor-blink">_</span>
            </p>
          </div>
        </div>

        <div className="card-glow rounded-xl border border-primary/30 bg-surface/50 p-5">
          <h2 className="font-mono text-sm tracking-widest text-secondary">
            <span className="text-primary">&gt;_</span> Termômetro
          </h2>
          <div
            role="progressbar"
            aria-label="Temperatura"
            aria-valuemin={0}
            aria-valuemax={TEMP_SCALE}
            aria-valuenow={Number(panel.temperature.toFixed(2))}
            className="relative mt-5 h-3 rounded-full border border-primary/30 bg-background"
          >
            <div
              className="absolute inset-0 rounded-full"
              style={{
                background: "linear-gradient(90deg, #3B82F6 0%, #C084FC 55%, #FFB347 100%)",
              }}
            />
            <div
              className="absolute -top-1 h-5 w-1 rounded-full bg-accent"
              style={{ left: `${thermometerPercent}%` }}
            />
          </div>
          <div className="mt-3 flex justify-between font-mono text-xs text-foreground/70">
            <span>Frio</span>
            <span>Quente</span>
          </div>
        </div>

        <div className="card-glow rounded-xl border border-primary/30 bg-surface/50 p-5">
          <h2 className="font-mono text-sm tracking-widest text-secondary">
            <span className="text-primary">&gt;_</span> Leituras
          </h2>
          <dl className="mt-4 space-y-3 font-mono">
            <Reading label="Temperatura" value={temperatureFormat.format(panel.temperature)} accent />
            <Reading
              label="Líquido"
              value={temperatureFormat.format(panel.liquidTemperature)}
            />
            <Reading label="Vapor" value={String(panel.vapor)} accent />
            <Reading label="Evaporadas" value={String(panel.evaporated)} />
            <Reading label="Removidas pelo vento" value={String(panel.removed)} />
            <Reading label="Energia total" value={energyFormat.format(panel.energy)} />
          </dl>
          <p className="mt-4 text-xs leading-relaxed text-foreground/60">
            T é a agitação média das partículas. Líquido conta só as que têm vizinhos; vapor são
            partículas isoladas acima do líquido.
          </p>
        </div>
      </div>
    </section>
  );
}
