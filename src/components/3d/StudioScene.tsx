import React, { useRef } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame } from '@react-three/fiber';
import { ContactShadows, Environment, Lightformer } from '@react-three/drei';
import { LaptopModel } from './LaptopModel';
import { CPUArchitecture } from './CPUArchitecture';
import { DataFlowParticles } from './DataFlowParticles';
import { ComponentId, ExecutionStage } from '../../types';
import { getActiveSceneZone } from '../../data/sceneZones';
import { scrollStore } from '../../stores/scrollStore';

interface StudioSceneProps {
  scrollProgress: number; // 0.0 to 1.0
  activeComponentId: ComponentId | null;
  onSelectComponent: (id: ComponentId) => void;
  highlightedComponents?: ComponentId[];
  currentStage: ExecutionStage | null;
  /** True while a full-screen modal covers the scene */
  isPaused?: boolean;
}

// Pre-allocated static scratch vectors to eliminate per-frame GC allocations
const tempTargetPos = new THREE.Vector3();
const tempLookTarget = new THREE.Vector3();

// [progress, camera position, look-at target]
const EXPLODED_KEYFRAMES: [number, THREE.Vector3Tuple, THREE.Vector3Tuple][] = [
  [0.45, [0.0, 3.4, 2.2], [0.0, 0.2, 0.4]],
  [0.55, [4.0, 4.0, 7.0], [0.0, 1.3, 0.0]],
  [0.65, [3.6, 3.8, 7.2], [0.0, 1.3, 0.2]],
  [0.8, [-3.4, 3.2, 7.2], [0.0, 1.2, 0.3]],
  [0.89, [-3.0, 4.6, 6.0], [0.0, 1.7, -0.3]],
  [0.95, [2.4, 5.0, 6.2], [0.0, 1.8, -0.6]],
  [1.0, [4.2, 4.2, 8.0], [0.0, 1.2, 0.0]]
];

const scratch = new THREE.Vector3();

function lerpKeyframes(progress: number) {
  const last = EXPLODED_KEYFRAMES.length - 1;
  let i = 0;
  while (i < last - 1 && progress >= EXPLODED_KEYFRAMES[i + 1][0]) i++;
  const [startAt, fromPos, fromLook] = EXPLODED_KEYFRAMES[i];
  const [endAt, toPos, toLook] = EXPLODED_KEYFRAMES[i + 1];
  const t = THREE.MathUtils.clamp((progress - startAt) / (endAt - startAt), 0, 1);
  tempTargetPos.fromArray(fromPos).lerp(scratch.fromArray(toPos), t);
  tempLookTarget.fromArray(fromLook).lerp(scratch.fromArray(toLook), t);
}

// Camera controller that smoothly animates camera position & lookAt target based on scroll progress
const CinematicCameraController: React.FC<{ scrollProgress: number; activeComponentId: ComponentId | null }> = ({
  scrollProgress: propScroll,
  activeComponentId
}) => {
  const currentPos = useRef(new THREE.Vector3(4.5, 2.6, 5.2));
  const currentTarget = useRef(new THREE.Vector3(0, 0, 0));

  const shift = useRef({ x: 0, y: 0 });

  useFrame(({ camera, size }, delta) => {
    const ease = 1 - Math.exp(-5 * delta); // same speed at any frame rate
    // Read from continuous 60fps lerp store
    const scrollProgress = scrollStore.currentProgress !== undefined ? scrollStore.currentProgress : propScroll;

    // 1. Determine base camera position based on synchronized scene zone timeline
    if (scrollProgress < 0.12) {
      // 0–12% (HERO): Closed laptop, cinematic 3/4 angle
      tempTargetPos.set(4.5, 2.6, 5.2);
      tempLookTarget.set(0, 0, 0);
    } else if (scrollProgress < 0.28) {
      // 12–28%: Laptop rotates forward & lid opens
      const t = (scrollProgress - 0.12) / (0.28 - 0.12);
      tempTargetPos.set(
        THREE.MathUtils.lerp(4.5, 0.0, t),
        THREE.MathUtils.lerp(2.6, 2.0, t),
        THREE.MathUtils.lerp(5.2, 4.6, t)
      );
      tempLookTarget.set(0, THREE.MathUtils.lerp(0, 0.3, t), 0);
    } else if (scrollProgress < 0.45) {
      // 28–45%: Screen activation & camera pushes into motherboard / CPU socket reveal
      const t = (scrollProgress - 0.28) / (0.45 - 0.28);
      tempTargetPos.set(
        THREE.MathUtils.lerp(0.0, 0.0, t),
        THREE.MathUtils.lerp(2.0, 3.4, t),
        THREE.MathUtils.lerp(4.6, 2.2, t)
      );
      tempLookTarget.set(0, THREE.MathUtils.lerp(0.3, 0.2, t), THREE.MathUtils.lerp(0, 0.4, t));
    } else {
      // 45–100%: exploded architecture. Every zone keeps the whole stack in frame.
      lerpKeyframes(scrollProgress);
    }

    if (activeComponentId && scrollProgress >= 0.45) {
      tempTargetPos.y += 0.2;
    }

    // Portrait screens see less horizontally, so pull back to keep the model in frame
    const { width, height } = size;
    const pullBack = Math.max(1, Math.min(2, 1.25 / (width / height)));
    tempTargetPos.sub(tempLookTarget).multiplyScalar(pullBack).add(tempLookTarget);

    // Slide the picture into the space the docked panel leaves free
    const zone = getActiveSceneZone(scrollProgress);
    const isDocked = width > 1024;
    let shiftX = 0;
    let shiftY = 0;
    if (zone === 'HERO') {
      if (isDocked) shiftX = 0.2;
      else shiftY = 0.24;
    } else if (zone === 'ARCHITECTURE') {
      if (isDocked) shiftX = activeComponentId ? -0.12 : 0.1;
      else shiftY = -0.22;
    } else if (zone === 'EXECUTION' || zone === 'CACHE' || zone === 'PIPELINE') {
      if (isDocked) shiftX = activeComponentId ? -0.12 : 0.2;
      else shiftY = -0.28;
    }
    shift.current.x += (shiftX - shift.current.x) * ease;
    shift.current.y += (shiftY - shift.current.y) * ease;
    (camera as THREE.PerspectiveCamera).setViewOffset(
      width, height, -shift.current.x * width, -shift.current.y * height, width, height
    );

    // Smooth camera damping for buttery 60fps cinematic movement
    currentPos.current.lerp(tempTargetPos, ease);
    currentTarget.current.lerp(tempLookTarget, ease);

    camera.position.copy(currentPos.current);
    camera.lookAt(currentTarget.current);
  });

  return null;
};

