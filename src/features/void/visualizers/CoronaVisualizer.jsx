import React, { useRef, useEffect, useMemo, useState } from 'react';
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

// --- 3D DISTANT STARS COMPONENT ---
const starsVertexShader = /* glsl */ `
  varying float vAlpha;
  attribute float offset;
  uniform float uTime;
  uniform float uBass;
  
  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    
    // Size reacts violently to bass and distance (reduced base size by half)
    gl_PointSize = (0.75 + uBass * 2.5) * (60.0 / -mvPosition.z);
    
    // Twinkle effect (out of sync per star using offset)
    vAlpha = 0.3 + 0.5 * sin(uTime * 1.5 + offset);
    vAlpha += uBass * 1.2; // Flash brightly on beat
  }
`;

const starsFragmentShader = /* glsl */ `
  varying float vAlpha;
  uniform float uOpacity;
  
  void main() {
    vec2 coord = gl_PointCoord - vec2(0.5);
    float dist = length(coord);
    
    // Exponential falloff creates a realistic soft glow instead of a hard circle
    float glow = exp(-dist * 8.0);
    
    // Add a subtle cross-shaped glare (anamorphic-style starburst)
    float glare = exp(-abs(coord.x) * 25.0) + exp(-abs(coord.y) * 25.0);
    
    // Combine core glow and glare, fading out at the edges
    float finalIntensity = max(glow, glare * 0.4) * max(0.0, 1.0 - (dist * 2.0));
    
    // Core white, edge cyan/blue
    vec3 color = mix(vec3(0.3, 0.7, 1.0), vec3(1.0, 1.0, 1.0), finalIntensity);
    
    gl_FragColor = vec4(color, vAlpha * finalIntensity * uOpacity * 1.5);
  }
`;

