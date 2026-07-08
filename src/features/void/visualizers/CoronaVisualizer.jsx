import React, { useRef, useEffect, useMemo } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { motion } from 'framer-motion';
import { useAudioStore } from '../../../store/useAudioStore';
import { getAudioEngineInstance } from '../../../audio/AudioEngine';

/**
 * CoronaVisualizer (Hybrid 2D/3D Edition)
 * 
 * - Background: The user's genuine MyCn18 image, scaled down and distant.
 * - Foreground: A clean, realistic, subtle eye that matches the nebula.
 */

const eyeVertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const eyeFragmentShader = /* glsl */ `
  varying vec2 vUv;
  uniform float uTime;
  uniform float uBass;

  void main() {
    // Center UVs and squash vertically to make an oval (like a real eye)
    vec2 uv = vUv - 0.5;
    uv.y *= 1.8; 
    
    float dist = length(uv);
    
    // Outer soft fade
    float alpha = smoothstep(0.4, 0.1, dist);
    if (alpha <= 0.0) discard;
    
    // Iris color matching the exact cyan of the MyCn18 nebula
    vec3 irisColor = vec3(0.0, 0.8, 0.7);
    
    // Pupil (Dark center)
    float pupil = smoothstep(0.06, 0.12, dist);
    
    // Center bright white star/glare
    float star = smoothstep(0.04, 0.0, dist);
    
    vec3 finalColor = irisColor * pupil;
    
    // Intense star flash on bass
    finalColor += vec3(1.0, 1.0, 1.0) * star * (1.0 + uBass * 3.0);
    
    // Whole iris glows softly on bass
    finalColor += irisColor * uBass * 0.8 * smoothstep(0.3, 0.1, dist);
    
    gl_FragColor = vec4(finalColor, alpha);
  }
`;

// --- 3D NERVOUS COSMIC EYE COMPONENT ---
function NervousCosmicEye() {
  const engine = getAudioEngineInstance();
  const eyeRef = useRef();
  const materialRef = useRef();

  // For the darting movement
  const targetPos = useRef(new THREE.Vector3(0, 0, 0));
  const currentPos = useRef(new THREE.Vector3(0, 0, 0));
  const lastDartTime = useRef(0);

  const uniforms = useMemo(() => ({
    uTime: { value: 0 },
    uBass: { value: 0 }
  }), []);

  useFrame((state) => {
    const { freq } = engine.getAnalyserData();
    const isPlaying = useAudioStore.getState().isPlaying;
    let bass = 0;

    if (isPlaying && freq?.length) {
      bass = (freq[0] + freq[1] + freq[2] + freq[3]) / (4 * 255);
      bass = Math.pow(bass, 1.5);
    }

    if (materialRef.current) {
      materialRef.current.uniforms.uTime.value = state.clock.elapsedTime;
      materialRef.current.uniforms.uBass.value = bass;
    }

    // Darting Logic: Every 0.5s to 3s, pick a new random target
    if (state.clock.elapsedTime - lastDartTime.current > 0.5 + Math.random() * 2.5) {
      // Dart rapidly to a side. The movement radius is much smaller now.
      targetPos.current.x = (Math.random() - 0.5) * 0.8;
      targetPos.current.y = (Math.random() - 0.5) * 0.3;
      lastDartTime.current = state.clock.elapsedTime;
    }

    // Return to center slowly if not darting, or snap to target if just darted
    currentPos.current.lerp(targetPos.current, 0.2); // Faster twitch
    targetPos.current.lerp(new THREE.Vector3(0, 0, 0), 0.08); // Auto-return to center

    if (eyeRef.current) {
      eyeRef.current.position.copy(currentPos.current);
      // Slight dilation on bass
      const scale = 1.0 + bass * 0.2;
      eyeRef.current.scale.set(scale, scale, scale);
    }
  });

  return (
    <group ref={eyeRef} position={[0, 0, 0]}>
      {/* Small, clean procedural eye matching the nebula scale */}
      <mesh>
        <planeGeometry args={[1.5, 1.5]} />
        <shaderMaterial
          ref={materialRef}
          vertexShader={eyeVertexShader}
          fragmentShader={eyeFragmentShader}
          uniforms={uniforms}
          transparent={true}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>
      
      {/* Sparse Stardust floating in front of the eye */}
      <points>
        <bufferGeometry>
          <bufferAttribute 
            attach="attributes-position" 
            count={100} 
            array={new Float32Array(300).map(() => (Math.random() - 0.5) * 15)} 
            itemSize={3} 
          />
        </bufferGeometry>
        <pointsMaterial size={0.04} color="#00ffcc" transparent opacity={0.3} blending={THREE.AdditiveBlending} depthWrite={false} />
      </points>
    </group>
  );
}


