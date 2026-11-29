"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  DT,
  MAX_FRAME_DELTA,
  MAX_STEPS_PER_FRAME,
  SLOW_TIME_SCALE,
  START_HEIGHT,
  createFallState,
  distanceFallen,
  dropFall,
  resetFall,
  stepFall,
  togglePauseFall,
  type FallState,
} from "@/lib/fall";

const BALL_RADIUS = 0.5;
const FLOOR_SIZE = 40;
const GRID_DIVISIONS = 40;
const GRID_HEIGHT = 0.01;
const MARK_RADIUS = 0.1;
const POLE_SPACING = 5;
const POLE_X = -7;
const POLE_Z = -4;
const POLE_RADIUS = 0.08;
const TICK_LENGTH = 0.7;
const TICK_THICKNESS = 0.06;
const LABEL_OFFSET = 1.1;
const LABEL_WIDTH = 2.4;
const LABEL_HEIGHT = 1.2;
const LABEL_FONT_SIZE = 64;
const LABEL_STROKE_WIDTH = 8;
const LABEL_TEXTURE_WIDTH = 256;
const LABEL_TEXTURE_HEIGHT = 128;
const CAMERA_FOV = 50;
const CAMERA_NEAR = 0.1;
const CAMERA_FAR = 200;
const CAMERA_POSITION: [number, number, number] = [26, 20, 30];
const TARGET_HEIGHT = START_HEIGHT / 2;
const MIN_DISTANCE = 8;
const MAX_DISTANCE = 90;
const MAX_POLAR_ANGLE = Math.PI / 2 - 0.03;
const HEMISPHERE_INTENSITY = 1.4;
const DIRECTIONAL_INTENSITY = 1.8;
const LIGHT_POSITION: [number, number, number] = [12, 32, 16];
const SHADOW_MAP_SIZE = 1024;
const SHADOW_CAMERA_SIZE = 30;
const SHADOW_NEAR = 1;
const SHADOW_FAR = 90;
const SHADOW_BIAS = -0.0004;
const GRID_OPACITY = 0.35;
const FLOOR_ROUGHNESS = 0.95;
const BALL_ROUGHNESS = 0.45;
const BALL_METALNESS = 0.1;
const BALL_SEGMENTS = 32;
const BALL_RINGS = 24;
const MARK_SEGMENTS = 8;
const MARK_RINGS = 6;
const POLE_SEGMENTS = 8;
const PIXEL_RATIO_LIMIT = 2;
const PANEL_INTERVAL_MS = 100;

const COLORS = {
  background: 0x071a14,
  panel: 0x0d3b2e,
  text: 0xf5f7ef,
  green: 0x00ff6a,
  greenSecondary: 0x00c653,
  orange: 0xffb347,
};

const valueFormat = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function format(value: number): string {
  return valueFormat.format(value);
}

type Panel = {
  time: number;
  velocity: number;
  distance: number;
  height: number;
  status: string;
  canDrop: boolean;
  canPause: boolean;
  pauseLabel: string;
};

function panelFromState(state: FallState): Panel {
  let status = "Pronto para soltar";
  if (state.landed) status = "Aterrissou!";
  else if (state.running) status = "Caindo...";
  else if (state.time > 0) status = "Pausado";

  return {
    time: state.time,
    velocity: state.velocity,
    distance: distanceFallen(state),
    height: state.height,
    status,
    canDrop: !state.running && !state.landed,
    canPause: !state.landed && (state.time > 0 || state.running),
    pauseLabel: state.time > 0 && !state.running ? "Continuar" : "Pausar",
  };
}

function buttonClass(active: boolean): string {
  return `rounded-lg border px-3 py-2.5 font-mono text-xs tracking-wide transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm ${
    active
      ? "border-primary bg-primary/15 text-primary"
      : "border-primary/35 bg-background/40 text-foreground/75 hover:border-secondary hover:text-secondary"
  }`;
}

function Reading({ label, value, highlight = false }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-secondary/20 py-2 last:border-0">
      <dt className={`text-xs ${highlight ? "text-primary" : "text-foreground/70"}`}>{label}</dt>
      <dd className="font-mono text-xl font-bold tabular-nums text-primary">{value}</dd>
    </div>
  );
}

function Toggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-3 font-mono text-xs text-foreground/80">
      <input
        type="checkbox"
        checked={checked}
        onChange={onChange}
        className="h-4 w-4 accent-primary"
      />
      <span>{label}</span>
      {hint ? <span className="ml-auto text-foreground/60">{hint}</span> : null}
    </label>
  );
}

function createLabelSprite(text: string): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = LABEL_TEXTURE_WIDTH;
  canvas.height = LABEL_TEXTURE_HEIGHT;
  const context = canvas.getContext("2d");

  if (context) {
    const fontFamily = getComputedStyle(document.documentElement)
      .getPropertyValue("--font-jetbrains-mono")
      .trim();
    context.font = `bold ${LABEL_FONT_SIZE}px ${fontFamily || "monospace"}`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.lineWidth = LABEL_STROKE_WIDTH;
    context.strokeStyle = "#071A14";
    context.fillStyle = "#00FF6A";
    context.strokeText(text, canvas.width / 2, canvas.height / 2);
    context.fillText(text, canvas.width / 2, canvas.height / 2);
  }

  const texture = new THREE.CanvasTexture(canvas);
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(LABEL_WIDTH, LABEL_HEIGHT, 1);
  return sprite;
}

function syncTrail(state: FallState, group: THREE.Group, visible: boolean, geometry: THREE.SphereGeometry, material: THREE.Material): void {
  group.visible = visible;

  state.trail.forEach((height, index) => {
    let mark = group.children[index] as THREE.Mesh | undefined;
    if (!mark) {
      mark = new THREE.Mesh(geometry, material);
      group.add(mark);
    }
    mark.visible = true;
    mark.position.set(0, height + MARK_RADIUS, 0);
  });

  for (let index = state.trail.length; index < group.children.length; index += 1) {
    group.children[index].visible = false;
  }
}

function disposeMaterial(material: THREE.Material): void {
  for (const value of Object.values(material)) {
    if (value instanceof THREE.Texture) value.dispose();
  }
  material.dispose();
}

