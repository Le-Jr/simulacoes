"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { fitDistance, trajectoryBounds } from "@/lib/camera";
import {
  DRAG_COEFFICIENTS,
  DT,
  MAX_FRAME_DELTA,
  MAX_STEPS_PER_FRAME,
  PLANET_GRAVITIES,
  SLOW_TIME_SCALE,
  START_HEIGHT,
  configureAir,
  configureLaunch,
  configurePlanet,
  createFallState,
  DEFAULT_MASS,
  DEFAULT_SHAPE,
  dropFall,
  resetFall,
  stepFall,
  togglePauseFall,
  type DragShape,
  type FallState,
  type Planet,
  type VelocitySample,
} from "@/lib/fall";
import FallVelocityGraph from "./FallVelocityGraph";

const BALL_RADIUS = 0.5;
const FLOOR_SIZE = 100;
const GRID_DIVISIONS = 100;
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
const CAMERA_FAR = 300;
const CAMERA_POSITION: [number, number, number] = [45, 35, 60];
const TARGET_HEIGHT = START_HEIGHT / 2;
const CAMERA_TARGET: [number, number, number] = [20, TARGET_HEIGHT, 0];
const SIDE_CAMERA_POSITION: [number, number, number] = [25, START_HEIGHT + 12, 110];
const SIDE_CAMERA_TARGET: [number, number, number] = [25, TARGET_HEIGHT, 0];
const MIN_DISTANCE = 8;
const MAX_DISTANCE = 180;
const MAX_POLAR_ANGLE = Math.PI / 2 - 0.03;
const CAMERA_FLOOR_Y = 0.35;
const LANDING_FOCUS_DISTANCE = 18;
const HEMISPHERE_INTENSITY = 1.4;
const DIRECTIONAL_INTENSITY = 1.8;
const LIGHT_POSITION: [number, number, number] = [30, 80, 40];
const SHADOW_MAP_SIZE = 1024;
const SHADOW_CAMERA_SIZE = 60;
const SHADOW_NEAR = 1;
const SHADOW_FAR = 200;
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
const DEFAULT_ANGLE = 45;
const DEFAULT_SPEED = 20;
const MAX_SPEED = 25;
const MAX_MASS = 100;
const MASS_STEP = 1;
const BARREL_LENGTH = 2;
const BARREL_RADIUS = 0.14;
const SUPPORT_RADIUS = 0.1;
const ARROW_SCALE = 0.18;
const MAX_ARROW_LENGTH = 6;
const ARROW_HEAD_LENGTH = 0.45;
const ARROW_HEAD_WIDTH = 0.24;
const RANGE_MARK_SPACING = 10;
const RANGE_MARK_LENGTH = 0.5;
const RANGE_MARK_THICKNESS = 0.08;
const RANGE_MARK_Z = 2;
const LANDING_RING_INNER = 0.55;
const LANDING_RING_OUTER = 0.85;
const RING_SEGMENTS = 24;

const COLORS = {
  background: 0x071a14,
  panel: 0x0d3b2e,
  text: 0xf5f7ef,
  green: 0x00ff6a,
  greenSecondary: 0x00c653,
  orange: 0xffb347,
};

const SHAPE_LABELS: Record<DragShape, string> = {
  sphere: "Esfera",
  feather: "Pena",
  brick: "Tijolo",
};

const SHAPE_OPTIONS: DragShape[] = ["sphere", "feather", "brick"];

const PLANET_LABELS: Record<Planet, string> = {
  earth: "Terra",
  moon: "Lua",
  jupiter: "Júpiter",
};

const PLANET_OPTIONS: Planet[] = ["earth", "moon", "jupiter"];

type CameraMode = "free" | "follow" | "lateral";

const CAMERA_MODE_LABELS: Record<CameraMode, string> = {
  free: "Livre",
  follow: "Seguir bola",
  lateral: "Lateral",
};

const CAMERA_MODES: CameraMode[] = ["free", "follow", "lateral"];

