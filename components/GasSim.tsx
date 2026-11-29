"use client";

import { useEffect, useRef, useState } from "react";
import {
  BOX_HEIGHT,
  BOX_WIDTH,
  DT,
  MAX_PARTICLES,
  MAX_TEMPERATURE,
  MIN_TEMPERATURE,
  createGasSystem,
  duplicateParticles,
  setTemperature,
  step,
  type GasSystem,
} from "@/lib/gas";

const CANVAS_WIDTH = 560;
const CANVAS_HEIGHT = 400;
const VIEW_PADDING = 20;
const VIEW_SCALE = Math.min(
  (CANVAS_WIDTH - 2 * VIEW_PADDING) / BOX_WIDTH,
  (CANVAS_HEIGHT - 2 * VIEW_PADDING) / BOX_HEIGHT,
);
const VIEW_OFFSET_X = (CANVAS_WIDTH - BOX_WIDTH * VIEW_SCALE) / 2;
const VIEW_OFFSET_Y = (CANVAS_HEIGHT - BOX_HEIGHT * VIEW_SCALE) / 2;
const DIAL_SIZE = 220;
const STEPS_PER_SECOND = 240;
const MAX_STEPS_PER_FRAME = 8;
const PANEL_INTERVAL_MS = 100;
const GAUGE_MAX = 450;
const DIAL_START = Math.PI * 0.75;
const DIAL_SWEEP = Math.PI * 1.5;

type Panel = {
  temperature: number;
  pressure: number;
  particles: number;
  targetTemperature: number;
};

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

function setupCanvas(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
}

