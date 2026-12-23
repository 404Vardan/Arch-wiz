import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Html } from '@react-three/drei';

interface InstructionPacketProps {
  points: [number, number, number][];
  color: string;
  label: string;
  subLabel?: string;
  /** Shared 0..1 animation clock, advanced every frame by the parent */
  clock: React.MutableRefObject<number>;
  /** Part of the clock cycle during which this packet travels */
  window?: [number, number];
  visible: boolean;
  labelOffset?: [number, number, number];
}

export const InstructionPacket: React.FC<InstructionPacketProps> = ({
  points,
  color,
  label,
  subLabel,
  clock,
  window: [start, end] = [0, 1],
  visible,
  labelOffset = [0, 0.45, 0.35]
}) => {
  const curve = useMemo(() => {
    const vectors = points.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
    return new THREE.CatmullRomCurve3(vectors, false, 'catmullrom', 0.1);
  }, [points]);

  const groupRef = useRef<THREE.Group>(null);
  const labelRef = useRef<HTMLDivElement>(null);

  useFrame(() => {
    if (!groupRef.current) return;
    const t = Math.max(0, Math.min(1, (clock.current - start) / (end - start)));
    groupRef.current.visible = clock.current >= start && clock.current <= end;
    curve.getPoint(t, groupRef.current.position);
    // Fade the label near both ends of the bus so it never covers a component card
    if (labelRef.current) {
      labelRef.current.style.opacity = groupRef.current.visible
        ? String(Math.min(1, t / 0.16, (1 - t) / 0.16))
        : '0';
    }
  });

  if (!visible) return null;

  return (
    <group ref={groupRef} position={points[0]}>
      {/* Glowing Packet Core */}
      <mesh>
        <sphereGeometry args={[0.16, 16, 16]} />
        <meshBasicMaterial color={color} toneMapped={false} />
      </mesh>

      {/* Outer Halo */}
      <mesh>
        <sphereGeometry args={[0.26, 16, 16]} />
        <meshBasicMaterial color={color} transparent opacity={0.35} toneMapped={false} />
      </mesh>

      {/* Floating High-Contrast Value Label with collision-free offset */}
      <Html
          position={labelOffset}
          center
          transform
          distanceFactor={7.5}
          zIndexRange={[20, 100]}
        >
          <div
            ref={labelRef}
            style={{
              background: 'rgba(9, 11, 16, 0.96)',
              border: `1.5px solid ${color}`,
              borderRadius: '4px',
              padding: '3px 8px',
              boxShadow: `0 0 14px ${color}70`,
              fontFamily: "'JetBrains Mono', monospace",
              whiteSpace: 'nowrap',
              userSelect: 'none',
              pointerEvents: 'none',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '1px',
              opacity: 0,
              backdropFilter: 'blur(8px)'
            }}
          >
            <span style={{ fontSize: '11px', fontWeight: 700, color: '#ffffff', letterSpacing: '0.02em' }}>
              {label}
            </span>
            {subLabel && (
              <span style={{ fontSize: '8px', color: color, fontWeight: 600 }}>
                {subLabel}
              </span>
            )}
          </div>
      </Html>
    </group>
  );
};
