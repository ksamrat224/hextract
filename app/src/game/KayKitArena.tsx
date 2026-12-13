"use client";

import { Html, useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { ExtractionVisualState } from "./extraction-visual-state";

// These are the only KayKit files requested by the arena. Chambers do not mount
// this component, so their renderer never downloads the arena models.
const names = [
  "floor_tile_small", "floor_tile_small_broken_A", "floor_tile_small_broken_B",
  "floor_tile_small_decorated", "floor_tile_small_weeds_A", "wall", "wall_corner",
  "wall_cracked", "wall_arched", "wall_doorway", "pillar", "pillar_decorated",
  "torch_mounted", "chest", "chest_gold", "barrel_small", "barrel_large",
  "rubble_half", "banner_patternA_blue", "banner_patternA_brown",
  "banner_patternA_green", "banner_patternA_red", "banner_patternA_white",
  "banner_patternA_yellow", "sword_shield_gold", "candle_lit",
] as const;
type Name = typeof names[number];
const urls = names.map(name => `/models/dungeon/arena/${name}.gltf`);
type LoadedModel = ReturnType<typeof useGLTF<string>>;
type Point = { x: number; y: number; rotation?: number };

function tile(x: number, y: number): [number, number, number] {
  return [x - 7.5, 0, y - 4.5];
}

function makeGlowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D unavailable for arena light pools");
  const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, "rgba(255,255,255,0.75)");
  gradient.addColorStop(0.35, "rgba(255,255,255,0.24)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

function LightPool({ x, y, size, color, texture }: {
  x: number; y: number; size: number; color: string; texture: THREE.Texture;
}) {
  const [px, , pz] = tile(x, y);
  return <mesh position={[px, 0.04, pz]} rotation={[-Math.PI / 2, 0, 0]}>
    <planeGeometry args={[size, size]} />
    <meshBasicMaterial map={texture} color={color} transparent opacity={0.6} depthWrite={false} blending={THREE.AdditiveBlending} />
  </mesh>;
}

function useArenaModels(): Record<Name, LoadedModel> {
  const loaded = useGLTF(urls);
  return useMemo(() => Object.fromEntries(names.map((name, index) => [name, loaded[index]])) as Record<Name, LoadedModel>, [loaded]);
}

function firstMesh(model: LoadedModel): THREE.Mesh {
  let mesh: THREE.Mesh | undefined;
  model.scene.traverse(object => {
    if (!mesh && (object as THREE.Mesh).isMesh) mesh = object as THREE.Mesh;
  });
  if (!mesh) throw new Error("KayKit arena model has no mesh");
  return mesh;
}

function Instances({ model, points, scale, y = 0, tint }: {
  model: LoadedModel; points: readonly Point[]; scale: [number, number, number]; y?: number; tint?: string;
}) {
  const source = useMemo(() => firstMesh(model), [model]);
  const material = useMemo(() => {
    if (!tint) return source.material;
    const copy = (source.material as THREE.MeshStandardMaterial).clone();
    copy.color.multiply(new THREE.Color(tint));
    copy.roughness = 1;
    return copy;
  }, [source, tint]);
  useEffect(() => () => { if (tint) (material as THREE.Material).dispose(); }, [material, tint]);
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const rotation = new THREE.Quaternion();
    const size = new THREE.Vector3(...scale);
    const axis = new THREE.Vector3(0, 1, 0);
    points.forEach((point, index) => {
      position.set(point.x - 7.5, y, point.y - 4.5);
      rotation.setFromAxisAngle(axis, point.rotation ?? 0);
      matrix.compose(position, rotation, size);
      ref.current?.setMatrixAt(index, matrix);
    });
    if (ref.current) {
      ref.current.instanceMatrix.needsUpdate = true;
      ref.current.computeBoundingSphere();
    }
  }, [points, scale, y]);
  return <instancedMesh ref={ref} args={[source.geometry, material, points.length]} castShadow={false} receiveShadow={false} />;
}

function Model({ model, position, scale, rotation = 0, opened = false }: {
  model: LoadedModel; position: [number, number, number]; scale: number;
  rotation?: number; opened?: boolean;
}) {
  const object = useMemo(() => {
    const clone = model.scene.clone(true);
    if (opened) {
      const door = clone.getObjectByName("wall_doorway_door");
      if (door) door.visible = false;
    }
    return clone;
  }, [model, opened]);
  return <primitive object={object} position={position} rotation={[0, rotation, 0]} scale={scale} />;
}