export const StudioScene: React.FC<StudioSceneProps> = ({
  scrollProgress,
  activeComponentId,
  onSelectComponent,
  highlightedComponents = [],
  currentStage,
  isPaused = false
}) => {
  return (
    <div style={{ position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh', zIndex: 1 }}>
      <Canvas
        shadows
        frameloop={isPaused ? 'never' : 'always'}
        camera={{ position: [4.5, 2.6, 5.2], fov: 42 }}
        dpr={[1, 1.5]}
        gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      >
        <CinematicCameraController
          scrollProgress={scrollProgress}
          activeComponentId={activeComponentId}
        />

        {/* =================================================== */}
        {/* STUDIO LIGHTING RIG                                */}
        {/* =================================================== */}
        {/* The metallic materials need something to reflect; without this they render black.
            Built from light panels so no HDR file is downloaded. */}
        <Environment resolution={128} environmentIntensity={0.7}>
          <Lightformer intensity={1.6} position={[0, 6, 0]} rotation-x={Math.PI / 2} scale={[12, 12, 1]} color="#cfd8e3" />
          <Lightformer intensity={2.2} position={[-6, 2, 2]} rotation-y={Math.PI / 2} scale={[8, 3, 1]} color="#8fb4d9" />
          <Lightformer intensity={1.8} position={[6, 2, 3]} rotation-y={-Math.PI / 2} scale={[8, 3, 1]} color="#ffffff" />
          <Lightformer intensity={1.2} position={[0, 2, 8]} rotation-y={Math.PI} scale={[12, 4, 1]} color="#dfe6ee" />
          <Lightformer intensity={1.0} position={[0, 1, -8]} scale={[12, 2, 1]} color="#ff8a3d" />
        </Environment>

        {/* Ambient Fill */}
        <ambientLight intensity={0.45} color="#e6edf3" />

        {/* Studio Key Light */}
        <directionalLight
          position={[6, 8, 5]}
          intensity={1.5}
          castShadow
          shadow-mapSize-width={512}
          shadow-mapSize-height={512}
          shadow-camera-near={1}
          shadow-camera-far={25}
          shadow-camera-left={-5}
          shadow-camera-right={5}
          shadow-camera-top={5}
          shadow-camera-bottom={-5}
          shadow-bias={-0.0001}
          color="#ffffff"
        />

        {/* Rim Light */}
        <directionalLight
          position={[-6, 4, -5]}
          intensity={0.9}
          color="#94a3b8"
        />

        {/* Subtle Signature Orange Studio Accent Light */}
        <pointLight
          position={[0, 3.5, 1]}
          intensity={0.65}
          color="#ff6a00"
          distance={10}
        />

        {/* =================================================== */}
        {/* 3D SCENE OBJECTS                                   */}
        {/* =================================================== */}
        <LaptopModel
          scrollProgress={scrollProgress}
          activeComponentId={activeComponentId}
        />

        <CPUArchitecture
          scrollProgress={scrollProgress}
          activeComponentId={activeComponentId}
          onSelectComponent={onSelectComponent}
          highlightedComponents={highlightedComponents}
        />

        {/* 3D Datapath Particle Bus */}
        <DataFlowParticles
          currentStage={currentStage}
          scrollProgress={scrollProgress}
        />

        {/* Contact Shadow on Studio Ground */}
        <ContactShadows
          position={[0, -0.18, 0]}
          opacity={0.65}
          scale={10}
          blur={1.8}
          far={4}
          color="#000000"
        />

        {/* Studio Floor Grid Plane */}
        <mesh position={[0, -0.19, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[40, 40]} />
          <meshStandardMaterial
            color="#090a0c"
            roughness={0.9}
            metalness={0.1}
          />
        </mesh>
      </Canvas>
    </div>
  );
};

