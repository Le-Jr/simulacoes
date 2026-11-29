"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import {
  BOX_HEIGHT,
  BOX_WIDTH,
  DIVIDER_MASS,
  DT,
  MAX_PARTICLES,
  MAX_TEMPERATURE,
  MIN_TEMPERATURE,
  PARTICLE_STEP,
  PISTON_STEP,
  addParticles,
  balanceChambers,
  clearGasGraph,
  createGasSystem,
  gasVolume,
  particlesInChamber,
  removeParticles,
  setMode as setGasMode,
  setPistonTarget,
  setTemperature,
  step,
  type GasGraphSample,
  type GasMode,
  type GasSystem,
} from "@/lib/gas";
import PressureVolumeGraph from "./PressureVolumeGraph";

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
const PISTON_HIT_ZONE = 24;
const DIAL_START = Math.PI * 0.75;
const DIAL_SWEEP = Math.PI * 1.5;

type Panel = {
  mode: GasMode;
  temperature: number;
  pressure: number;
  leftPressure: number;
  rightPressure: number;
  particles: number;
  leftParticles: number;
  rightParticles: number;
  targetTemperature: number;
  volume: number;
  pistonX: number;
  dividerX: number;
  graphSamples: GasGraphSample[];
};

function panelFromSystem(system: GasSystem): Panel {
  return {
    mode: system.mode,
    temperature: system.temperature,
    pressure: system.pressure,
    leftPressure: system.gauges.left.pressure,
    rightPressure: system.gauges.right.pressure,
    particles: system.particles.length,
    leftParticles: particlesInChamber(system, "left"),
    rightParticles: particlesInChamber(system, "right"),
    targetTemperature: system.targetTemperature,
    volume: gasVolume(system),
    pistonX: system.pistonX,
    dividerX: system.divider.x,
    graphSamples: [
      ...(system.mode === "two" ? system.gauges.left.graphSamples : system.graphSamples),
    ],
  };
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

function worldXFromPointer(canvas: HTMLCanvasElement, clientX: number): number {
  const rect = canvas.getBoundingClientRect();
  const logicalX = ((clientX - rect.left) / rect.width) * CANVAS_WIDTH;
  return (logicalX - VIEW_OFFSET_X) / VIEW_SCALE;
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
    system.width * VIEW_SCALE - 2,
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

  if (system.mode === "two") {
    const dividerX = VIEW_OFFSET_X + system.divider.x * VIEW_SCALE;
    const dividerTop = VIEW_OFFSET_Y;
    const dividerHeight = BOX_HEIGHT * VIEW_SCALE;
    ctx.fillStyle = "#FFB347";
    ctx.fillRect(dividerX - 5, dividerTop, 10, dividerHeight);
    ctx.fillStyle = "#071A14";
    for (let offset = -1; offset <= 1; offset += 1) {
      ctx.fillRect(dividerX - 3, dividerTop + dividerHeight / 2 + offset * 12 - 1, 6, 2);
    }
  }

  const targetX = VIEW_OFFSET_X + system.pistonTargetX * VIEW_SCALE;
  ctx.strokeStyle = "rgba(0, 198, 83, 0.55)";
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(targetX, VIEW_OFFSET_Y);
  ctx.lineTo(targetX, VIEW_OFFSET_Y + BOX_HEIGHT * VIEW_SCALE);
  ctx.stroke();
  ctx.setLineDash([]);

  const pistonX = VIEW_OFFSET_X + system.width * VIEW_SCALE;
  const pistonTop = VIEW_OFFSET_Y;
  const pistonHeight = BOX_HEIGHT * VIEW_SCALE;
  ctx.fillStyle = "#FFB347";
  ctx.fillRect(pistonX - 4, pistonTop, 8, pistonHeight);
  ctx.fillStyle = "#071A14";
  for (let offset = -1; offset <= 1; offset += 1) {
    ctx.fillRect(pistonX - 2, pistonTop + pistonHeight / 2 + offset * 10 - 1, 4, 2);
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

function PressureDial({ value, label }: { value: number; label?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    setupCanvas(canvas, ctx, DIAL_SIZE, DIAL_SIZE);
  }, []);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (ctx) drawDial(ctx, value);
  }, [value]);

  return (
    <div className="flex min-w-0 flex-col items-center">
      {label ? (
        <p className="font-mono text-xs uppercase tracking-widest text-foreground/70">{label}</p>
      ) : null}
      <div className={`relative w-full max-w-[220px] ${label ? "mt-2" : "mt-3 mx-auto"}`}>
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={`Medidor de pressão${label ? ` ${label.toLowerCase()}` : ""}: ${pressureFormat.format(
            value,
          )} unidades`}
          className="block h-auto w-full"
        />
        <div className="pointer-events-none absolute inset-x-0 bottom-5 flex flex-col items-center">
          <span className="font-mono text-2xl text-primary sm:text-3xl">
            {pressureFormat.format(value)}
          </span>
          <span className="font-mono text-xs tracking-widest text-foreground/70">unid.</span>
        </div>
      </div>
    </div>
  );
}