export default function FallScene() {
  const stageRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef<FallState | null>(null);
  const publishRef = useRef<() => void>(() => {});
  const resetClockRef = useRef<() => void>(() => {});
  const slowMotionRef = useRef(false);
  const trailRef = useRef(true);
  const [slowMotion, setSlowMotion] = useState(false);
  const [trail, setTrail] = useState(true);
  const [panel, setPanel] = useState<Panel>(() => panelFromState(createFallState()));

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const state = createFallState();
    stateRef.current = state;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(COLORS.background);

    const camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, CAMERA_NEAR, CAMERA_FAR);
    camera.position.set(...CAMERA_POSITION);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, PIXEL_RATIO_LIMIT));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.touchAction = "none";
    stage.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, TARGET_HEIGHT, 0);
    controls.enableDamping = true;
    controls.minDistance = MIN_DISTANCE;
    controls.maxDistance = MAX_DISTANCE;
    controls.maxPolarAngle = MAX_POLAR_ANGLE;
    controls.update();

    scene.add(new THREE.HemisphereLight(COLORS.text, COLORS.panel, HEMISPHERE_INTENSITY));

    const sunlight = new THREE.DirectionalLight(COLORS.text, DIRECTIONAL_INTENSITY);
    sunlight.position.set(...LIGHT_POSITION);
    sunlight.castShadow = true;
    sunlight.shadow.mapSize.set(SHADOW_MAP_SIZE, SHADOW_MAP_SIZE);
    sunlight.shadow.camera.left = -SHADOW_CAMERA_SIZE;
    sunlight.shadow.camera.right = SHADOW_CAMERA_SIZE;
    sunlight.shadow.camera.top = SHADOW_CAMERA_SIZE;
    sunlight.shadow.camera.bottom = -SHADOW_CAMERA_SIZE;
    sunlight.shadow.camera.near = SHADOW_NEAR;
    sunlight.shadow.camera.far = SHADOW_FAR;
    sunlight.shadow.bias = SHADOW_BIAS;
    scene.add(sunlight);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(FLOOR_SIZE, FLOOR_SIZE),
      new THREE.MeshStandardMaterial({ color: COLORS.panel, roughness: FLOOR_ROUGHNESS }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const grid = new THREE.GridHelper(
      FLOOR_SIZE,
      GRID_DIVISIONS,
      COLORS.greenSecondary,
      COLORS.greenSecondary,
    );
    grid.position.y = GRID_HEIGHT;
    const gridMaterial = grid.material as THREE.LineBasicMaterial;
    gridMaterial.transparent = true;
    gridMaterial.opacity = GRID_OPACITY;
    scene.add(grid);

    const rulerMaterial = new THREE.MeshStandardMaterial({
      color: COLORS.greenSecondary,
      roughness: FLOOR_ROUGHNESS,
    });
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(POLE_RADIUS, POLE_RADIUS, START_HEIGHT, POLE_SEGMENTS),
      rulerMaterial,
    );
    pole.position.set(POLE_X, TARGET_HEIGHT, POLE_Z);
    scene.add(pole);

    const tickGeometry = new THREE.BoxGeometry(TICK_LENGTH, TICK_THICKNESS, TICK_THICKNESS);
    for (let height = 0; height <= START_HEIGHT; height += POLE_SPACING) {
      const tick = new THREE.Mesh(tickGeometry, rulerMaterial);
      tick.position.set(POLE_X + TICK_LENGTH / 2, height, POLE_Z);
      scene.add(tick);

      const label = createLabelSprite(`${height} m`);
      label.position.set(POLE_X - LABEL_OFFSET, height, POLE_Z);
      scene.add(label);
    }

    const ball = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_RADIUS, BALL_SEGMENTS, BALL_RINGS),
      new THREE.MeshStandardMaterial({
        color: COLORS.orange,
        roughness: BALL_ROUGHNESS,
        metalness: BALL_METALNESS,
      }),
    );
    ball.castShadow = true;
    scene.add(ball);

    const trailGroup = new THREE.Group();
    scene.add(trailGroup);
    const markGeometry = new THREE.SphereGeometry(MARK_RADIUS, MARK_SEGMENTS, MARK_RINGS);
    const markMaterial = new THREE.MeshBasicMaterial({ color: COLORS.green });
    syncTrail(state, trailGroup, trailRef.current, markGeometry, markMaterial);

    const resize = () => {
      const width = stage.clientWidth;
      const height = stage.clientHeight;
      if (width === 0 || height === 0) return;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
    };

    const publish = () => setPanel(panelFromState(state));
    publishRef.current = publish;
    publish();

    let frameId = 0;
    let previous = performance.now();
    let accumulator = 0;
    let lastPanelUpdate = 0;
    resetClockRef.current = () => {
      accumulator = 0;
      previous = performance.now();
    };

    const frame = (now: number) => {
      const elapsed = Math.min((now - previous) / 1000, MAX_FRAME_DELTA);
      previous = now;
      accumulator += elapsed * (slowMotionRef.current ? SLOW_TIME_SCALE : 1);

      let steps = 0;
      while (accumulator >= DT && steps < MAX_STEPS_PER_FRAME) {
        stepFall(state);
        accumulator -= DT;
        steps += 1;
      }
      if (steps === MAX_STEPS_PER_FRAME) accumulator = 0;

      ball.position.set(0, state.height + BALL_RADIUS, 0);
      syncTrail(state, trailGroup, trailRef.current, markGeometry, markMaterial);
      controls.update();
      renderer.render(scene, camera);

      if (now - lastPanelUpdate >= PANEL_INTERVAL_MS) {
        lastPanelUpdate = now;
        publish();
      }
      frameId = requestAnimationFrame(frame);
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(stage);
    window.addEventListener("resize", resize);
    frameId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(frameId);
      observer.disconnect();
      window.removeEventListener("resize", resize);
      controls.dispose();

      const geometries = new Set<THREE.BufferGeometry>();
      const materials = new Set<THREE.Material>();
      scene.traverse((object) => {
        const renderable = object as THREE.Mesh;
        if (renderable.geometry) geometries.add(renderable.geometry);
        const material = renderable.material;
        if (Array.isArray(material)) material.forEach((item) => materials.add(item));
        else if (material) materials.add(material);
      });
      geometries.forEach((geometry) => geometry.dispose());
      materials.forEach(disposeMaterial);

      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
      stateRef.current = null;
      publishRef.current = () => {};
      resetClockRef.current = () => {};
    };
  }, []);

  const handleDrop = () => {
    const state = stateRef.current;
    if (!state) return;
    dropFall(state);
    publishRef.current();
  };

  const handlePause = () => {
    const state = stateRef.current;
    if (!state) return;
    togglePauseFall(state);
    publishRef.current();
  };

  const handleReset = () => {
    const state = stateRef.current;
    if (!state) return;
    resetFall(state);
    resetClockRef.current();
    publishRef.current();
  };

  const handleSlowMotion = (event: ChangeEvent<HTMLInputElement>) => {
    slowMotionRef.current = event.target.checked;
    setSlowMotion(event.target.checked);
  };

  const handleTrail = (event: ChangeEvent<HTMLInputElement>) => {
    trailRef.current = event.target.checked;
    setTrail(event.target.checked);
  };

  return (
    <section className="relative min-h-[34rem] flex-1 overflow-hidden rounded-xl border border-primary/30 bg-background">
      <div
        ref={stageRef}
        role="img"
        aria-label="Cena 3D da queda livre"
        className="absolute inset-0"
      />
      <p className="pointer-events-none absolute bottom-4 left-4 z-10 border border-secondary/30 bg-surface/70 px-3 py-2 font-mono text-xs text-foreground/70">
        arraste para girar · pinça para aproximar
      </p>
      <p
        aria-live="polite"
        className="pointer-events-none absolute left-4 top-4 z-10 border border-secondary/30 bg-surface/70 px-3 py-2 font-mono text-xs text-primary"
      >
        {panel.status}
      </p>

      <aside className="card-glow absolute right-4 top-4 z-20 max-h-[calc(100%-2rem)] w-[min(21rem,calc(100%-2rem))] overflow-y-auto rounded-xl border border-secondary/50 bg-surface/95 p-5 shadow-xl shadow-primary/5">
        <h2 className="font-mono text-lg font-bold tracking-tight text-primary">
          &gt;_ painel<span className="cursor-blink">_</span>
        </h2>
        <p className="mt-2 text-xs leading-relaxed text-foreground/70">
          Sem ar, a bola fica mais rápida a cada instante. Veja o rastro crescer!
        </p>

        <dl className="mt-4 border border-secondary/30 px-4 py-2">
          <Reading label="tempo" value={`${format(panel.time)} s`} />
          <Reading label="velocidade" value={`${format(panel.velocity)} m/s`} />
          <Reading label="distância caída" value={`${format(panel.distance)} m`} />
          <Reading label="altura" value={`${format(panel.height)} m`} highlight />
        </dl>

        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleDrop}
            disabled={!panel.canDrop}
            className={`${buttonClass(true)} col-span-2`}
          >
            Soltar
          </button>
          <button
            type="button"
            onClick={handlePause}
            disabled={!panel.canPause}
            className={buttonClass(false)}
          >
            {panel.pauseLabel}
          </button>
          <button type="button" onClick={handleReset} className={buttonClass(false)}>
            Reiniciar
          </button>
        </div>

        <div className="mt-4 grid gap-3 border-t border-primary/20 pt-4">
          <Toggle
            label="Câmera lenta"
            hint="0.25x"
            checked={slowMotion}
            onChange={handleSlowMotion}
          />
          <Toggle
            label="Rastro"
            checked={trail}
            onChange={handleTrail}
          />
        </div>

        <p className="mt-4 border-t border-primary/20 pt-3 font-mono text-xs text-foreground/70">
          g = 10 m/s² · sem resistência do ar
        </p>
      </aside>
    </section>
  );
}
