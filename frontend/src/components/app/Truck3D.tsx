import { Canvas, useFrame } from "@react-three/fiber";
import { Environment, Lightformer, RoundedBox } from "@react-three/drei";
import { useMemo, useRef } from "react";
import type { Group, Mesh } from "three";

const BOX_L = 5.2,
  BOX_H = 2,
  BOX_W = 2;
const COLS = 6,
  ROWS = 2,
  LAYERS = 2; // 24 bultos

function Cargo({ freePct }: { freePct: number }) {
  const total = COLS * ROWS * LAYERS;
  const filled = Math.round(total * (1 - freePct / 100));
  const items = useMemo(() => {
    const out: [number, number, number][] = [];
    // se llena desde el frente (cabina) hacia atrás
    for (let c = 0; c < COLS; c++)
      for (let l = 0; l < LAYERS; l++)
        for (let r = 0; r < ROWS; r++) {
          out.push([BOX_L / 2 - 0.45 - c * 0.82, 0.5 + l * 0.9, -0.45 + r * 0.9]);
        }
    return out;
  }, []);
  return (
    <>
      {items.slice(0, filled).map((p, i) => (
        <mesh key={i} position={p} castShadow>
          <boxGeometry args={[0.76, 0.84, 0.84]} />
          <meshStandardMaterial color={i % 3 ? "#c9894f" : "#b57740"} roughness={0.8} />
        </mesh>
      ))}
    </>
  );
}

function Wheel({ x, z }: { x: number; z: number }) {
  const ref = useRef<Mesh>(null);
  useFrame((_, d) => {
    if (ref.current) ref.current.rotation.y -= Math.min(d, 0.05) * 8;
  });
  return (
    <mesh ref={ref} position={[x, 0.45, z]} rotation={[Math.PI / 2, 0, 0]} castShadow>
      <cylinderGeometry args={[0.45, 0.45, 0.35, 20]} />
      <meshStandardMaterial color="#1f2328" roughness={0.9} />
    </mesh>
  );
}

function Truck({ freePct }: { freePct: number }) {
  const g = useRef<Group>(null);
  useFrame(({ clock }) => {
    if (g.current) g.current.position.y = Math.sin(clock.elapsedTime * 9) * 0.015;
  });
  return (
    <group ref={g}>
      {/* cabina */}
      <RoundedBox args={[1.6, 1.9, 2]} radius={0.15} position={[3.6, 1.45, 0]} castShadow>
        <meshStandardMaterial color="#c6f432" roughness={0.4} />
      </RoundedBox>
      <mesh position={[4.41, 1.8, 0]}>
        <boxGeometry args={[0.02, 0.7, 1.7]} />
        <meshStandardMaterial color="#2a3340" metalness={0.6} roughness={0.15} />
      </mesh>
      {/* chasis */}
      <mesh position={[0.6, 0.6, 0]}>
        <boxGeometry args={[7.6, 0.25, 1.8]} />
        <meshStandardMaterial color="#2b2f36" />
      </mesh>
      {/* vagón transparente */}
      <group position={[0, 0.75, 0]}>
        <mesh position={[0, BOX_H / 2, 0]}>
          <boxGeometry args={[BOX_L, BOX_H, BOX_W]} />
          <meshStandardMaterial color="#e8edf2" transparent opacity={0.18} depthWrite={false} />
        </mesh>
        <mesh position={[0, 0.03, 0]} receiveShadow>
          <boxGeometry args={[BOX_L, 0.06, BOX_W]} />
          <meshStandardMaterial color="#8a9099" />
        </mesh>
        <Cargo freePct={freePct} />
      </group>
      {[-1.9, -0.9, 3.4].flatMap((x) => [
        <Wheel key={x + "a"} x={x} z={0.95} />,
        <Wheel key={x + "b"} x={x} z={-0.95} />,
      ])}
    </group>
  );
}

function Road() {
  const dashes = useRef<Group>(null);
  useFrame((_, d) => {
    if (dashes.current) {
      dashes.current.position.x -= Math.min(d, 0.05) * 6;
      if (dashes.current.position.x < -3) dashes.current.position.x += 3;
    }
  });
  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[60, 8]} />
        <meshStandardMaterial color="#3a3f47" roughness={0.95} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]}>
        <planeGeometry args={[80, 60]} />
        <meshStandardMaterial color="#9fb07a" />
      </mesh>
      <group ref={dashes}>
        {Array.from({ length: 20 }, (_, i) => (
          <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[-30 + i * 3, 0.01, 2.3]}>
            <planeGeometry args={[1.5, 0.12]} />
            <meshStandardMaterial color="#f4f1e6" />
          </mesh>
        ))}
      </group>
    </>
  );
}

export default function Truck3D({ freePct }: { freePct: number }) {
  return (
    <div className="h-full w-full" data-scene-ready>
      <Canvas
        shadows
        camera={{ position: [-7, 5, 8], fov: 38 }}
        dpr={[1, 2]}
        onCreated={({ camera }) => camera.lookAt(0.6, 1, 0)}
      >
        <color attach="background" args={["#dfe7d5"]} />
        <fog attach="fog" args={["#dfe7d5", 14, 30]} />
        <ambientLight intensity={0.4} />
        <directionalLight
          position={[6, 10, 6]}
          intensity={1.6}
          castShadow
          shadow-mapSize={[1024, 1024]}
        />
        <Environment>
          <Lightformer intensity={2} position={[0, 5, 0]} scale={[10, 10, 1]} />
          <Lightformer
            intensity={1}
            position={[-5, 1, -1]}
            rotation-y={Math.PI / 2}
            scale={[20, 1, 1]}
          />
        </Environment>
        <Road />
        <Truck freePct={freePct} />
      </Canvas>
    </div>
  );
}