const entranceProps: Record<number, { banner: Name; prop: Name; propScale: number }> = {
  0: { banner: "banner_patternA_yellow", prop: "chest", propScale: 0.16 },
  1: { banner: "banner_patternA_white", prop: "sword_shield_gold", propScale: 0.17 },
  2: { banner: "banner_patternA_green", prop: "floor_tile_small_weeds_A", propScale: 0.18 },
  3: { banner: "banner_patternA_brown", prop: "candle_lit", propScale: 0.28 },
  4: { banner: "banner_patternA_blue", prop: "chest_gold", propScale: 0.15 },
  5: { banner: "banner_patternA_red", prop: "barrel_large", propScale: 0.17 },
};

function ChamberEntrance({ entrance, models }: {
  entrance: ExtractionVisualState["entrances"][number]; models: Record<Name, LoadedModel>;
}) {
  const north = entrance.y < 5;
  const direction = north ? -1 : 1;
  const rotation = north ? 0 : Math.PI;
  const [x, , z] = tile(entrance.x, entrance.y);
  const accent = `#${entrance.accent.toString(16).padStart(6, "0")}`;
  const decor = entranceProps[entrance.id];
  return <group>
    <Model model={models.wall_doorway} position={[x, 0.02, z + direction * 0.42]} scale={0.245} rotation={rotation} opened={entrance.opened} />
    <Model model={models.pillar} position={[x - 0.43, 0, z + direction * 0.42]} scale={0.16} />
    <Model model={models.pillar} position={[x + 0.43, 0, z + direction * 0.42]} scale={0.16} />
    <Model model={models[decor.banner]} position={[x, 0.78, z + direction * 0.57]} scale={0.22} rotation={rotation} />
    <Model model={models[decor.prop]} position={[x + 0.65, 0.17, z + direction * 0.62]} scale={decor.propScale} rotation={rotation} />
    <mesh position={[x, 0.035, z]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[0.34, 0.4, 24]} />
      <meshBasicMaterial color={accent} transparent opacity={entrance.opened ? 0.25 : 0.7} side={THREE.DoubleSide} depthWrite={false} />
    </mesh>
    <mesh position={[x, 0.99, z + direction * 0.3]}>
      <boxGeometry args={[0.27, 0.17, 0.04]} />
      <meshBasicMaterial color="#1a1619" />
    </mesh>
    <mesh position={[x, 0.99, z + direction * 0.27]}>
      <planeGeometry args={[0.27, 0.17]} />
      <meshBasicMaterial color={accent} transparent opacity={entrance.opened ? 0.4 : 1} side={THREE.DoubleSide} />
    </mesh>
    <Html center position={[x, 1.12, z + direction * 0.25]} className="arena-door-label" style={{ pointerEvents: "none" }}>
      {String(entrance.id + 1).padStart(2, "0")}
    </Html>
  </group>;
}

function Torch({ x, y, models, light, reduced }: {
  x: number; y: number; models: Record<Name, LoadedModel>; light: boolean; reduced: boolean;
}) {
  const flame = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (flame.current && !reduced) flame.current.scale.y = 0.88 + Math.sin(clock.elapsedTime * 5 + x + y) * 0.12;
  });
  const [px, , pz] = tile(x, y);
  return <group position={[px, 0.45, pz]}>
    <Model model={models.torch_mounted} position={[0, 0, 0]} scale={0.38} rotation={x === 0 ? Math.PI / 2 : x === 15 ? -Math.PI / 2 : 0} />
    <mesh ref={flame} position={[0, 0.31, 0]}><coneGeometry args={[0.055, 0.17, 6]} /><meshBasicMaterial color="#ffbd62" /></mesh>
    {light && <pointLight position={[0, 0.42, 0]} color="#ffb96b" intensity={1.15} distance={4.4} decay={2} />}
  </group>;
}

