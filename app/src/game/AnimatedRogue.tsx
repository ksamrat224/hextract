"use client";

import { Html, useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { clone as cloneSkeleton } from "three/examples/jsm/utils/SkeletonUtils.js";
import type { ExtractionVisualState } from "./extraction-visual-state";
import { rogueVisualEvents } from "./rogue-visual-events";

const base = "/models/characters/rogue/";
const clipNames = ["Idle_A", "Walking_A", "Interact", "PickUp", "Hit_A", "Death_A", "Death_A_Pose"] as const;
type ClipName = typeof clipNames[number];
type Snapshot = NonNullable<ExtractionVisualState["run"]>;
const world = (x: number, y: number): [number, number, number] => [x - 7.5, 0, y - 4.5];

/** All effects below read confirmed practice state. The parent remains the sole owner of grid position. */
export function AnimatedRogue({ state, reduced, arena, onReady, onAnimation }: {
  state: ExtractionVisualState;
  reduced: boolean;
  arena: boolean;
  onReady: (ready: boolean) => void;
  onAnimation: (name: string) => void;
}) {
  const character = useGLTF(`${base}Rogue.glb`);
  const general = useGLTF(`${base}Rig_Medium_General.glb`);
  const movement = useGLTF(`${base}Rig_Medium_MovementBasic.glb`);
  const dagger = useGLTF(`${base}dagger.gltf`);
  const rogue = useMemo(() => cloneSkeleton(character.scene), [character.scene]);
  const modelRef = useRef<THREE.Group>(null);
  useEffect(() => {
    const copies: THREE.Material[] = [];
    rogue.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      const cloneMaterial = (material: THREE.Material) => {
        const copy = material.clone();
        copy.transparent = true;
        copy.depthWrite = false;
        copies.push(copy);
        return copy;
      };
      object.material = Array.isArray(object.material) ? object.material.map(cloneMaterial) : cloneMaterial(object.material);
    });
    return () => copies.forEach(copy => copy.dispose());
  }, [rogue]);
  useEffect(() => {
    // GLTFLoader removes the dot from bone names for Three.js animation binding.
    const hand = rogue.getObjectByName("handslotr");
    if (!hand) throw new Error("KayKit Rogue is missing its right-hand accessory slot");
    const accessory = dagger.scene.clone(true);
    accessory.name = "Rogue dagger";
    accessory.scale.setScalar(0.72);
    const copies: THREE.Material[] = [];
    accessory.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      const cloneMaterial = (material: THREE.Material) => {
        const copy = material.clone();
        copy.transparent = true;
        copy.depthWrite = false;
        copies.push(copy);
        return copy;
      };
      object.material = Array.isArray(object.material) ? object.material.map(cloneMaterial) : cloneMaterial(object.material);
    });
    hand.add(accessory);
    return () => { hand.remove(accessory); copies.forEach(copy => copy.dispose()); };
  }, [dagger.scene, rogue]);

  const clips = useMemo(() => {
    const source = [...general.animations, ...movement.animations];
    return Object.fromEntries(clipNames.map(name => {
      const found = source.find(clip => clip.name === name);
      if (!found) throw new Error(`KayKit animation ${name} is missing`);
      const clip = found.clone();
      // Grid coordinates own horizontal movement. KayKit's animated root may only bob vertically.
      clip.tracks = clip.tracks.map(track => {
        if (track.name !== "root.position" || !(track instanceof THREE.VectorKeyframeTrack)) return track;
        const copy = track.clone();
        for (let i = 0; i < copy.values.length; i += 3) { copy.values[i] = 0; copy.values[i + 2] = 0; }
        return copy;
      });
      return [name, clip];
    })) as Record<ClipName, THREE.AnimationClip>;
  }, [general.animations, movement.animations]);
  const mixer = useMemo(() => new THREE.AnimationMixer(rogue), [rogue]);
  const actionsRef = useRef<Record<ClipName, THREE.AnimationAction> | null>(null);
  useEffect(() => {
    actionsRef.current = Object.fromEntries(clipNames.map(name => [name, mixer.clipAction(clips[name])])) as Record<ClipName, THREE.AnimationAction>;
    return () => { actionsRef.current = null; };
  }, [mixer, clips]);
  const currentAction = useRef<ClipName | null>(null);
  const queue = useRef<ClipName[]>([]);
  const oneShot = useRef(false);
  const position = useRef<THREE.Group>(null);
  const facing = useRef<THREE.Group>(null);
  const glow = useRef<THREE.Mesh>(null);
  const glowMaterial = useRef<THREE.MeshBasicMaterial>(null);
  const previous = useRef<Snapshot | null>(null);
  const previousScene = useRef<number | null | undefined>(undefined);
  const extractionAge = useRef<number | null>(null);
  const fading = useRef(false);
  const target = useMemo(() => world(state.player.x, state.player.y), [state.player.x, state.player.y]);
  const [initialPosition] = useState(() => world(state.player.x, state.player.y));

  const play = useCallback((name: ClipName, once = false) => {
    const actions = actionsRef.current;
    if (!actions) return;
    if (currentAction.current === name && !once) return;
    const prior = currentAction.current ? actions[currentAction.current] : null;
    const next = actions[name];
    next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1);
    next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
    next.clampWhenFinished = once || name === "Death_A_Pose";
    next.play();
    if (prior && prior !== next) prior.crossFadeTo(next, reduced ? 0.01 : 0.18, false);
    currentAction.current = name;
    oneShot.current = once;
    onAnimation(name);
  }, [onAnimation, reduced]);

  useEffect(() => {
    if (state.run?.status === "dead") play("Death_A_Pose");
    else play("Idle_A");
    onReady(true);
    return () => { onReady(false); mixer.stopAllAction(); mixer.uncacheRoot(rogue); };
  // This setup belongs to the cloned rig; changing visual state must not reset playback.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mixer, rogue]);

  useEffect(() => {
    const finish = (event: { action: THREE.AnimationAction }) => {
      if (!currentAction.current || actionsRef.current?.[currentAction.current] !== event.action) return;
      const next = queue.current.shift();
      if (next) play(next, true);
      else { oneShot.current = false; if (state.run?.status === "dead") play("Death_A_Pose"); else play("Idle_A"); }
    };
    mixer.addEventListener("finished", finish);
    return () => mixer.removeEventListener("finished", finish);
  }, [mixer, play, state.run?.status]);

  useEffect(() => {
    const now = state.run;
    const before = previous.current;
    previous.current = now;
    const scene = now?.scene;
    if (previousScene.current !== scene) {
      previousScene.current = scene;
      if (position.current) position.current.position.set(...target);
    }
    if (!now || !before || before.id !== now.id || before.status !== "active") {
      if (now?.status !== "extracted") extractionAge.current = null;
      if (now?.status === "dead" && (!before || before.id !== now.id)) play("Death_A_Pose");
      return;
    }
    const events = rogueVisualEvents(before, now);
    if (now.status === "extracted" && events.length) extractionAge.current = 0;
    if (events.length && reduced) {
      queue.current = [];
      oneShot.current = false;
      if (now.status === "dead") play("Death_A_Pose");
      return;
    }
    if (events.length) {
      queue.current = events.slice(1);
      play(events[0], true);
    }
  }, [state.run, state.player.x, state.player.y, play, reduced, target]);

  useFrame((_, delta) => {
    mixer.update(reduced ? 0 : Math.min(delta, 0.05));
    const group = position.current;
    if (!group) return;
    const [x, , z] = target;
    const dx = x - group.position.x;
    const dz = z - group.position.z;
    const moving = Math.hypot(dx, dz) > 0.015;
    const blend = reduced ? 1 : 1 - Math.exp(-Math.min(delta, 0.05) * 13);
    group.position.x = THREE.MathUtils.lerp(group.position.x, x, blend);
    group.position.z = THREE.MathUtils.lerp(group.position.z, z, blend);
    if (moving && facing.current) {
      const yaw = Math.atan2(dx, dz);
      const turn = Math.atan2(Math.sin(yaw - facing.current.rotation.y), Math.cos(yaw - facing.current.rotation.y));
      facing.current.rotation.y += turn * (reduced ? 1 : blend);
    }
    if (!oneShot.current && state.run?.status === "active") play(moving && !reduced ? "Walking_A" : "Idle_A");
    if (extractionAge.current !== null) {
      const priorAge = extractionAge.current;
      extractionAge.current = Math.min(1.6, priorAge + delta);
      const age = extractionAge.current;
      if (age !== priorAge) {
        fading.current = true;
        const opacity = reduced ? 1 : Math.max(0, 1 - Math.max(0, age - 0.65) / 0.75);
        modelRef.current?.traverse(object => {
          if (!(object instanceof THREE.Mesh)) return;
          for (const material of Array.isArray(object.material) ? object.material : [object.material]) material.opacity = opacity;
        });
        if (glowMaterial.current) glowMaterial.current.opacity = reduced ? 0 : Math.max(0, (1 - age / 1.6) * 0.6);
        if (glow.current) glow.current.scale.setScalar(1 + age * 1.2);
      }
    } else if (fading.current) {
      fading.current = false;
      modelRef.current?.traverse(object => {
        if (!(object instanceof THREE.Mesh)) return;
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) if (material.opacity !== 1) material.opacity = 1;
      });
      if (glowMaterial.current) glowMaterial.current.opacity = 0;
      if (glow.current) glow.current.scale.setScalar(1);
    }
  });

  return <group ref={position} position={initialPosition}>
    <mesh position={[0, 0.025, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <circleGeometry args={[0.34, 16]} /><meshBasicMaterial color="#090b11" transparent opacity={0.38} depthWrite={false} />
    </mesh>
    <group ref={facing}>
      <primitive ref={modelRef} object={rogue} scale={0.55} />
    </group>
    <mesh ref={glow} position={[0, 0.09, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[0.38, 0.47, 24]} /><meshBasicMaterial ref={glowMaterial} color="#5cf5e4" transparent opacity={0} depthWrite={false} side={THREE.DoubleSide} />
    </mesh>
    {arena && <Html center position={[0, 0.18, 0.45]} className="arena-player-label" style={{ pointerEvents: "none" }}>YOU</Html>}
  </group>;
}