function buttonClass(active: boolean): string {
  return `rounded-lg border px-3 py-2.5 font-mono text-xs tracking-wide transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm ${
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
const volumeFormat = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

export default function GasSim() {
  const gasCanvasRef = useRef<HTMLCanvasElement>(null);
  const systemRef = useRef<GasSystem | null>(null);
  const draggingRef = useRef(false);
  const [activePreset, setActivePreset] = useState<number | null>(300);
  const [pistonHover, setPistonHover] = useState(false);
  const [panel, setPanel] = useState<Panel>({
    mode: "single",
    temperature: 300,
    pressure: 0,
    leftPressure: 0,
    rightPressure: 0,
    particles: 150,
    leftParticles: 150,
    rightParticles: 0,
    targetTemperature: 300,
    volume: BOX_WIDTH * BOX_HEIGHT,
    pistonX: BOX_WIDTH,
    dividerX: BOX_WIDTH / 2,
    graphSamples: [],
  });

  useEffect(() => {
    const gasCanvas = gasCanvasRef.current;
    const gasCtx = gasCanvas?.getContext("2d");
    if (!gasCanvas || !gasCtx) return;

    setupCanvas(gasCanvas, gasCtx, CANVAS_WIDTH, CANVAS_HEIGHT);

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

      if (now - lastPanelUpdate >= PANEL_INTERVAL_MS) {
        lastPanelUpdate = now;
        setPanel(panelFromSystem(system));
      }

      frameId = requestAnimationFrame(frame);
    };

    frameId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(frameId);
      systemRef.current = null;
    };
  }, []);

  const handlePointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const system = systemRef.current;
    if (!system) return;

    const worldX = worldXFromPointer(event.currentTarget, event.clientX);
    if (Math.abs(worldX - system.pistonX) > PISTON_HIT_ZONE) return;

    draggingRef.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    setPistonTarget(system, worldX);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const system = systemRef.current;
    if (!system) return;

    const worldX = worldXFromPointer(event.currentTarget, event.clientX);
    if (draggingRef.current) setPistonTarget(system, worldX);
    else setPistonHover(Math.abs(worldX - system.pistonX) <= PISTON_HIT_ZONE);
  };

  const handlePointerEnd = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (draggingRef.current && event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    draggingRef.current = false;
  };

  const movePiston = (direction: number) => {
    const system = systemRef.current;
    if (!system) return;
    setPistonTarget(system, system.pistonTargetX + direction * PISTON_STEP);
  };

  const toggleTwoChambers = () => {
    const system = systemRef.current;
    if (!system) return;

    setGasMode(system, system.mode === "two" ? "single" : "two");
    draggingRef.current = false;
    setPanel(panelFromSystem(system));
  };

  const balance = () => {
    const system = systemRef.current;
    if (!system) return;

    balanceChambers(system);
    setPanel(panelFromSystem(system));
  };

  const applyTemperature = (temperature: number) => {
    const system = systemRef.current;
    if (!system) return;

    const next = clamp(temperature, MIN_TEMPERATURE, MAX_TEMPERATURE);
    setTemperature(system, next);
    setActivePreset(next === 300 || next === 600 ? next : null);
    setPanel(panelFromSystem(system));
  };

  const pumpParticles = (delta: number) => {
    const system = systemRef.current;
    if (!system) return;

    if (delta > 0) addParticles(system, delta);
    else removeParticles(system, -delta);
    setPanel(panelFromSystem(system));
  };

  const clearGraph = () => {
    const system = systemRef.current;
    if (!system) return;
    clearGasGraph(system);
    setPanel(panelFromSystem(system));
  };

  const thermometerPercent = clamp((panel.temperature / MAX_TEMPERATURE) * 100, 0, 100);

  return (
    <div className="mt-8 flex flex-col gap-5">
      <section className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex flex-col gap-5">
          <div className="card-glow rounded-xl border border-primary/30 bg-surface/50 p-3 sm:p-4">
            <canvas
              ref={gasCanvasRef}
              role="img"
              aria-label={
                panel.mode === "two"
                  ? `Caixa com gás, pistão e divisória em ${volumeFormat.format(panel.dividerX)} unidades`
                  : `Caixa com gás e pistão em ${volumeFormat.format(panel.volume)} unidades de volume`
              }
              className={`block h-auto w-full touch-none rounded-lg ${
                pistonHover ? "cursor-ew-resize" : "cursor-default"
              }`}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerEnd}
              onPointerCancel={handlePointerEnd}
              onPointerLeave={() => {
                if (!draggingRef.current) setPistonHover(false);
              }}
            />
          </div>
          <p className="font-mono text-xs leading-relaxed text-foreground/65 sm:text-sm">
            &gt;_ Arraste o pistão laranja ou use os botões para mudar o volume. No modo duas
            câmaras, a divisória se move só com os impactos das partículas.
          </p>
        </div>

        <div className="flex flex-col gap-5">
          <div className="card-glow rounded-xl border border-primary/30 bg-surface/50 p-5">
            <h2 className="font-mono text-sm tracking-widest text-secondary">
              <span className="text-primary">&gt;_</span> Modo
            </h2>
            <button
              type="button"
              onClick={toggleTwoChambers}
              aria-pressed={panel.mode === "two"}
              className={`mt-4 w-full ${buttonClass(panel.mode === "two")}`}
            >
              &gt;_ Duas câmaras
            </button>
            {panel.mode === "two" ? (
              <>
                <button
                  type="button"
                  onClick={balance}
                  className={`mt-2 w-full ${buttonClass(false)}`}
                >
                  Equilibrar
                </button>
                <p className="mt-3 font-mono text-xs leading-relaxed text-foreground/65">
                  Massa da divisória: {temperatureFormat.format(DIVIDER_MASS)}× a de uma
                  partícula. Ela não é arrastada.
                </p>
              </>
            ) : null}
          </div>

          <div className="card-glow rounded-xl border border-primary/30 bg-surface/50 p-5">
            <h2 className="font-mono text-sm tracking-widest text-secondary">
              <span className="text-primary">&gt;_</span> Pressão
            </h2>
            {panel.mode === "two" ? (
              <div className="mt-3 grid grid-cols-2 gap-3">
                <PressureDial value={panel.leftPressure} label="Esquerda" />
                <PressureDial value={panel.rightPressure} label="Direita" />
              </div>
            ) : (
              <PressureDial value={panel.pressure} />
            )}
            <dl className="mt-3 space-y-2">
              {panel.mode === "two" ? (
                <>
                  <Reading
                    label="Partículas à esquerda"
                    value={temperatureFormat.format(panel.leftParticles)}
                  />
                  <Reading
                    label="Partículas à direita"
                    value={temperatureFormat.format(panel.rightParticles)}
                  />
                  <Reading
                    label="Divisória"
                    value={`${volumeFormat.format(panel.dividerX)} unid.`}
                  />
                </>
              ) : (
                <>
                  <Reading label="Volume" value={`${volumeFormat.format(panel.volume)} unid.`} />
                  <Reading label="Partículas" value={temperatureFormat.format(panel.particles)} />
                </>
              )}
            </dl>
          </div>

          <div className="card-glow rounded-xl border border-primary/30 bg-surface/50 p-5">
            <h2 className="font-mono text-sm tracking-widest text-secondary">
              <span className="text-primary">&gt;_</span> Pistão
            </h2>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => movePiston(-1)}
                className={buttonClass(false)}
              >
                Empurrar
              </button>
              <button
                type="button"
                onClick={() => movePiston(1)}
                className={buttonClass(false)}
              >
                Puxar
              </button>
            </div>
            <p className="mt-3 font-mono text-xs leading-relaxed text-foreground/65">
              Posição: {volumeFormat.format(panel.pistonX)} · 5 cliques em Empurrar reduzem o
              volume pela metade.
            </p>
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
          </div>

          <div className="card-glow rounded-xl border border-primary/30 bg-surface/50 p-5">
            <h2 className="font-mono text-sm tracking-widest text-secondary">
              <span className="text-primary">&gt;_</span> Bomba
            </h2>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => pumpParticles(PARTICLE_STEP)}
                disabled={panel.particles >= MAX_PARTICLES}
                className={buttonClass(false)}
              >
                + partículas
              </button>
              <button
                type="button"
                onClick={() => pumpParticles(-PARTICLE_STEP)}
                disabled={panel.particles <= 0}
                className={buttonClass(false)}
              >
                − partículas
              </button>
            </div>
            <div className="mt-4 flex items-baseline justify-between gap-3 border-t border-primary/20 pt-3">
              <span className="text-xs uppercase tracking-widest text-foreground/70">Contador</span>
              <span aria-live="polite" className="font-mono text-2xl text-primary">
                {temperatureFormat.format(panel.particles)}
              </span>
            </div>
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

      <PressureVolumeGraph samples={panel.graphSamples} onClear={clearGraph} />
    </div>
  );
}
