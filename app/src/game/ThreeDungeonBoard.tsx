"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Html, OrthographicCamera } from "@react-three/drei";
import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { Direction } from "./model";
import type { ExtractionVisualState } from "./extraction-visual-state";
import { KayKitArena } from "./KayKitArena";
import { AnimatedRogue } from "./AnimatedRogue";

type Props = {
  state: ExtractionVisualState;
  onMove: (direction: Direction) => void;
  onInteract: () => void;
  onFailure: () => void;
};

const world = (x: number, y: number): [number, number, number] => [x - 7.5, 0, y - 4.5];
const colors = { stone: "#34343a", wall: "#25232e", grout: "#15131b", gold: "#e8b65f", teal: "#44d7c8" };

function Camera() {
  const { size } = useThree();
  const camera = useRef<THREE.OrthographicCamera>(null);
  useLayoutEffect(() => { camera.current?.lookAt(0, 0, 0); }, []);
  // Camera framing is fixed; only orthographic zoom responds to the board size.
  const zoom = Math.min(size.width / 18, size.height / 11.5);
  return <OrthographicCamera ref={camera} makeDefault position={[18, 23, 19]} zoom={Math.max(1, zoom)} near={0.1} far={90} />;
}

function Tiles({ map }: { map: readonly string[] }) {
  const floors = useRef<THREE.InstancedMesh>(null);
  const walls = useRef<THREE.InstancedMesh>(null);
  const positions = useMemo(() => map.flatMap((row, y) => [...row].map((cell, x) => ({ cell, x, y }))), [map]);
  const wallTiles = useMemo(() => positions.filter(p => p.cell === "#"), [positions]);
  useLayoutEffect(() => {
    const matrix = new THREE.Matrix4();
    const color = new THREE.Color();
    positions.forEach(({ x, y }, i) => {
      matrix.makeTranslation(x - 7.5, -0.08, y - 4.5);
      floors.current?.setMatrixAt(i, matrix);
      floors.current?.setColorAt(i, color.set(i % 5 === 0 ? "#403d43" : colors.stone));
    });
    wallTiles.forEach(({ x, y }, i) => {
      matrix.makeTranslation(x - 7.5, 0.34, y - 4.5);
      walls.current?.setMatrixAt(i, matrix);
    });
    if (floors.current) { floors.current.instanceMatrix.needsUpdate = true; if (floors.current.instanceColor) floors.current.instanceColor.needsUpdate = true; }
    if (walls.current) walls.current.instanceMatrix.needsUpdate = true;
  }, [positions, wallTiles]);
  return <>
    <instancedMesh ref={floors} args={[undefined, undefined, positions.length]} receiveShadow={false}>
      <boxGeometry args={[0.98, 0.12, 0.98]} /><meshStandardMaterial roughness={1} />
    </instancedMesh>
    <instancedMesh ref={walls} args={[undefined, undefined, wallTiles.length]}>
      <boxGeometry args={[0.98, 0.8, 0.98]} /><meshStandardMaterial color={colors.wall} roughness={1} />
    </instancedMesh>
  </>;
}

function Torch({ x, y, reduced }: { x: number; y: number; reduced: boolean }) {
  const flame = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (flame.current && !reduced) flame.current.scale.y = 0.88 + Math.sin(clock.elapsedTime * 6 + x) * 0.13;
  });
  return <group position={world(x, y)}>
    <mesh position={[0, 0.75, 0]}><cylinderGeometry args={[0.07, 0.11, 0.6, 6]} /><meshStandardMaterial color="#6c4730" /></mesh>
    <mesh ref={flame} position={[0, 1.13, 0]}><coneGeometry args={[0.13, 0.34, 6]} /><meshBasicMaterial color="#f4ae55" /></mesh>
    <pointLight position={[0, 1.2, 0]} color="#f5a857" intensity={1.5} distance={3.5} decay={2} />
  </group>;
}

