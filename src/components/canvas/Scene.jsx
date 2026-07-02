import { Suspense, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Environment, PerspectiveCamera, CameraControls } from '@react-three/drei';
import { EffectComposer, Bloom, ChromaticAberration, Noise, Vignette } from '@react-three/postprocessing';
import { BlendFunction } from 'postprocessing';
import Audiolito from './Audiolito';

// The Astronaut Drift: Slowly orbits and bobs the camera
function AstronautCamera() {
  const controlsRef = useRef();

  useFrame((state) => {
    if (!controlsRef.current) return;
    const time = state.clock.getElapsedTime();
    
    // Slow drifting orbit (the astronaut losing control)
    // It oscillates slowly
    const driftX = Math.sin(time * 0.1) * 0.5;
    const driftY = Math.cos(time * 0.15) * 0.3;
    
    // We update the camera position manually to simulate floating
    // But we let CameraControls handle the looking logic
    state.camera.position.x = driftX;
    state.camera.position.y = driftY;
    
    controlsRef.current.update(state.delta);
  });

  return (
    <>
      <PerspectiveCamera makeDefault position={[0, 0, 4]} fov={45} />
      <CameraControls 
        ref={controlsRef} 
        enableZoom={false}
        enablePan={false}
        // Limit rotation so the user can look around but not get lost
        minAzimuthAngle={-Math.PI / 4}
        maxAzimuthAngle={Math.PI / 4}
        minPolarAngle={Math.PI / 3}
        maxPolarAngle={Math.PI / 1.5}
      />
    </>
  );
}

// Background gradient for the "High-end Art Installation" feel
function ArtEnvironment() {
  return (
    <>
      <color attach="background" args={['#0a0a0c']} />
      <Environment preset="studio" />
      {/* Subtle ambient light to ensure nothing is pitch black */}
      <ambientLight intensity={0.2} />
    </>
  );
}

export default function Scene() {
  return (
    <div className="absolute inset-0 w-full h-full bg-[#0a0a0c]">
      <Canvas dpr={[1, 2]} gl={{ antialias: false, powerPreference: "high-performance" }}>
        <Suspense fallback={null}>
          <ArtEnvironment />
          <AstronautCamera />
          
          <Audiolito />

          {/* Post Processing for the Premium Look */}
          <EffectComposer disableNormalPass multisampling={0}>
            {/* Bloom for the plasma glow */}
            <Bloom 
              luminanceThreshold={0.5} 
              luminanceSmoothing={0.9} 
              intensity={1.5} 
              mipmapBlur 
            />
            
            {/* Chromatic Aberration for the glass/lens distortion feel */}
            <ChromaticAberration 
              blendFunction={BlendFunction.NORMAL} 
              offset={[0.002, 0.002]} 
            />
            
            {/* Subtle noise for cinematic texture */}
            <Noise opacity={0.03} />
            
            {/* Vignette to focus the center */}
            <Vignette eskil={false} offset={0.1} darkness={1.1} />
          </EffectComposer>
        </Suspense>
      </Canvas>
    </div>
  );
}