export function KayKitArena({ state, reduced }: { state: ExtractionVisualState; reduced: boolean }) {
  const models = useArenaModels();
  const glowTexture = useMemo(() => makeGlowTexture(), []);
  useEffect(() => () => glowTexture.dispose(), [glowTexture]);
  const layout = useMemo(() => {
    const floor: Record<string, Point[]> = Object.fromEntries(names.map(name => [name, []]));
    const wall: Record<string, Point[]> = Object.fromEntries(names.map(name => [name, []]));
    state.map.forEach((row, y) => [...row].forEach((cell, x) => {
      const hash = (x * 17 + y * 29 + x * y * 3) % 31;
      const floorName = cell === "." && hash === 0 ? "floor_tile_small_broken_A"
        : cell === "." && hash === 7 ? "floor_tile_small_broken_B"
          : cell === "." && hash === 13 ? "floor_tile_small_decorated" : "floor_tile_small";
      floor[floorName].push({ x, y });
      if (cell === "#") {
        const corner = (x === 0 || x === 15) && (y === 0 || y === 9);
        const variant = corner ? "wall_corner" : y === 0 && x % 9 === 3 ? "wall_cracked" : "wall";
        wall[variant].push({ x, y, rotation: x === 0 || x === 15 || (y > 0 && y < 9) ? Math.PI / 2 : 0 });
      }
    }));
    return { floor, wall };
  }, [state.map]);
  const floorScale = useMemo<[number, number, number]>(() => [0.5, 0.5, 0.5], []);
  const rearWallScale = useMemo<[number, number, number]>(() => [0.25, 0.25, 0.25], []);
  const cutawayScale = useMemo<[number, number, number]>(() => [0.25, 0.14, 0.25], []);
  const rearWalls = useMemo(() => layout.wall.wall.filter(p => p.y === 0 || p.x === 0 || p.x === 15), [layout]);
  const cutawayWalls = useMemo(() => layout.wall.wall.filter(p => p.y === 9 || (p.x !== 0 && p.x !== 15 && p.y !== 0)), [layout]);
  return <>
    <color attach="background" args={["#0d0d16"]} />
    <ambientLight intensity={1.25} color="#adb2c8" />
    <directionalLight position={[4, 11, 8]} intensity={1.55} color="#f8d4a2" />
    {(["floor_tile_small", "floor_tile_small_broken_A", "floor_tile_small_broken_B", "floor_tile_small_decorated"] as const).map(name =>
      <Instances key={name} model={models[name]} points={layout.floor[name]} scale={floorScale} y={-0.025} tint="#a4a8b9" />)}
    <Instances model={models.wall} points={rearWalls} scale={rearWallScale} />
    <Instances model={models.wall} points={cutawayWalls} scale={cutawayScale} />
    <Instances model={models.wall_corner} points={layout.wall.wall_corner} scale={cutawayScale} />
    <Instances model={models.wall_cracked} points={layout.wall.wall_cracked} scale={rearWallScale} />
    <Model model={models.wall_arched} position={tile(8, 0)} scale={0.245} />
    <LightPool x={1.5} y={2.5} size={3.4} color="#ffae5b" texture={glowTexture} />
    <LightPool x={13.5} y={4} size={3.3} color="#ffae5b" texture={glowTexture} />
    <LightPool x={8} y={1.1} size={2.7} color="#785ac5" texture={glowTexture} />
    {state.portal && <LightPool x={state.portal.x} y={state.portal.y} size={3.5} color="#4ce7d4" texture={glowTexture} />}
    {state.entrances.map(entrance => <ChamberEntrance key={entrance.id} entrance={entrance} models={models} />)}
    <Model model={models.pillar_decorated} position={tile(5, 3)} scale={0.22} />
    <Model model={models.pillar_decorated} position={tile(10, 3)} scale={0.22} />
    <Model model={models.pillar} position={tile(5, 5)} scale={0.21} />
    <Model model={models.pillar} position={tile(10, 5)} scale={0.21} />
    <Model model={models.barrel_small} position={tile(0, 6)} scale={0.36} />
    <Model model={models.rubble_half} position={tile(15, 3)} scale={0.3} />
    <Torch x={0} y={2} models={models} light reduced={reduced} />
    <Torch x={15} y={2} models={models} light={false} reduced={reduced} />
    <Torch x={0} y={7} models={models} light={false} reduced={reduced} />
    <Torch x={15} y={7} models={models} light reduced={reduced} />
  </>;
}