const PLANET_FLOOR_COLORS: Record<Planet, number> = {
  earth: 0x0d3b2e,
  moon: 0x12362f,
  jupiter: 0x2a3522,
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
  range: number;
  maxHeight: number;
  status: string;
  canDrop: boolean;
  canPause: boolean;
  pauseLabel: string;
  hasLanding: boolean;
  air: boolean;
  mass: number;
  shape: DragShape;
  gravity: number;
  velocitySamples: VelocitySample[];
};

function terminalSpeed(mass: number, shape: DragShape, gravity: number): number {
  return Math.sqrt((gravity * mass) / DRAG_COEFFICIENTS[shape]);
}

function panelFromState(state: FallState): Panel {
  let status = "Pronto para lançar";
  if (state.landed) status = "Aterrissou!";
  else if (state.running) status = "Em voo...";
  else if (state.time > 0) status = "Pausado";

  return {
    time: state.landing?.time ?? state.time,
    velocity: state.velocity,
    range: state.landing?.x ?? state.x,
    maxHeight: state.maxHeight,
    status,
    canDrop: !state.running && !state.landed,
    canPause: !state.landed && (state.time > 0 || state.running),
    pauseLabel: state.time > 0 && !state.running ? "Continuar" : "Pausar",
    hasLanding: state.landing !== null,
    air: state.air,
    mass: state.mass,
    shape: state.shape,
    gravity: state.gravity,
    velocitySamples: [...state.velocitySamples],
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

function Slider({
  label,
  value,
  minimum,
  maximum,
  step,
  unit,
  onChange,
}: {
  label: string;
  value: number;
  minimum: number;
  maximum: number;
  step: number;
  unit: string;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
}) {
  return (
    <label className="block">
      <span className="flex items-baseline justify-between font-mono text-xs">
        <span className="text-foreground/80">{label}</span>
        <span className="font-bold tabular-nums text-primary">
          {value}
          {unit}
        </span>
      </span>
      <input
        type="range"
        min={minimum}
        max={maximum}
        step={step}
        value={value}
        onChange={onChange}
        className="mt-2 w-full accent-primary"
      />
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

function syncTrail(
  state: FallState,
  group: THREE.Group,
  visible: boolean,
  geometry: THREE.SphereGeometry,
  material: THREE.Material,
): void {
  group.visible = visible;

  state.trailPoints.forEach((point, index) => {
    let mark = group.children[index] as THREE.Mesh | undefined;
    if (!mark) {
      mark = new THREE.Mesh(geometry, material);
      group.add(mark);
    }
    mark.visible = true;
    mark.position.set(point.x, point.y + MARK_RADIUS, 0);
  });

  for (let index = state.trailPoints.length; index < group.children.length; index += 1) {
    group.children[index].visible = false;
  }
}

function setArrow(
  arrow: THREE.ArrowHelper,
  origin: THREE.Vector3,
  direction: THREE.Vector3,
  dx: number,
  dy: number,
): void {
  const length = Math.hypot(dx, dy) * ARROW_SCALE;
  if (length < 0.01) {
    arrow.visible = false;
    return;
  }

  arrow.visible = true;
  arrow.position.copy(origin);
  arrow.setDirection(direction.set(dx, dy, 0).normalize());
  arrow.setLength(Math.min(length, MAX_ARROW_LENGTH), ARROW_HEAD_LENGTH, ARROW_HEAD_WIDTH);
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
  const resetCameraRef = useRef<() => void>(() => {});
  const frameTrajectoryRef = useRef<() => void>(() => {});
  const focusLandingRef = useRef<() => void>(() => {});
  const updateLauncherRef = useRef<(angleDeg: number) => void>(() => {});
  const updatePlanetRef = useRef<(planet: Planet) => void>(() => {});
  const cameraModeRef = useRef<CameraMode>("free");
  const slowMotionRef = useRef(false);
  const trailRef = useRef(true);
  const angleRef = useRef(DEFAULT_ANGLE);
  const speedRef = useRef(DEFAULT_SPEED);
  const airRef = useRef(false);
  const massRef = useRef(DEFAULT_MASS);
  const shapeRef = useRef<DragShape>(DEFAULT_SHAPE);
  const planetRef = useRef<Planet>("earth");
  const [slowMotion, setSlowMotion] = useState(false);
  const [trail, setTrail] = useState(true);
  const [angle, setAngle] = useState(DEFAULT_ANGLE);
  const [speed, setSpeed] = useState(DEFAULT_SPEED);
  const [air, setAir] = useState(false);
  const [mass, setMass] = useState(DEFAULT_MASS);
  const [shape, setShape] = useState<DragShape>(DEFAULT_SHAPE);
  const [planet, setPlanet] = useState<Planet>("earth");
  const [cameraMode, setCameraMode] = useState<CameraMode>("free");
  const [panel, setPanel] = useState<Panel>(() =>
    panelFromState(
      createFallState({
        angleDeg: DEFAULT_ANGLE,
        speed: DEFAULT_SPEED,
        air: false,
        mass: DEFAULT_MASS,
        shape: DEFAULT_SHAPE,
        gravity: PLANET_GRAVITIES.earth,
      }),
    ),
  );

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const state = createFallState({
      angleDeg: angleRef.current,
      speed: speedRef.current,
      air: airRef.current,
      mass: massRef.current,
      shape: shapeRef.current,
      gravity: PLANET_GRAVITIES[planetRef.current],
    });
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
    controls.target.set(...CAMERA_TARGET);
    controls.enableDamping = true;
    controls.zoomToCursor = true;
    controls.minDistance = MIN_DISTANCE;
    controls.maxDistance = MAX_DISTANCE;
    controls.maxPolarAngle = MAX_POLAR_ANGLE;
    controls.update();

    const cameraOffset = new THREE.Vector3();
    const cameraDirection = new THREE.Vector3();
    const followTarget = new THREE.Vector3();

    const clampCameraAboveFloor = () => {
      if (camera.position.y >= CAMERA_FLOOR_Y) return;
      cameraOffset.copy(camera.position).sub(controls.target);
      camera.position.y = CAMERA_FLOOR_Y;
      if (camera.position.y <= controls.target.y) {
        camera.position.y = controls.target.y + 0.1;
      }
      if (cameraOffset.lengthSq() > 0.0001) {
        camera.position.copy(controls.target).add(cameraOffset);
      }
    };

    const applySideView = () => {
      camera.position.set(...SIDE_CAMERA_POSITION);
      controls.target.set(...SIDE_CAMERA_TARGET);
      controls.update();
      clampCameraAboveFloor();
    };

    resetCameraRef.current = () => {
      cameraModeRef.current = "lateral";
      setCameraMode("lateral");
      applySideView();
    };

    frameTrajectoryRef.current = () => {
      const bounds = trajectoryBounds(state.trailPoints, state.landing);
      const centerX = (bounds.min.x + bounds.max.x) / 2;
      const centerY = Math.max((bounds.min.y + bounds.max.y) / 2, BALL_RADIUS);
      const distance = Math.max(
        MIN_DISTANCE,
        Math.min(MAX_DISTANCE, fitDistance(bounds, CAMERA_FOV, camera.aspect)),
      );
      cameraDirection.copy(camera.position).sub(controls.target);
      if (cameraDirection.lengthSq() < 0.0001) cameraDirection.set(0, 0.25, 1);
      cameraDirection.normalize();
      controls.target.set(centerX, centerY, 0);
      camera.position.copy(controls.target).addScaledVector(cameraDirection, distance);
      clampCameraAboveFloor();
      controls.update();
      clampCameraAboveFloor();
    };

    focusLandingRef.current = () => {
      const landing = state.landing;
      if (!landing) return;
      cameraDirection.copy(camera.position).sub(controls.target);
      if (cameraDirection.lengthSq() < 0.0001) cameraDirection.set(0, 0.35, 1);
      cameraDirection.normalize();
      controls.target.set(landing.x, Math.max(landing.y, BALL_RADIUS), 0);
      camera.position.copy(controls.target).addScaledVector(cameraDirection, LANDING_FOCUS_DISTANCE);
      clampCameraAboveFloor();
      controls.update();
      clampCameraAboveFloor();
    };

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

    const floorMaterial = new THREE.MeshStandardMaterial({
      color: PLANET_FLOOR_COLORS[planetRef.current],
      roughness: FLOOR_ROUGHNESS,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(FLOOR_SIZE, FLOOR_SIZE), floorMaterial);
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

    const rangeTickGeometry = new THREE.BoxGeometry(
      RANGE_MARK_THICKNESS,
      RANGE_MARK_THICKNESS,
      RANGE_MARK_LENGTH,
    );
    for (let distance = RANGE_MARK_SPACING; distance < FLOOR_SIZE / 2; distance += RANGE_MARK_SPACING) {
      const tick = new THREE.Mesh(rangeTickGeometry, rulerMaterial);
      tick.position.set(distance, GRID_HEIGHT, RANGE_MARK_Z);
      scene.add(tick);

      const label = createLabelSprite(`${distance} m`);
      label.position.set(distance, LABEL_HEIGHT, RANGE_MARK_Z + LABEL_OFFSET);
      scene.add(label);
    }

    const launcherBase = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 0.2, 1.4),
      rulerMaterial,
    );
    launcherBase.position.set(0, START_HEIGHT - BALL_RADIUS - 0.2, 0);
    scene.add(launcherBase);

    const support = new THREE.Mesh(
      new THREE.CylinderGeometry(SUPPORT_RADIUS, SUPPORT_RADIUS, START_HEIGHT - 0.5, POLE_SEGMENTS),
      rulerMaterial,
    );
    support.position.set(0, (START_HEIGHT - 0.5) / 2, -0.6);
    scene.add(support);

    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(BARREL_RADIUS, BARREL_RADIUS * 1.4, BARREL_LENGTH, POLE_SEGMENTS),
      rulerMaterial,
    );
    scene.add(barrel);

    const updateLauncher = (angleDeg: number) => {
      const radians = (angleDeg * Math.PI) / 180;
      barrel.rotation.z = radians - Math.PI / 2;
      barrel.position.set(
        (Math.cos(radians) * BARREL_LENGTH) / 2,
        START_HEIGHT + (Math.sin(radians) * BARREL_LENGTH) / 2,
        0,
      );
    };
    updateLauncher(state.angleDeg);
    updateLauncherRef.current = updateLauncher;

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

    const landingMarker = new THREE.Mesh(
      new THREE.RingGeometry(LANDING_RING_INNER, LANDING_RING_OUTER, RING_SEGMENTS),
      new THREE.MeshBasicMaterial({ color: COLORS.green, side: THREE.DoubleSide }),
    );
    landingMarker.rotation.x = -Math.PI / 2;
    landingMarker.position.y = GRID_HEIGHT + 0.02;
    landingMarker.visible = false;
    scene.add(landingMarker);

    const totalArrow = new THREE.ArrowHelper(
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(),
      1,
      COLORS.green,
      ARROW_HEAD_LENGTH,
      ARROW_HEAD_WIDTH,
    );
    const horizontalArrow = new THREE.ArrowHelper(
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(),
      1,
      COLORS.greenSecondary,
      ARROW_HEAD_LENGTH,
      ARROW_HEAD_WIDTH,
    );
    const verticalArrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(),
      1,
      COLORS.text,
      ARROW_HEAD_LENGTH,
      ARROW_HEAD_WIDTH,
    );
    scene.add(totalArrow, horizontalArrow, verticalArrow);

    const arrowOrigin = new THREE.Vector3();
    const arrowDirection = new THREE.Vector3();

    const resize = () => {
      const width = stage.clientWidth;
      const height = stage.clientHeight;
      if (width === 0 || height === 0) return;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
    };

    updatePlanetRef.current = (nextPlanet) => {
      floorMaterial.color.setHex(PLANET_FLOOR_COLORS[nextPlanet]);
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

      ball.position.set(state.x, state.height + BALL_RADIUS, 0);
      syncTrail(state, trailGroup, trailRef.current, markGeometry, markMaterial);

      landingMarker.visible = state.landing !== null;
      if (state.landing) landingMarker.position.x = state.landing.x;

      arrowOrigin.set(state.x, state.height + BALL_RADIUS, 0);
      if (state.landed) {
        totalArrow.visible = false;
        horizontalArrow.visible = false;
        verticalArrow.visible = false;
      } else {
        setArrow(totalArrow, arrowOrigin, arrowDirection, state.vx, state.vy);
        setArrow(horizontalArrow, arrowOrigin, arrowDirection, state.vx, 0);
        setArrow(verticalArrow, arrowOrigin, arrowDirection, 0, state.vy);
      }

      if (cameraModeRef.current === "follow") {
        followTarget.set(state.x, state.height + BALL_RADIUS, 0);
        camera.position.add(followTarget.sub(controls.target));
        controls.target.copy(ball.position);
      }

      controls.update();
      clampCameraAboveFloor();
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
      resetCameraRef.current = () => {};
      frameTrajectoryRef.current = () => {};
      focusLandingRef.current = () => {};
      updateLauncherRef.current = () => {};
      updatePlanetRef.current = () => {};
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

  const handleSideView = () => {
    resetCameraRef.current();
  };

  const handleCameraMode = (mode: CameraMode) => {
    cameraModeRef.current = mode;
    setCameraMode(mode);
    if (mode === "lateral") {
      resetCameraRef.current();
    }
  };

  const handleFrameTrajectory = () => {
    frameTrajectoryRef.current();
  };

  const handleFocusLanding = () => {
    focusLandingRef.current();
  };

  const handleSlowMotion = (event: ChangeEvent<HTMLInputElement>) => {
    slowMotionRef.current = event.target.checked;
    setSlowMotion(event.target.checked);
  };

  const handleTrail = (event: ChangeEvent<HTMLInputElement>) => {
    trailRef.current = event.target.checked;
    setTrail(event.target.checked);
  };

  const applyAirSettings = () => {
    const state = stateRef.current;
    if (!state) return;
    configureAir(state, airRef.current, massRef.current, shapeRef.current);
    resetClockRef.current();
    publishRef.current();
  };

  const handleAir = (event: ChangeEvent<HTMLInputElement>) => {
    airRef.current = event.target.checked;
    setAir(event.target.checked);
    applyAirSettings();
  };

  const handleMass = (event: ChangeEvent<HTMLInputElement>) => {
    const nextMass = Number(event.target.value);
    massRef.current = nextMass;
    setMass(nextMass);
    applyAirSettings();
  };

  const handleShape = (nextShape: DragShape) => {
    shapeRef.current = nextShape;
    setShape(nextShape);
    applyAirSettings();
  };

  const handlePlanet = (nextPlanet: Planet) => {
    planetRef.current = nextPlanet;
    setPlanet(nextPlanet);
    updatePlanetRef.current(nextPlanet);

    const state = stateRef.current;
    if (!state) return;
    configurePlanet(state, PLANET_GRAVITIES[nextPlanet]);
    resetClockRef.current();
    publishRef.current();
  };

  const handleAngle = (event: ChangeEvent<HTMLInputElement>) => {
    const nextAngle = Number(event.target.value);
    angleRef.current = nextAngle;
    setAngle(nextAngle);
    updateLauncherRef.current(nextAngle);

    const state = stateRef.current;
    if (!state) return;
    configureLaunch(state, nextAngle, speedRef.current);
    resetClockRef.current();
    publishRef.current();
  };

  const handleSpeed = (event: ChangeEvent<HTMLInputElement>) => {
    const nextSpeed = Number(event.target.value);
    speedRef.current = nextSpeed;
    setSpeed(nextSpeed);

    const state = stateRef.current;
    if (!state) return;
    configureLaunch(state, angleRef.current, nextSpeed);
    resetClockRef.current();
    publishRef.current();
  };

  return (
    <div className="flex flex-col gap-5">
      <section className="relative min-h-[34rem] flex-1 overflow-hidden rounded-xl border border-primary/30 bg-background">
        <div
          ref={stageRef}
          role="img"
          aria-label="Cena 3D do lançamento e da queda"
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

      <aside className="card-glow absolute right-4 top-4 z-20 max-h-[calc(100%-2rem)] w-[min(23rem,calc(100%-2rem))] overflow-y-auto rounded-xl border border-secondary/50 bg-surface/95 p-5 shadow-xl shadow-primary/5">
        <h2 className="font-mono text-lg font-bold tracking-tight text-primary">
          &gt;_ painel<span className="cursor-blink">_</span>
        </h2>
        <p className="mt-2 text-xs leading-relaxed text-foreground/70">
          Ajuste o lançamento e acompanhe o rastro e as setas de velocidade.
        </p>

        <div className="mt-4 grid gap-3 border-t border-primary/20 pt-4">
          <div>
            <span className="font-mono text-xs text-foreground/80">Planeta</span>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {PLANET_OPTIONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => handlePlanet(option)}
                  aria-pressed={planet === option}
                  className={buttonClass(planet === option)}
                >
                  {PLANET_LABELS[option]}
                </button>
              ))}
            </div>
          </div>
          <Slider
            label="Ângulo"
            value={angle}
            minimum={0}
            maximum={90}
            step={1}
            unit="°"
            onChange={handleAngle}
          />
          <Slider
            label="Velocidade"
            value={speed}
            minimum={0}
            maximum={MAX_SPEED}
            step={1}
            unit=" m/s"
            onChange={handleSpeed}
          />
          <Toggle label="Ar" checked={air} onChange={handleAir} />
          <Slider
            label="Massa"
            value={mass}
            minimum={1}
            maximum={MAX_MASS}
            step={MASS_STEP}
            unit=" kg"
            onChange={handleMass}
          />
          <div>
            <span className="font-mono text-xs text-foreground/80">Forma</span>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {SHAPE_OPTIONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => handleShape(option)}
                  aria-pressed={shape === option}
                  className={buttonClass(shape === option)}
                >
                  {SHAPE_LABELS[option]}
                </button>
              ))}
            </div>
          </div>
        </div>

        <dl className="mt-4 border border-secondary/30 px-4 py-2">
          <Reading label="tempo" value={`${format(panel.time)} s`} />
          <Reading label="alcance" value={`${format(panel.range)} m`} highlight />
          <Reading label="altura máxima" value={`${format(panel.maxHeight)} m`} />
          <Reading label="velocidade" value={`${format(panel.velocity)} m/s`} />
          {panel.air ? (
            <Reading
              label="velocidade terminal"
              value={`${format(terminalSpeed(panel.mass, panel.shape, panel.gravity))} m/s`}
            />
          ) : null}
        </dl>

        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleDrop}
            disabled={!panel.canDrop}
            className={`${buttonClass(true)} col-span-2`}
          >
            Lan��ar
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
          <button
            type="button"
            onClick={handleSideView}
            className={buttonClass(false)}
          >
            Vista lateral
          </button>
          <button type="button" onClick={handleFrameTrajectory} className={buttonClass(false)}>
            Enquadrar
          </button>
          <button
            type="button"
            onClick={handleFocusLanding}
            disabled={!panel.hasLanding}
            className={buttonClass(false)}
          >
            Ponto de queda
          </button>
        </div>

        <div className="mt-4 border-t border-primary/20 pt-4">
          <span className="font-mono text-xs text-foreground/80">Cǽmera</span>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {CAMERA_MODES.map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => handleCameraMode(mode)}
                aria-pressed={cameraMode === mode}
                className={buttonClass(cameraMode === mode)}
              >
                {CAMERA_MODE_LABELS[mode]}
              </button>
            ))}
          </div>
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
          {panel.air
            ? `g = ${format(panel.gravity)} m/s² · ar: ${SHAPE_LABELS[panel.shape]} · k = ${format(DRAG_COEFFICIENTS[panel.shape])} · m = ${panel.mass} kg`
            : `g = ${format(panel.gravity)} m/s² · sem resistência do ar`}
        </p>
      </aside>
    </section>
    <FallVelocityGraph samples={panel.velocitySamples} />
  </div>
  );
}