function Entrance({ entrance }: { entrance: ExtractionVisualState["entrances"][number] }) {
  const accent = `#${entrance.accent.toString(16).padStart(6, "0")}`;
  return <group position={world(entrance.x, entrance.y)}>
    <mesh position={[0, 0.06, 0]}><boxGeometry args={[0.87, 0.16, 0.87]} /><meshStandardMaterial color={entrance.opened ? "#42434a" : accent} emissive={accent} emissiveIntensity={entrance.opened ? 0.03 : 0.14} /></mesh>
    <mesh position={[-0.33, 0.48, 0]}><boxGeometry args={[0.16, 0.95, 0.22]} /><meshStandardMaterial color={colors.wall} /></mesh>
    <mesh position={[0.33, 0.48, 0]}><boxGeometry args={[0.16, 0.95, 0.22]} /><meshStandardMaterial color={colors.wall} /></mesh>
    <mesh position={[0, 0.92 + (entrance.id % 3) * 0.05, 0]}><boxGeometry args={[0.85, 0.16, 0.26]} /><meshStandardMaterial color={accent} /></mesh>
    <mesh position={[0, 0.49, 0.02]}><boxGeometry args={[0.42, 0.65, 0.07]} /><meshStandardMaterial color={entrance.opened ? "#241f27" : "#49332b"} /></mesh>
    <mesh position={[0, 0.5, 0.09]}><torusGeometry args={[0.13 + (entrance.id % 2) * 0.04, 0.035, 5, 8]} /><meshBasicMaterial color={accent} /></mesh>
  </group>;
}

function Portal({ x, y, reduced }: { x: number; y: number; reduced: boolean }) {
  const ring = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => { if (ring.current && !reduced) ring.current.rotation.z = Math.sin(clock.elapsedTime * 0.8) * 0.08; });
  return <group position={world(x, y)}>
    <mesh position={[0, 0.12, 0]}><cylinderGeometry args={[0.45, 0.5, 0.16, 12]} /><meshStandardMaterial color="#173e43" emissive="#176b68" emissiveIntensity={0.3} /></mesh>
    <mesh ref={ring} position={[0, 0.63, 0]}><torusGeometry args={[0.36, 0.075, 8, 24]} /><meshStandardMaterial color={colors.teal} emissive={colors.teal} emissiveIntensity={0.75} /></mesh>
    <pointLight position={[0, 0.65, 0]} color={colors.teal} intensity={2} distance={3} />
  </group>;
}

function ExplorerPlaceholder({ x, y, arena }: { x: number; y: number; arena: boolean }) {
  const group = useRef<THREE.Group>(null);
  return <group ref={group} position={world(x, y)} scale={arena ? 1.3 : 1}>
    <mesh position={[0, 0.36, 0]}><coneGeometry args={[0.28, 0.72, 7]} /><meshStandardMaterial color="#5e464e" /></mesh>
    <mesh position={[0, 0.8, 0]}><sphereGeometry args={[0.17, 8, 6]} /><meshStandardMaterial color="#e3b88f" /></mesh>
    <mesh position={[0, 0.97, -0.02]}><coneGeometry args={[0.23, 0.3, 7]} /><meshStandardMaterial color="#2a2437" /></mesh>
    <mesh position={[0, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.29, 0.35, 16]} /><meshBasicMaterial color={colors.gold} side={THREE.DoubleSide} /></mesh>
    {arena && <Html center position={[0, 0.2, 0.45]} className="arena-player-label" style={{ pointerEvents: "none" }}>YOU</Html>}
  </group>;
}

function Scene({ state, reduced, onReady, onAnimation }: { state: ExtractionVisualState; reduced: boolean; onReady: (ready: boolean) => void; onAnimation: (name: string) => void }) {
  const arena = state.entrances.length > 0;
  return <>
    <Camera />
    {arena ? <KayKitArena state={state} reduced={reduced} /> : <>
      <color attach="background" args={[colors.grout]} />
      <ambientLight intensity={1.8} color="#c2b4bc" />
      <directionalLight position={[5, 12, 7]} intensity={2.3} color="#dfcaad" />
      <Tiles map={state.map} />
      <Torch x={2} y={2} reduced={reduced} /><Torch x={13} y={7} reduced={reduced} />
    </>}
    {state.encounter && <group position={world(state.encounter.x, state.encounter.y)}>
      <mesh position={[0, 0.25, 0]}><cylinderGeometry args={[0.4, 0.5, 0.5, 8]} /><meshStandardMaterial color="#4a3a36" /></mesh>
      <mesh position={[0, 0.6, 0]}><icosahedronGeometry args={[0.24, 0]} /><meshStandardMaterial color={state.encounter.opened ? "#5c5c65" : colors.gold} emissive={state.encounter.opened ? "#000000" : "#7b4b16"} emissiveIntensity={0.5} /></mesh>
    </group>}
    {state.returnDoor && <Entrance entrance={{ ...state.returnDoor, id: 0, opened: false, accent: 0x83d7c5 }} />}
    {state.portal && <Portal {...state.portal} reduced={reduced} />}
    {state.hazards && <>
      <mesh position={[state.hazards.slime.x - 7.5, 0.12, state.hazards.slime.y - 4.5]}><sphereGeometry args={[0.28, 8, 6]} /><meshStandardMaterial color="#7a5ac1" emissive="#462973" emissiveIntensity={0.45} /></mesh>
      <mesh position={[state.hazards.spike.x - 7.5, 0.16, state.hazards.spike.y - 4.5]}><coneGeometry args={[0.3, 0.32, 5]} /><meshStandardMaterial color={state.hazards.phase === "Active" ? "#eb7173" : "#72717a"} /></mesh>
    </>}
    <Suspense fallback={<ExplorerPlaceholder x={state.player.x} y={state.player.y} arena={arena} />}>
      <AnimatedRogue state={state} reduced={reduced} arena={arena} onReady={onReady} onAnimation={onAnimation} />
    </Suspense>
  </>;
}

