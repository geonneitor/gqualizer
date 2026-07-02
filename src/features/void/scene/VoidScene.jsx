import { Canvas, useThree, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { EffectComposer, Bloom } from '@react-three/postprocessing';
import { useAudioStore } from '../../../store/useAudioStore';
import { useEffect, useState } from 'react';
import { getDeviceProfile, getQualityPreset } from '../../../audio/deviceProfiler';
import Audiolito from '../../../components/canvas/Audiolito';
import { Environment } from '@react-three/drei';
import { ChromaticAberration, Noise, Vignette } from '@react-three/postprocessing';
import { BlendFunction } from 'postprocessing';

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
 *
 * D-02: Quality preset from deviceProfiler drives dpr and bloom parameters
 * so the scene degrades gracefully on low-end / integrated GPUs.
 */
export default function VoidScene({ activeTab }) {
  const isZenMode = useAudioStore(s => s.isZenMode);

  // D-02: device-adaptive quality preset (probed once on mount)
  const [qualityPreset, setQualityPreset] = useState({
    dpr:          [1, 1.5],
    bloomEnabled: true,
    bloomIntensity: 1.5,
  });

  useEffect(() => {
    getDeviceProfile().then(profile => {
      const preset = getQualityPreset(profile);
      setQualityPreset({
        // Three-tier DPR: low-end caps at 1.0, high-end allows 1.5, mid allows 1.25
        dpr: preset.dpr === 1.0
          ? [1, 1.0]
          : preset.dpr >= 1.5
            ? [1, 1.5]
            : [1, 1.25],
        bloomEnabled: preset.bloomEnabled,
        // Low-end: reduce bloom intensity to ease fragment shader load
        bloomIntensity: preset.thermalQuality === 'low' ? 0.6 : 1.5,
      });
    }).catch(() => {
      // Device profiling is best-effort; keep defaults on error.
    });
  }, []);

  return (
    <Canvas
      camera={{ position: [0, 0, 8], fov: 60 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      dpr={qualityPreset.dpr}
      style={{ position: 'absolute', inset: 0, background: 'transparent' }}
      frameloop={activeTab === 'void' || isZenMode ? 'always' : 'never'}
    >
      <ambientLight intensity={0.2} />
      <Environment preset="studio" />

      <Audiolito />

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

      {qualityPreset.bloomEnabled && (
        <EffectComposer disableNormalPass multisampling={0}>
          <Bloom
            intensity={qualityPreset.bloomIntensity * 1.5} // Boost bloom for plasma
            luminanceThreshold={0.5}
            luminanceSmoothing={0.9}
            mipmapBlur
          />
          <ChromaticAberration blendFunction={BlendFunction.NORMAL} offset={[0.002, 0.002]} />
          <Noise opacity={0.02} />
          <Vignette eskil={false} offset={0.1} darkness={1.1} />
        </EffectComposer>
      )}
    </Canvas>
  );
}
