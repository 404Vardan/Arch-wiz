import React, { useEffect } from 'react';
import * as THREE from 'three';
import { Canvas, useThree } from '@react-three/fiber';
import { EngineState } from '../../engine/CPUExecutionEngine';
import { ComponentId } from '../../types';
import { SimulatorDatapath } from './SimulatorDatapath';

interface SimulatorSceneProps {
  engineState: EngineState;
  isPlaying: boolean;
  onInspectComponent?: (id: ComponentId) => void;
}

// Bounds of the datapath layout, including margins
const LAYOUT = { width: 17.6, height: 9.6, centerX: 0.2, centerY: -0.65 };

/** Keeps the whole datapath in frame at any canvas size. */
const FitDatapath: React.FC = () => {
  const camera = useThree((state) => state.camera) as THREE.PerspectiveCamera;
  const size = useThree((state) => state.size);
  useEffect(() => {
    const halfTan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const aspect = size.width / Math.max(1, size.height);
    const distance = Math.max(LAYOUT.height / 2 / halfTan, LAYOUT.width / 2 / (halfTan * aspect));
    camera.position.set(LAYOUT.centerX, LAYOUT.centerY, distance);
    camera.updateProjectionMatrix();
  }, [camera, size]);
  return null;
};

export const SimulatorScene: React.FC<SimulatorSceneProps> = ({
  engineState,
  isPlaying,
  onInspectComponent
}) => {
  return (
    <div style={{ width: '100%', height: '100%', position: 'relative', overflowX: 'auto', overflowY: 'hidden' }}>
      {/* Below this width the cards become unreadable, so narrow screens pan instead */}
      <div style={{ width: '100%', minWidth: '860px', height: '100%' }}>
      <Canvas
        camera={{ position: [0.4, -0.65, 12.6], fov: 46 }}
        dpr={[1, 1.5]}
        gl={{
          antialias: true,
          powerPreference: 'high-performance'
        }}
        style={{ background: '#090b0f' }}
      >
        <FitDatapath />

        {/* Technical Studio Lighting */}
        <ambientLight intensity={0.85} />
        <directionalLight position={[6, 8, 8]} intensity={1.5} />
        <directionalLight position={[-6, -4, 4]} intensity={0.5} color="#38bdf8" />
        <pointLight position={[0, 0, 3]} intensity={0.8} color="#ff6a00" />

        {/* Studio Background Grid Line Details */}
        <mesh position={[0, 0, -0.6]}>
          <planeGeometry args={[80, 60]} />
          <meshBasicMaterial color="#0b0e14" />
        </mesh>

        {/* Dedicated 3D Datapath Layout */}
        <SimulatorDatapath
          engineState={engineState}
          isPlaying={isPlaying}
          onInspectComponent={onInspectComponent}
        />
      </Canvas>
      </div>
    </div>
  );
};