function drawGas(ctx: CanvasRenderingContext2D, system: GasSystem): void {
  ctx.fillStyle = "#071A14";
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  ctx.strokeStyle = "rgba(0, 255, 106, 0.7)";
  ctx.lineWidth = 2;
  ctx.strokeRect(
    VIEW_OFFSET_X + 1,
    VIEW_OFFSET_Y + 1,
    BOX_WIDTH * VIEW_SCALE - 2,
    BOX_HEIGHT * VIEW_SCALE - 2,
  );

  ctx.fillStyle = "#00FF6A";
  for (const particle of system.particles) {
    ctx.beginPath();
    ctx.arc(
      VIEW_OFFSET_X + particle.x * VIEW_SCALE,
      VIEW_OFFSET_Y + particle.y * VIEW_SCALE,
      particle.radius * VIEW_SCALE,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
}

function drawDial(ctx: CanvasRenderingContext2D, pressure: number): void {
  ctx.clearRect(0, 0, DIAL_SIZE, DIAL_SIZE);

  const centerX = DIAL_SIZE / 2;
  const centerY = DIAL_SIZE * 0.55;
  const radius = 84;
  const fraction = clamp(pressure / GAUGE_MAX, 0, 1);

  ctx.lineCap = "round";
  ctx.lineWidth = 10;
  ctx.strokeStyle = "rgba(0, 198, 83, 0.25)";
  ctx.beginPath();
  ctx.arc(centerX, centerY, radius, DIAL_START, DIAL_START + DIAL_SWEEP);
  ctx.stroke();

  ctx.strokeStyle = "#00C653";
  ctx.beginPath();
  ctx.arc(centerX, centerY, radius, DIAL_START, DIAL_START + DIAL_SWEEP * fraction);
  ctx.stroke();

  ctx.strokeStyle = "rgba(245, 247, 239, 0.55)";
  ctx.lineWidth = 2;
  for (let index = 0; index <= 10; index += 1) {
    const angle = DIAL_START + (index / 10) * DIAL_SWEEP;
    const inner = index % 5 === 0 ? radius - 18 : radius - 13;
    ctx.beginPath();
    ctx.moveTo(centerX + Math.cos(angle) * inner, centerY + Math.sin(angle) * inner);
    ctx.lineTo(centerX + Math.cos(angle) * (radius - 6), centerY + Math.sin(angle) * (radius - 6));
    ctx.stroke();
  }

  ctx.strokeStyle = "#FFB347";
  ctx.lineWidth = 3;
  const needleAngle = DIAL_START + DIAL_SWEEP * fraction;
  ctx.beginPath();
  ctx.moveTo(centerX, centerY);
  ctx.lineTo(
    centerX + Math.cos(needleAngle) * (radius - 24),
    centerY + Math.sin(needleAngle) * (radius - 24),
  );
  ctx.stroke();

  ctx.fillStyle = "#FFB347";
  ctx.beginPath();
  ctx.arc(centerX, centerY, 5, 0, Math.PI * 2);
  ctx.fill();
}

function buttonClass(active: boolean): string {
  return `rounded-lg border px-3 py-2.5 font-mono text-xs tracking-wide transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:text-sm ${
    active
      ? "border-primary bg-primary/15 text-primary"
      : "border-primary/35 bg-background/40 text-foreground/75 hover:border-secondary hover:text-secondary"
  }`;
}

function Reading({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-xs uppercase tracking-widest text-foreground/70">{label}</dt>
      <dd className="font-mono text-xl text-foreground sm:text-2xl">{value}</dd>
    </div>
  );
}

const pressureFormat = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const temperatureFormat = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export default function GasSim() {
  const gasCanvasRef = useRef<HTMLCanvasElement>(null);
  const dialCanvasRef = useRef<HTMLCanvasElement>(null);
  const systemRef = useRef<GasSystem | null>(null);
  const [activePreset, setActivePreset] = useState<number | null>(300);
  const [panel, setPanel] = useState<Panel>({
    temperature: 300,
    pressure: 0,
    particles: 150,
    targetTemperature: 300,
  });

  useEffect(() => {
    const gasCanvas = gasCanvasRef.current;
    const dialCanvas = dialCanvasRef.current;
    const gasCtx = gasCanvas?.getContext("2d");
    const dialCtx = dialCanvas?.getContext("2d");
    if (!gasCanvas || !dialCanvas || !gasCtx || !dialCtx) return;

    setupCanvas(gasCanvas, gasCtx, CANVAS_WIDTH, CANVAS_HEIGHT);
    setupCanvas(dialCanvas, dialCtx, DIAL_SIZE, DIAL_SIZE);

    const system = createGasSystem();
    systemRef.current = system;

    let frameId = 0;
    let previous = performance.now();
    let accumulator = 0;
    let lastPanelUpdate = 0;

    const frame = (now: number) => {
      const elapsed = Math.min((now - previous) / 1000, 0.05);
      previous = now;
      accumulator += elapsed * STEPS_PER_SECOND;

      let steps = 0;
      while (accumulator >= 1 && steps < MAX_STEPS_PER_FRAME) {
        step(system, DT);
        accumulator -= 1;
        steps += 1;
      }
      if (accumulator > MAX_STEPS_PER_FRAME) accumulator = 0;

      drawGas(gasCtx, system);
      drawDial(dialCtx, system.pressure);

      if (now - lastPanelUpdate >= PANEL_INTERVAL_MS) {
        lastPanelUpdate = now;
        setPanel({
          temperature: system.temperature,
          pressure: system.pressure,
          particles: system.particles.length,
          targetTemperature: system.targetTemperature,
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

  const applyTemperature = (temperature: number) => {
    const system = systemRef.current;
    if (!system) return;

    const next = clamp(temperature, MIN_TEMPERATURE, MAX_TEMPERATURE);
    setTemperature(system, next);
    setActivePreset(next === 300 || next === 600 ? next : null);
    setPanel((current) => ({
      ...current,
      temperature: system.temperature,
      targetTemperature: system.targetTemperature,
    }));
  };

  const addParticles = () => {
    const system = systemRef.current;
    if (!system) return;

    const count = duplicateParticles(system);
    setPanel((current) => ({
      ...current,
      temperature: system.temperature,
      particles: count,
    }));
  };

  const thermometerPercent = clamp((panel.temperature / MAX_TEMPERATURE) * 100, 0, 100);

  return (
    <section className="mt-8 grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="flex flex-col gap-5">
        <div className="card-glow rounded-xl border border-primary/30 bg-surface/50 p-3 sm:p-4">
          <canvas
            ref={gasCanvasRef}
            role="img"
            aria-label="Caixa com partículas de gás em movimento"
            className="block h-auto w-full rounded-lg"
          />
        </div>
        <p className="font-mono text-xs leading-relaxed text-foreground/65 sm:text-sm">
          &gt;_ O medidor soma os empurrões das partículas nas paredes.
        </p>
      </div>

      <div className="flex flex-col gap-5">
        <div className="card-glow rounded-xl border border-primary/30 bg-surface/50 p-5">
          <h2 className="font-mono text-sm tracking-widest text-secondary">
            <span className="text-primary">&gt;_</span> Pressão
          </h2>
          <div className="relative mx-auto mt-3 w-[220px] max-w-full">
            <canvas
              ref={dialCanvasRef}
              role="img"
              aria-label={`Medidor de pressão: ${pressureFormat.format(panel.pressure)} unidades`}
              className="block h-auto w-full"
            />
            <div className="pointer-events-none absolute inset-x-0 bottom-5 flex flex-col items-center">
              <span className="font-mono text-3xl text-primary">
                {pressureFormat.format(panel.pressure)}
              </span>
              <span className="font-mono text-xs tracking-widest text-foreground/70">unid.</span>
            </div>
          </div>
          <dl className="mt-3 space-y-2">
            <Reading label="Partículas" value={temperatureFormat.format(panel.particles)} />
          </dl>
        </div>

        <div className="card-glow rounded-xl border border-primary/30 bg-surface/50 p-5">
          <h2 className="font-mono text-sm tracking-widest text-secondary">
            <span className="text-primary">&gt;_</span> Aquecedor
          </h2>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => applyTemperature(300)}
              aria-pressed={activePreset === 300}
              className={buttonClass(activePreset === 300)}
            >
              300 K
            </button>
            <button
              type="button"
              onClick={() => applyTemperature(600)}
              aria-pressed={activePreset === 600}
              className={buttonClass(activePreset === 600)}
            >
              600 K
            </button>
            <button
              type="button"
              onClick={() => applyTemperature(panel.targetTemperature + 50)}
              disabled={panel.targetTemperature >= MAX_TEMPERATURE}
              className={buttonClass(false)}
            >
              +50 K
            </button>
            <button
              type="button"
              onClick={() => applyTemperature(panel.targetTemperature - 50)}
              disabled={panel.targetTemperature <= MIN_TEMPERATURE}
              className={buttonClass(false)}
            >
              −50 K
            </button>
          </div>
          <button
            type="button"
            onClick={addParticles}
            disabled={panel.particles >= MAX_PARTICLES}
            className="mt-3 w-full rounded-lg border border-primary/35 bg-background/40 px-3 py-2.5 font-mono text-xs tracking-wide text-foreground/75 transition-colors hover:border-secondary hover:text-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm"
          >
            Duplicar partículas
          </button>
        </div>

        <div className="card-glow rounded-xl border border-primary/30 bg-surface/50 p-5">
          <h2 className="font-mono text-sm tracking-widest text-secondary">
            <span className="text-primary">&gt;_</span> Termômetro
          </h2>
          <div className="mt-4 flex items-center gap-4">
            <div className="flex h-28 w-3 shrink-0 flex-col-reverse overflow-hidden rounded-full border border-primary/40 bg-background/60">
              <div
                className="w-full bg-primary transition-[height] duration-200"
                style={{ height: `${thermometerPercent}%` }}
              />
            </div>
            <div>
              <p className="font-mono text-3xl text-foreground">
                {temperatureFormat.format(panel.temperature)}
                <span className="ml-1 text-lg text-foreground/70">K</span>
              </p>
              <p className="mt-1 text-xs text-foreground/65">Alvo: {panel.targetTemperature} K</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