// --- MAIN VISUALIZER ---
export default function CoronaVisualizer({ isActiveTab }) {
  const isZenMode = useAudioStore(s => s.isZenMode);
  const engine = getAudioEngineInstance();
  const bgRef = useRef(null);
  const containerRef = useRef(null);

  useEffect(() => {
    let animationFrameId;
    
    const updateAudioReactivity = () => {
      const { freq } = engine.getAnalyserData();
      const isPlaying = useAudioStore.getState().isPlaying;
      
      let bass = 0;
      let totalEnergy = 0;

      if (isPlaying && freq?.length) {
        bass = (freq[0] + freq[1] + freq[2] + freq[3]) / (4 * 255);
        for (let i = 0; i < 16; i++) totalEnergy += freq[i];
      }
      
      const isSilent = isPlaying && totalEnergy < 10;

      if (bgRef.current && containerRef.current) {
        // Bass pulses the background scale slightly
        const audioScale = 1.0 + bass * 0.02;
        bgRef.current.style.transform = `scale(${audioScale})`;
        
        // Deep, spooky styling
        const brightness = 0.6 + bass * 0.5;
        const contrast = 1.1 + bass * 0.4;
        bgRef.current.style.filter = `brightness(${brightness}) contrast(${contrast}) saturate(1.2) hue-rotate(-5deg)`;

        // Horror Glitch Logic in Silence
        if (isSilent && Math.random() > 0.95) {
          containerRef.current.style.opacity = '0'; 
        } else {
          containerRef.current.style.opacity = '1';
        }
      }

      animationFrameId = requestAnimationFrame(updateAudioReactivity);
    };

    if (isActiveTab || isZenMode) {
      updateAudioReactivity();
    }

    return () => cancelAnimationFrame(animationFrameId);
  }, [isActiveTab, isZenMode]);

  return (
    <div ref={containerRef} className="absolute inset-0 w-full h-full overflow-hidden bg-[#020101] transition-opacity duration-75">
      
      {/* Scaled down background. Centered, not covering the whole screen */}
      <motion.div
        initial={{ scale: 0.6 }}
        animate={{ scale: 0.65 }}
        transition={{ duration: 60, repeat: Infinity, repeatType: "reverse", ease: "linear" }}
        className="absolute inset-0 z-0 flex items-center justify-center pointer-events-none"
      >
        <div 
          ref={bgRef}
          className="w-full h-full bg-center bg-contain bg-no-repeat transition-transform duration-75 ease-out"
          style={{ backgroundImage: 'url(/nebulosa.jpg)' }}
        />
      </motion.div>

      {/* Deep Space Vignette (Pushes the edges into total darkness) */}
      <div className="absolute inset-0 z-10 pointer-events-none bg-[radial-gradient(ellipse_at_center,transparent_10%,rgba(0,0,0,0.9)_70%,#000_100%)]" />

      {/* 3D WEBGL OVERLAY */}
      <Canvas
        camera={{ position: [0, 0, 10], fov: 45 }}
        gl={{ antialias: false, alpha: true, powerPreference: 'low-power' }}
        style={{ position: 'absolute', inset: 0, background: 'transparent' }}
        frameloop={isActiveTab || isZenMode ? 'always' : 'never'}
        className="z-20 mix-blend-screen"
      >
        <NervousCosmicEye />
      </Canvas>
      
    </div>
  );
}
