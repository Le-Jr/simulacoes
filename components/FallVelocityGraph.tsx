"use client";

import { useEffect, useRef } from "react";
import type { VelocitySample } from "@/lib/fall";

type FallVelocityGraphProps = {
  samples: VelocitySample[];
  onClear?: () => void;
};

const GRAPH_WIDTH = 620;
const GRAPH_HEIGHT = 280;
const MARGIN = { top: 18, right: 18, bottom: 52, left: 68 };
const PLOT_WIDTH = GRAPH_WIDTH - MARGIN.left - MARGIN.right;
const PLOT_HEIGHT = GRAPH_HEIGHT - MARGIN.top - MARGIN.bottom;
const MIN_TIME_MAX = 1;
const MIN_SPEED_MAX = 10;
const TIME_STEP = 0.5;
const SPEED_STEP = 5;

const timeFormat = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 1,
});
const speedFormat = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 1,
});

function niceCeiling(value: number, step: number): number {
  return Math.ceil(value / step) * step;
}

function drawGraph(
  ctx: CanvasRenderingContext2D,
  samples: VelocitySample[],
  fontFamily: string,
): void {
  const plotLeft = MARGIN.left;
  const plotTop = MARGIN.top;
  const plotRight = GRAPH_WIDTH - MARGIN.right;
  const plotBottom = GRAPH_HEIGHT - MARGIN.bottom;

  const maxTimeValue = samples.reduce((max, sample) => Math.max(max, sample.time), 0);
  const maxSpeedValue = samples.reduce((max, sample) => Math.max(max, sample.speed), 0);
  const timeMax = niceCeiling(Math.max(MIN_TIME_MAX, maxTimeValue * 1.05), TIME_STEP);
  const speedMax = niceCeiling(Math.max(MIN_SPEED_MAX, maxSpeedValue * 1.1), SPEED_STEP);

  ctx.fillStyle = "#071A14";
  ctx.fillRect(0, 0, GRAPH_WIDTH, GRAPH_HEIGHT);

  ctx.font = `11px ${fontFamily}`;
  ctx.lineWidth = 1;

  for (let index = 0; index <= 4; index += 1) {
    const y = plotTop + (index / 4) * PLOT_HEIGHT;
    const value = speedMax * (1 - index / 4);
    ctx.strokeStyle = index === 4 ? "rgba(0, 255, 106, 0.55)" : "rgba(0, 198, 83, 0.18)";
    ctx.beginPath();
    ctx.moveTo(plotLeft, y);
    ctx.lineTo(plotRight, y);
    ctx.stroke();
    ctx.fillStyle = "rgba(245, 247, 239, 0.72)";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(speedFormat.format(value), plotLeft - 8, y);
  }

  for (let index = 0; index <= 5; index += 1) {
    const x = plotLeft + (index / 5) * PLOT_WIDTH;
    const value = (timeMax * index) / 5;
    ctx.strokeStyle = index === 0 ? "rgba(0, 255, 106, 0.55)" : "rgba(0, 198, 83, 0.18)";
    ctx.beginPath();
    ctx.moveTo(x, plotTop);
    ctx.lineTo(x, plotBottom);
    ctx.stroke();
    ctx.fillStyle = "rgba(245, 247, 239, 0.72)";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(timeFormat.format(value), x, plotBottom + 8);
  }

  ctx.fillStyle = "#F5F7EF";
  ctx.font = `12px ${fontFamily}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillText("Tempo (s)", plotLeft + PLOT_WIDTH / 2, GRAPH_HEIGHT - 10);
  ctx.save();
  ctx.translate(16, plotTop + PLOT_HEIGHT / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textBaseline = "middle";
  ctx.fillText("Velocidade (m/s)", 0, 0);
  ctx.restore();

  if (samples.length === 0) {
    ctx.fillStyle = "rgba(245, 247, 239, 0.55)";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(
      "Lance para registrar a velocidade",
      plotLeft + PLOT_WIDTH / 2,
      plotTop + PLOT_HEIGHT / 2,
    );
    return;
  }

  const points = samples.map((sample) => ({
    x: plotLeft + (sample.time / timeMax) * PLOT_WIDTH,
    y: plotBottom - (sample.speed / speedMax) * PLOT_HEIGHT,
  }));

  ctx.strokeStyle = "#00FF6A";
  ctx.lineWidth = 2;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.beginPath();
  points.forEach((point, index) => {
    if (index === 0) ctx.moveTo(point.x, point.y);
    else ctx.lineTo(point.x, point.y);
  });
  ctx.stroke();

  const last = points[points.length - 1];
  ctx.fillStyle = "#FFB347";
  ctx.beginPath();
  ctx.arc(last.x, last.y, 4, 0, Math.PI * 2);
  ctx.fill();
}

export default function FallVelocityGraph({ samples }: FallVelocityGraphProps) {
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
      <h2 className="font-mono text-sm tracking-widest text-secondary">
        <span className="text-primary">&gt;_</span> Velocidade × tempo
      </h2>
      <canvas
        ref={canvasRef}
        role="img"
        aria-label="Gráfico da velocidade em função do tempo"
        className="mt-4 block h-auto w-full rounded-lg"
      />
      <p className="mt-2 font-mono text-xs text-foreground/60">
        A velocidade muda a cada passo da simulação.
      </p>
    </div>
  );
}
