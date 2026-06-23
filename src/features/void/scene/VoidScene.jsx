import { Canvas, useThree, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { EffectComposer, Bloom } from '@react-three/postprocessing';
import { useAudioStore } from '../../../store/useAudioStore';
import SkyLayers from './SkyLayers';
import ExpansionWave from './ExpansionWave';

function ZenTransition({ isZenMode }) {
  const { camera } = useThree();
  useFrame(() => {
    const currentDist = camera.position.length();
    const distTarget = isZenMode ? 0.5 : 8;
    if (Math.abs(currentDist - distTarget) > 0.001) {
      camera.position.setLength(currentDist + (distTarget - currentDist) * (isZenMode ? 0.015 : 0.04));
    }
  });
  return null;
}

/**
 * Root Canvas component for the R3F 3D Visualizer.
 * The scene is the "sky of 10 layers" — 10 stacked planes, one per EQ band,
 * that read audio energy + session temperature through a custom fragment
 * shader. No orbs, no planets, no rings: the equalizer IS the sky.
 */
export default function VoidScene({ activeTab }) {
  const isZenMode = useAudioStore(s => s.isZenMode);

  return (
    <Canvas
      camera={{ position: [0, 0, 8], fov: 60 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      dpr={[1, 1.5]}
      style={{ position: 'absolute', inset: 0, background: 'transparent' }}
      frameloop={activeTab === 'void' || isZenMode ? 'always' : 'never'}
    >
      <ambientLight intensity={0.3} />
      <pointLight position={[0, 0, 2]} intensity={1.2} color="#7bd1fa" />

      <SkyLayers />
      <ExpansionWave />

      <OrbitControls
        enableZoom={false}
        enablePan={false}
        autoRotate={true}
        autoRotateSpeed={0.25}
        rotateSpeed={0.2}
        maxPolarAngle={Math.PI * 0.7}
        minPolarAngle={Math.PI * 0.3}
      />
      <ZenTransition isZenMode={isZenMode} />

      <EffectComposer disableNormalPass multisampling={0}>
        <Bloom
          intensity={1.5}
          luminanceThreshold={0.1}
          luminanceSmoothing={0.8}
          mipmapBlur
        />
      </EffectComposer>
    </Canvas>
  );
}
