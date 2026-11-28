"use client";

import { useEffect, useRef } from "react";

export type GraphSample = {
  energy: number;
  temperature: number;
};

type TempGraphProps = {
  samples: GraphSample[];
  onClear: () => void;
};

const GRAPH_WIDTH = 600;
const GRAPH_HEIGHT = 260;
const MARGIN = { top: 18, right: 18, bottom: 48, left: 62 };
const PLOT_WIDTH = GRAPH_WIDTH - MARGIN.left - MARGIN.right;
const PLOT_HEIGHT = GRAPH_HEIGHT - MARGIN.top - MARGIN.bottom;
const MIN_ENERGY_SPAN = 60;
const MIN_TEMPERATURE_SPAN = 2;

const integerFormat = new Intl.NumberFormat("pt-BR", {
  maximumFractionDigits: 0,
});
const decimalFormat = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

function niceCeiling(value: number, step: number): number {
  return Math.ceil(value / step) * step;
}

function drawGraph(
  ctx: CanvasRenderingContext2D,
  samples: GraphSample[],
  fontFamily: string,
): void {
  const plotLeft = MARGIN.left;
  const plotTop = MARGIN.top;
  const plotRight = GRAPH_WIDTH - MARGIN.right;
  const plotBottom = GRAPH_HEIGHT - MARGIN.bottom;

  const plotted = samples.map((sample, index) => {
    const from = Math.max(0, index - 4);
    const window = samples.slice(from, index + 1);
    const temperature =
      window.reduce((sum, item) => sum + item.temperature, 0) / window.length;
    return { energy: sample.energy, temperature };
  });
  const maxEnergy = plotted.reduce((max, sample) => Math.max(max, sample.energy), 0);
  const maxTemperature = plotted.reduce(
    (max, sample) => Math.max(max, sample.temperature),
    0,
  );
  const energyMax = niceCeiling(
    Math.max(MIN_ENERGY_SPAN, maxEnergy * 1.05),
    30,
  );
  const temperatureMax = niceCeiling(
    Math.max(MIN_TEMPERATURE_SPAN, maxTemperature * 1.1),
    0.5,
  );

  ctx.fillStyle = "#071A14";
  ctx.fillRect(0, 0, GRAPH_WIDTH, GRAPH_HEIGHT);

  ctx.font = `11px ${fontFamily}`;
  ctx.lineWidth = 1;

  for (let index = 0; index <= 4; index++) {
    const y = plotTop + (index / 4) * PLOT_HEIGHT;
    const value = temperatureMax * (1 - index / 4);
    ctx.strokeStyle = index === 4 ? "rgba(0, 255, 106, 0.55)" : "rgba(0, 198, 83, 0.18)";
    ctx.beginPath();
    ctx.moveTo(plotLeft, y);
    ctx.lineTo(plotRight, y);
    ctx.stroke();
    ctx.fillStyle = "rgba(245, 247, 239, 0.72)";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(decimalFormat.format(value), plotLeft - 8, y);
  }

  for (let index = 0; index <= 5; index++) {
    const x = plotLeft + (index / 5) * PLOT_WIDTH;
    const value = (energyMax * index) / 5;
    ctx.strokeStyle = index === 0 ? "rgba(0, 255, 106, 0.55)" : "rgba(0, 198, 83, 0.18)";
    ctx.beginPath();
    ctx.moveTo(x, plotTop);
    ctx.lineTo(x, plotBottom);
    ctx.stroke();
    ctx.fillStyle = "rgba(245, 247, 239, 0.72)";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(integerFormat.format(value), x, plotBottom + 8);
  }

  ctx.fillStyle = "#F5F7EF";
  ctx.font = `12px ${fontFamily}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillText("Energia fornecida", plotLeft + PLOT_WIDTH / 2, GRAPH_HEIGHT - 10);
  ctx.save();
  ctx.translate(16, plotTop + PLOT_HEIGHT / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textBaseline = "middle";
  ctx.fillText("Temperatura", 0, 0);
  ctx.restore();

  if (samples.length === 0) {
    ctx.fillStyle = "rgba(245, 247, 239, 0.55)";
    ctx.font = `12px ${fontFamily}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Aqueça para registrar os dados", plotLeft + PLOT_WIDTH / 2, plotTop + PLOT_HEIGHT / 2);
    return;
  }

  ctx.strokeStyle = "#00FF6A";
  ctx.lineWidth = 2;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.beginPath();
  plotted.forEach((sample, index) => {
    const x = plotLeft + (sample.energy / energyMax) * PLOT_WIDTH;
    const y = plotBottom - (sample.temperature / temperatureMax) * PLOT_HEIGHT;
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();

  const last = plotted[plotted.length - 1];
  const lastX = plotLeft + (last.energy / energyMax) * PLOT_WIDTH;
  const lastY = plotBottom - (last.temperature / temperatureMax) * PLOT_HEIGHT;
  ctx.fillStyle = "#00C653";
  ctx.beginPath();
  ctx.arc(lastX, lastY, 3, 0, Math.PI * 2);
  ctx.fill();
}

export default function TempGraph({ samples, onClear }: TempGraphProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(GRAPH_WIDTH * ratio);
    canvas.height = Math.round(GRAPH_HEIGHT * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);

    const fontFamily =
      getComputedStyle(canvas).getPropertyValue("--font-mono").trim() ||
      "ui-monospace, monospace";
    drawGraph(ctx, samples, fontFamily);
  }, [samples]);

  return (
    <div className="card-glow rounded-xl border border-primary/30 bg-surface/50 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-mono text-sm tracking-widest text-secondary">
          <span className="text-primary">&gt;_</span> Temperatura × energia
        </h2>
        <button
          type="button"
          onClick={onClear}
          className="rounded-lg border border-primary/35 bg-background/40 px-3 py-2 font-mono text-xs text-foreground/75 transition-colors hover:border-secondary hover:text-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          Limpar gráfico
        </button>
      </div>
      <canvas
        ref={canvasRef}
        role="img"
        aria-label="Gráfico da temperatura em função da energia fornecida pelo aquecedor"
        className="mt-4 block h-auto w-full rounded-lg"
      />
      <p className="mt-2 font-mono text-xs text-foreground/60">
        Média de 5 leituras para suavizar a linha.
      </p>
    </div>
  );
}