export default function ThreeDungeonBoard({ state, onMove, onInteract, onFailure }: Props) {
  const callbacks = useRef({ onMove, onInteract });
  const stateRef = useRef(state);
  useEffect(() => { callbacks.current = { onMove, onInteract }; stateRef.current = state; }, [onMove, onInteract, state]);
  const lastMove = useRef(0);
  const reduced = useReducedMotion();
  const [characterReady, setCharacterReady] = useState(false);
  const [animation, setAnimation] = useState("loading");
  const onReady = useCallback((ready: boolean) => setCharacterReady(ready), []);
  const onAnimation = useCallback((name: string) => setAnimation(name), []);
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (!stateRef.current.active || document.querySelector("dialog[open],.wallet-adapter-dropdown-list-active")) return;
      if (document.activeElement?.matches("input,textarea,select,[contenteditable=true]") || event.target instanceof HTMLButtonElement) return;
      const key = event.key.toLowerCase();
      const direction: Direction | undefined = key === "w" || key === "arrowup" ? 0 : key === "d" || key === "arrowright" ? 1 : key === "s" || key === "arrowdown" ? 2 : key === "a" || key === "arrowleft" ? 3 : undefined;
      if (direction !== undefined) {
        event.preventDefault();
        if (performance.now() - lastMove.current >= 115) { lastMove.current = performance.now(); callbacks.current.onMove(direction); }
      } else if ((key === "e" || key === " ") && !event.repeat) {
        const portal = stateRef.current.portal;
        if (portal && Math.abs(stateRef.current.player.x - portal.x) + Math.abs(stateRef.current.player.y - portal.y) <= 1) return;
        event.preventDefault(); callbacks.current.onInteract();
      }
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, []);
  return <>
    <div className="game-canvas extraction-three-canvas" aria-label="Isometric dungeon map: use WASD or arrow keys to move" data-renderer="three" data-character-ready={characterReady} data-animation={animation}>
      <Canvas dpr={[1, 1.5]} gl={{ antialias: false, powerPreference: "low-power", alpha: false }}
        onCreated={({ gl }) => gl.domElement.addEventListener("webglcontextlost", onFailure, { once: true })}>
        <Scene state={state} reduced={reduced} onReady={onReady} onAnimation={onAnimation} />
      </Canvas>
    </div>
    <div className="touch-controls" aria-label="Touch game controls">
      <div className="touch-pad">
        <button aria-label="Move up" onClick={() => onMove(0)}>↑</button>
        <div><button aria-label="Move left" onClick={() => onMove(3)}>←</button><button aria-label="Move down" onClick={() => onMove(2)}>↓</button><button aria-label="Move right" onClick={() => onMove(1)}>→</button></div>
      </div>
      <p className="hunt-key-hints"><kbd>WASD</kbd> move <span>·</span> <kbd>E</kbd> interact</p>
      <button className="touch-interact" aria-label="Interact" onClick={onInteract}>Interact <span aria-hidden="true">· E</span></button>
    </div>
  </>;
}

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(media.matches);
    const frame = requestAnimationFrame(update);
    media.addEventListener("change", update);
    return () => { cancelAnimationFrame(frame); media.removeEventListener("change", update); };
  }, []);
  return reduced;
}