function DistantStars({ isActiveTab }) {
  const engine = getAudioEngineInstance();
  const materialRef = useRef();
  
  const uniforms = useMemo(() => ({
    uTime: { value: 0 },
    uBass: { value: 0 },
    uOpacity: { value: isActiveTab ? 1.0 : 0.2 }
  }), [isActiveTab]);

  const [geometry] = useState(() => {
    const geo = new THREE.BufferGeometry();
    const count = 800; // Massively increased star count for hyperspace feel
    const positions = new Float32Array(count * 3);
    const offsets = new Float32Array(count);
    
    for(let i=0; i<count; i++) {
      // Very far background stars, spread out widely
      positions[i*3] = (Math.random() - 0.5) * 100;
      positions[i*3+1] = (Math.random() - 0.5) * 100;
      positions[i*3+2] = -10 - Math.random() * 50; // Deep in Z
      offsets[i] = Math.random() * Math.PI * 2;
    }
    
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('offset', new THREE.BufferAttribute(offsets, 1));
    return geo;
  });

  useFrame((state, delta) => {
    let bass = 0;
    const isPlaying = useAudioStore.getState().isPlaying;
    if (isPlaying) {
      const { freq } = engine.getAnalyserData();
      if (freq?.length) {
        bass = (freq[0] + freq[1] + freq[2] + freq[3]) / (4 * 255);
        bass = Math.pow(bass, 1.5);
      }
    }
    // Make stars fly towards the user
    const positions = geometry.attributes.position.array;
    for(let i=0; i < positions.length; i+=3) {
      positions[i+2] += delta * 3.5; // Fly forward in Z (slower drifting speed)
      if (positions[i+2] > 5) {
        positions[i+2] = -50 - Math.random() * 20; // Reset far away organically
      }
    }
    geometry.attributes.position.needsUpdate = true;

    if (materialRef.current) {
      materialRef.current.uniforms.uTime.value = state.clock.elapsedTime;
      materialRef.current.uniforms.uBass.value = bass;
    }
  });

  return (
    <points geometry={geometry}>
      <shaderMaterial
        ref={materialRef}
        vertexShader={starsVertexShader}
        fragmentShader={starsFragmentShader}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

// --- MAIN VISUALIZER ---
export default function CoronaVisualizer({ isActiveTab }) {
  const isZenMode = useAudioStore(s => s.isZenMode);
  const engine = getAudioEngineInstance();
  const bgRef = useRef(null);
  const gasRef = useRef(null);
  const containerRef = useRef(null);

  // Persistent animation state across frames
  const visualState = useRef({
    persistentZoom: 0,
    scareActive: false,
    scareMultiplier: 0,
    smoothGas: 0
  });

  useEffect(() => {
    let animationFrameId;
    
    const updateAudioReactivity = () => {
      const { freq } = engine.getAnalyserData();
      const isPlaying = useAudioStore.getState().isPlaying;
      
      let bass = 0;
      let mid = 0;
      let totalEnergy = 0;

      if (isPlaying && freq?.length) {
        // Bass (Punch)
        bass = (freq[0] + freq[1] + freq[2] + freq[3]) / (4 * 255);
        // Mids (Atmosphere / Gas) - Bins 5 to 15
        for (let i = 5; i < 15; i++) mid += freq[i];
        mid = mid / (10 * 255);

        for (let i = 0; i < 16; i++) totalEnergy += freq[i];
      }
      
      const isSilent = isPlaying && totalEnergy < 10;

      if (bgRef.current && containerRef.current) {
        const vs = visualState.current;
        
        // 1. Slow, inevitable approach
        if (isPlaying) {
          vs.persistentZoom += 0.00008; 
          // Cap the zoom so it doesn't eventually consume the screen
          if (vs.persistentZoom > 0.15) vs.persistentZoom = 0.15;
        }

        // 2. Terrifying Jumpscare Logic
        if (!isSilent && !vs.scareActive && Math.random() > 0.9992) {
          vs.scareActive = true;
          vs.scareMultiplier = 0.15 + (Math.random() * 0.1); 
        }
        
        if (vs.scareActive) {
          vs.scareMultiplier *= 0.92;
          if (vs.scareMultiplier < 0.001) {
            vs.scareActive = false;
            vs.scareMultiplier = 0;
          }
        }

        // 3. Discomfort / Uncanny Valley: Very slow, irregular breathing scale
        const time = Date.now() / 1000;
        const uncannyScale = Math.sin(time * 0.3) * 0.015 + Math.sin(time * 0.77) * 0.01;
        
        // CORE NEBULA (EYE) REACTIVITY - Fast, snappy bass
        const coreScale = 1.0 + vs.persistentZoom + uncannyScale + (bass * 0.05) + vs.scareMultiplier;
        bgRef.current.style.transform = `scale(${coreScale})`;
        
        const brightness = 0.5 + bass * 1.2;
        const contrast = 1.2 + bass * 0.8;
        const saturate = 1.2 + bass * 0.5;
        const hueShift = bass * -40;
        
        bgRef.current.style.filter = `brightness(${brightness}) contrast(${contrast}) saturate(${saturate}) hue-rotate(${hueShift}deg) drop-shadow(0 0 ${bass * 30}px rgba(255, 0, 0, 0.4))`;

        // GAS LAYER REACTIVITY - Slow, lingering mids (Atmosphere)
        // Apply heavy smoothing for persistence
        vs.smoothGas = vs.smoothGas * 0.95 + mid * 0.05;
        if (gasRef.current) {
          const gasBrightness = 0.4 + vs.smoothGas * 1.5;
          const gasScale = 1.0 + vs.persistentZoom + (vs.smoothGas * 0.1);
          gasRef.current.style.transform = `scale(${gasScale})`;
          // The gas changes hue wildly but smoothly based on the midrange frequencies
          gasRef.current.style.filter = `hue-rotate(${60 + vs.smoothGas * 180}deg) saturate(${1.8 + vs.smoothGas}) blur(16px) brightness(${gasBrightness})`;
        }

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
      
      {/* Dynamic 3D-like Nebula Layers (bg-cover removes black borders) */}
      <div className="absolute inset-0 z-0 flex items-center justify-center pointer-events-none mix-blend-screen">
        
        {/* Layer 0: Ambient Deep Glow (Bleeds into the stars completely breaking the silhouette) */}
        <motion.div
          initial={{ scale: 1.0, rotate: 0, x: 0, y: 0 }}
          animate={{ scale: 1.1, rotate: -360, x: [0, -30, 20, 0], y: [0, 20, -30, 0] }}
          transition={{ 
            scale: { duration: 120, repeat: Infinity, repeatType: "reverse", ease: "easeInOut" },
            rotate: { duration: 1800, repeat: Infinity, ease: "linear" },
            x: { duration: 90, repeat: Infinity, ease: "easeInOut", repeatType: "reverse" },
            y: { duration: 110, repeat: Infinity, ease: "easeInOut", repeatType: "reverse" }
          }}
          className="absolute w-[140vmin] h-[140vmin] md:w-[100vmin] md:h-[100vmin] opacity-30 pointer-events-none"
        >
          <div 
            className="w-full h-full bg-center bg-cover bg-no-repeat rounded-full"
            style={{ 
              backgroundImage: 'url(/nebulosa.jpg)',
              maskImage: 'radial-gradient(circle at center, black 10%, transparent 85%)',
              WebkitMaskImage: 'radial-gradient(circle at center, black 10%, transparent 85%)',
              filter: 'saturate(2.0) blur(40px)'
            }}
          />
        </motion.div>

        {/* Layer 1: Core Nebula */}
        <motion.div
          initial={{ scale: 0.9, rotate: 0, x: 0, y: 0 }}
          animate={{ scale: 1.0, rotate: 360, x: [0, 10, -10, 0], y: [0, -10, 10, 0] }}
          transition={{ 
            scale: { duration: 60, repeat: Infinity, repeatType: "reverse", ease: "easeInOut" },
            rotate: { duration: 1200, repeat: Infinity, ease: "linear" },
            x: { duration: 40, repeat: Infinity, ease: "easeInOut", repeatType: "reverse" },
            y: { duration: 50, repeat: Infinity, ease: "easeInOut", repeatType: "reverse" }
          }}
          className="absolute w-[90vmin] h-[90vmin] md:w-[70vmin] md:h-[70vmin]"
        >
          <div 
            ref={bgRef}
            className="w-full h-full bg-center bg-cover bg-no-repeat transition-transform duration-75 ease-out opacity-80 rounded-full"
            style={{ 
              backgroundImage: 'url(/nebulosa.jpg)',
              maskImage: 'radial-gradient(ellipse at center, black 40%, transparent 80%)',
              WebkitMaskImage: 'radial-gradient(ellipse at center, black 40%, transparent 80%)'
            }}
          />
        </motion.div>

        {/* Layer 2: Subtle Foreground Ethereal Gas (Wobbling to simulate gas drift) */}
        <motion.div
          initial={{ scale: 1.0, rotate: 45, x: 0, y: 0 }}
          animate={{ scale: 1.2, rotate: -315, x: [0, -25, 15, 0], y: [0, 25, -15, 0] }}
          transition={{ 
            scale: { duration: 90, repeat: Infinity, repeatType: "reverse", ease: "easeInOut" },
            rotate: { duration: 1500, repeat: Infinity, ease: "linear" },
            x: { duration: 65, repeat: Infinity, ease: "easeInOut", repeatType: "reverse" },
            y: { duration: 75, repeat: Infinity, ease: "easeInOut", repeatType: "reverse" }
          }}
          className="absolute w-[105vmin] h-[105vmin] md:w-[85vmin] md:h-[85vmin] opacity-40 mix-blend-screen pointer-events-none"
        >
          {/* gasRef connects to the independent Mid-frequency audio reactivity */}
          <div 
            ref={gasRef}
            className="w-full h-full bg-center bg-cover bg-no-repeat rounded-full transition-transform duration-500 ease-out"
            style={{ 
              backgroundImage: 'url(/nebulosa.jpg)',
              maskImage: 'radial-gradient(ellipse at center, transparent 20%, black 45%, transparent 75%)',
              WebkitMaskImage: 'radial-gradient(ellipse at center, transparent 20%, black 45%, transparent 75%)',
              filter: 'hue-rotate(60deg) saturate(1.8) blur(16px)'
            }}
          />
        </motion.div>

      </div>

      {/* Deep Space Vignette (Pushes the edges into total darkness to hide image bounds) */}
      <div className="absolute inset-0 z-10 pointer-events-none bg-[radial-gradient(ellipse_at_center,transparent_0%,rgba(0,0,0,0.95)_70%,#000_100%)]" />

      {/* 3D WEBGL OVERLAY */}
      <Canvas
        camera={{ position: [0, 0, 10], fov: 45 }}
        gl={{ antialias: false, alpha: true, powerPreference: 'low-power' }}
        style={{ position: 'absolute', inset: 0, background: 'transparent' }}
        frameloop={isActiveTab || isZenMode ? 'always' : 'never'}
        className="z-20 mix-blend-screen"
      >
        <DistantStars isActiveTab={isActiveTab} />
      </Canvas>
      
    </div>
  );
}
