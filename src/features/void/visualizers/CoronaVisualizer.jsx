import React, { useRef, useEffect, useMemo, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { motion } from 'framer-motion';
import { useAudioStore } from '../../../store/useAudioStore';
import { getAudioEngineInstance } from '../../../audio/AudioEngine';

// Global shared state for ultra-fast DOM <-> WebGL communication without React re-renders
const globalSharedState = {
  warpSpeed: 0,
  mouseX: 0,
  mouseY: 0
};

/**
 * CoronaVisualizer (Hybrid 2D/3D Edition - Evolved)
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
    vec2 uv = vUv - 0.5;
    uv.y *= 1.8; 
    
    float dist = length(uv);
    float alpha = smoothstep(0.4, 0.1, dist);
    if (alpha <= 0.0) discard;
    
    vec3 irisColor = vec3(0.0, 0.8, 0.7);
    float pupil = smoothstep(0.06, 0.12, dist);
    float star = smoothstep(0.04, 0.0, dist);
    
    vec3 finalColor = irisColor * pupil;
    finalColor += vec3(1.0, 1.0, 1.0) * star * (1.0 + uBass * 3.0);
    finalColor += irisColor * uBass * 0.8 * smoothstep(0.3, 0.1, dist);
    
    gl_FragColor = vec4(finalColor, alpha);
  }
`;

// --- 3D DISTANT STARS COMPONENT ---
const starsVertexShader = /* glsl */ `
  varying float vAlpha;
  varying vec4 vScreenPos;
  attribute float offset;
  uniform float uTime;
  uniform float uBass;
  
  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    vScreenPos = gl_Position;
    
    gl_PointSize = (0.75 + uBass * 2.5) * (60.0 / -mvPosition.z);
    
    vAlpha = 0.3 + 0.5 * sin(uTime * 1.5 + offset);
    vAlpha += uBass * 1.2; 
  }
`;

const starsFragmentShader = /* glsl */ `
  varying float vAlpha;
  varying vec4 vScreenPos;
  uniform float uOpacity;
  uniform float uMouseX;
  
  void main() {
    vec2 coord = gl_PointCoord - vec2(0.5);
    float dist = length(coord);
    
    float glow = exp(-dist * 8.0);
    float glare = exp(-abs(coord.x) * 25.0) + exp(-abs(coord.y) * 25.0);
    float finalIntensity = max(glow, glare * 0.4) * max(0.0, 1.0 - (dist * 2.0));
    
    vec2 ndc = vScreenPos.xy / vScreenPos.w; // -1 to 1
    float distToCenter = length(ndc);
    float occlusion = smoothstep(0.4, 0.0, distToCenter); // 1.0 at center, 0.0 at 0.4 distance
    
    // Ambient peripheral tint (Redshift when turning head)
    float peripheralTint = abs(uMouseX) * 0.5;
    vec3 baseColor = vec3(0.3, 0.7, 1.0);
    vec3 shiftColor = vec3(1.0, 0.1, 0.2); // Redish tint at edges
    vec3 color = mix(baseColor, shiftColor, peripheralTint * dist);
    
    // Stellar Occlusion (inside the nebula)
    vec3 nebulaColor = vec3(0.9, 0.1, 0.4); // Bright magenta/red
    color = mix(color, nebulaColor, occlusion * 0.8);
    float finalAlpha = vAlpha * (1.0 - occlusion * 0.6); // fade out a bit inside nebula
    
    color = mix(color, vec3(1.0, 1.0, 1.0), finalIntensity);
    gl_FragColor = vec4(color, finalAlpha * finalIntensity * uOpacity * 1.5);
  }
`;

function DistantStars({ isActiveTab }) {
  const engine = getAudioEngineInstance();
  const materialRef = useRef();
  
  const uniforms = useMemo(() => ({
    uTime: { value: 0 },
    uBass: { value: 0 },
    uOpacity: { value: isActiveTab ? 1.0 : 0.2 },
    uMouseX: { value: 0 }
  }), [isActiveTab]);

  const [geometry] = useState(() => {
    const geo = new THREE.BufferGeometry();
    const count = 1200; 
    const positions = new Float32Array(count * 3);
    const offsets = new Float32Array(count);
    
    for(let i=0; i<count; i++) {
      positions[i*3] = (Math.random() - 0.5) * 150;
      positions[i*3+1] = (Math.random() - 0.5) * 150;
      positions[i*3+2] = -10 - Math.random() * 80; 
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
    
    // 3D Warp Speed Jumpscare Logic
    const currentWarp = globalSharedState.warpSpeed;
    const speed = 1.0 + currentWarp;
    
    const positions = geometry.attributes.position.array;
    for(let i=0; i < positions.length; i+=3) {
      positions[i+2] += delta * speed; 
      if (positions[i+2] > 5) {
        positions[i+2] = -80 - Math.random() * 20; 
      }
    }
    geometry.attributes.position.needsUpdate = true;

    // 2.5D Camera Parallax
    state.camera.rotation.y = THREE.MathUtils.lerp(state.camera.rotation.y, (globalSharedState.mouseX * Math.PI) / 8, 0.05);
    state.camera.rotation.x = THREE.MathUtils.lerp(state.camera.rotation.x, -(globalSharedState.mouseY * Math.PI) / 8, 0.05);

    if (materialRef.current) {
      materialRef.current.uniforms.uTime.value = state.clock.elapsedTime;
      materialRef.current.uniforms.uBass.value = bass;
      materialRef.current.uniforms.uMouseX.value = globalSharedState.mouseX;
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
  const pupilRef = useRef(null);
  const grainRef = useRef(null);

  const visualState = useRef({
    persistentZoom: 0,
    scareActive: false,
    scareMultiplier: 0,
    smoothGas: 0,
    blinkProgress: 0,
    blinkActive: false,
    targetMouseX: 0,
    targetMouseY: 0,
    currentMouseX: 0,
    currentMouseY: 0
  });

  // Global Mouse Tracking for Falso Paralaje
  useEffect(() => {
    const handlePointerMove = (e) => {
      const vs = visualState.current;
      vs.targetMouseX = (e.clientX / window.innerWidth) * 2 - 1;
      vs.targetMouseY = -(e.clientY / window.innerHeight) * 2 + 1;
    };
    window.addEventListener('pointermove', handlePointerMove);
    return () => window.removeEventListener('pointermove', handlePointerMove);
  }, []);

  useEffect(() => {
    let animationFrameId;
    
    const updateAudioReactivity = () => {
      const { freq } = engine.getAnalyserData();
      const isPlaying = useAudioStore.getState().isPlaying;
      
      let bass = 0;
      let mid = 0;
      let totalEnergy = 0;

      if (isPlaying && freq?.length) {
        bass = (freq[0] + freq[1] + freq[2] + freq[3]) / (4 * 255);
        for (let i = 5; i < 15; i++) mid += freq[i];
        mid = mid / (10 * 255);
        for (let i = 0; i < 16; i++) totalEnergy += freq[i];
      }
      
      const isSilent = isPlaying && totalEnergy < 10;

      if (bgRef.current && containerRef.current) {
        const vs = visualState.current;
        
        // Update Parallax State
        vs.currentMouseX += (vs.targetMouseX - vs.currentMouseX) * 0.08;
        vs.currentMouseY += (vs.targetMouseY - vs.currentMouseY) * 0.08;
        globalSharedState.mouseX = vs.currentMouseX;
        globalSharedState.mouseY = vs.currentMouseY;

        if (isPlaying) {
          vs.persistentZoom += 0.00008; 
          if (vs.persistentZoom > 0.15) vs.persistentZoom = 0.15;
        }

        // Biological Blink Logic (Transients)
        if (!isSilent && !vs.blinkActive && bass > 0.82 && Math.random() > 0.92) {
          vs.blinkActive = true;
          vs.blinkProgress = 1.0;
        }

        let scaleY = 1.0;
        let blinkDim = 1.0;
        if (vs.blinkActive) {
          vs.blinkProgress -= 0.25; // Super fast eyelid close
          if (vs.blinkProgress <= -0.5) {
            vs.blinkActive = false;
          }
          // Elastic recovery
          const p = Math.max(0, vs.blinkProgress);
          scaleY = 1.0 - (p * p); 
          blinkDim = 1.0 - p;
        }

        // Terrifying Jumpscare & Warp Speed
        if (!isSilent && !vs.scareActive && Math.random() > 0.9995) {
          vs.scareActive = true;
          vs.scareMultiplier = 0.2 + (Math.random() * 0.15); 
        }
        
        if (vs.scareActive) {
          vs.scareMultiplier *= 0.90;
          if (vs.scareMultiplier < 0.001) {
            vs.scareActive = false;
            vs.scareMultiplier = 0;
          }
        }
        
        // Pass multiplier to WebGL stars (Light Speed effect)
        globalSharedState.warpSpeed = vs.scareMultiplier * 500.0;

        const time = Date.now() / 1000;
        const uncannyScale = Math.sin(time * 0.3) * 0.015 + Math.sin(time * 0.77) * 0.01;
        
        // Smooth autonomous floating (No mouse parallax, no nystagmus)
        const floatX = Math.sin(time * 0.5) * 15;
        const floatY = Math.cos(time * 0.4) * 15;

        // Base distance (Zoomed out)
        const baseDistance = 0.70;

        // Core Nebula Transform (Perfect sync with floating)
        const coreScale = baseDistance + vs.persistentZoom + uncannyScale + (bass * 0.03) + vs.scareMultiplier;
        bgRef.current.style.transform = `translate3d(${floatX}px, ${floatY}px, 0) scale(${coreScale})`;
        
        // Soft, organic color grading
        const contrast = 1.1 + bass * 0.6; 
        const brightness = 0.8 + bass * 0.3;
        const saturate = 1.1 + bass * 0.4;
        const hueShift = bass * -30;
        
        bgRef.current.style.filter = `brightness(${brightness}) contrast(${contrast}) saturate(${saturate}) hue-rotate(${hueShift}deg)`;

        // Pupil Transform
        if (pupilRef.current) {
          pupilRef.current.style.transform = `translate3d(${floatX}px, ${floatY}px, 0) scale(${coreScale}, ${coreScale * scaleY})`;
          
          const pupBrightness = (0.7 + bass * 0.8) * blinkDim;
          // REMOVED drop-shadow to save GPU (it's fatal on low-end devices when animated every frame)
          pupilRef.current.style.filter = `brightness(${pupBrightness}) contrast(${contrast}) saturate(${saturate}) hue-rotate(${hueShift}deg)`;
        }

        // Gas Layer Transform
        vs.smoothGas = vs.smoothGas * 0.95 + mid * 0.05;
        if (gasRef.current) {
          const gasScale = baseDistance + vs.persistentZoom + (vs.smoothGas * 0.1);
          gasRef.current.style.transform = `translate3d(${floatX * 0.6}px, ${floatY * 0.6}px, 0) scale(${gasScale})`;
          const gasBrightness = (0.4 + vs.smoothGas * 1.0) * blinkDim;
          
          gasRef.current.style.filter = `hue-rotate(${60 + vs.smoothGas * 180}deg) saturate(${1.4 + vs.smoothGas}) blur(16px) brightness(${gasBrightness}) contrast(${1.0 + bass * 0.4})`;
        }

        if (grainRef.current) {
          grainRef.current.style.transform = `translate(${Math.random() * 5}px, ${Math.random() * 5}px)`;
        }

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
      
      <div className="absolute inset-0 z-0 flex items-center justify-center pointer-events-none mix-blend-screen">
        
        {/* Core Nebula (Layer 1) - Static masks on parent wrapper for GPU performance */}
        <div 
          className="absolute w-[100vmin] h-[100vmin] md:w-[80vmin] md:h-[80vmin] pointer-events-none mix-blend-lighten"
          style={{
            maskImage: 'radial-gradient(ellipse at center, transparent 10%, rgba(0,0,0,0.4) 20%, black 35%, black 100%), linear-gradient(to bottom, transparent 0%, black 15%, black 85%, transparent 100%), linear-gradient(to right, transparent 0%, black 15%, black 85%, transparent 100%)',
            maskComposite: 'intersect',
            WebkitMaskImage: 'radial-gradient(ellipse at center, transparent 10%, rgba(0,0,0,0.4) 20%, black 35%, black 100%), linear-gradient(to bottom, transparent 0%, black 15%, black 85%, transparent 100%), linear-gradient(to right, transparent 0%, black 15%, black 85%, transparent 100%)',
            WebkitMaskComposite: 'source-in'
          }}
        >
          <div 
            ref={bgRef}
            className="w-full h-full bg-center bg-cover bg-no-repeat rounded-full origin-center"
            style={{ 
              backgroundImage: 'url(/nebulosa.jpg)',
              willChange: 'transform, filter'
            }}
          />
        </div>

        {/* The Pupil (Layer 1.5) - Tiny mask to isolate center */}
        <div 
          className="absolute w-[100vmin] h-[100vmin] md:w-[80vmin] md:h-[80vmin] pointer-events-none mix-blend-screen"
          style={{
            maskImage: 'radial-gradient(ellipse at center, black 8%, rgba(0,0,0,0.5) 15%, transparent 25%)',
            WebkitMaskImage: 'radial-gradient(ellipse at center, black 8%, rgba(0,0,0,0.5) 15%, transparent 25%)'
          }}
        >
          <div 
            ref={pupilRef}
            className="w-full h-full bg-center bg-cover bg-no-repeat rounded-full origin-center"
            style={{ 
              backgroundImage: 'url(/nebulosa.jpg)',
              willChange: 'transform, filter'
            }}
          />
        </div>

        {/* Ethereal Gas (Layer 2) - Faded borders using intersect mask */}
        <div 
          className="absolute w-[115vmin] h-[115vmin] md:w-[95vmin] md:h-[95vmin] opacity-50 mix-blend-screen pointer-events-none"
          style={{
            maskImage: 'radial-gradient(ellipse at center, transparent 20%, rgba(0,0,0,0.8) 40%, rgba(0,0,0,0.4) 100%), linear-gradient(to bottom, transparent 0%, black 15%, black 85%, transparent 100%), linear-gradient(to right, transparent 0%, black 15%, black 85%, transparent 100%)',
            maskComposite: 'intersect',
            WebkitMaskImage: 'radial-gradient(ellipse at center, transparent 20%, rgba(0,0,0,0.8) 40%, rgba(0,0,0,0.4) 100%), linear-gradient(to bottom, transparent 0%, black 15%, black 85%, transparent 100%), linear-gradient(to right, transparent 0%, black 15%, black 85%, transparent 100%)',
            WebkitMaskComposite: 'source-in'
          }}
        >
          <div 
            ref={gasRef}
            className="w-full h-full bg-center bg-cover bg-no-repeat rounded-full origin-center"
            style={{ 
              backgroundImage: 'url(/nebulosa.jpg)',
              willChange: 'transform, filter'
            }}
          />
        </div>

      </div>

      <div className="absolute inset-0 z-10 pointer-events-none bg-[radial-gradient(ellipse_at_center,transparent_0%,rgba(0,0,0,0.95)_70%,#000_100%)]" />

      {/* 3D WEBGL OVERLAY */}
      <Canvas
        camera={{ position: [0, 0, 10], fov: 45 }}
        gl={{ antialias: false, alpha: true, powerPreference: 'low-power' }}
        style={{ position: 'absolute', inset: 0, background: 'transparent' }}
        frameloop={isActiveTab || isZenMode ? 'always' : 'never'}
        className="z-20 mix-blend-screen pointer-events-none"
      >
        <fog attach="fog" args={['#05001a', 15, 60]} />
        <DistantStars isActiveTab={isActiveTab} />
      </Canvas>
      
      {/* FILM GRAIN (NOISE PASS) */}
      <div 
        ref={grainRef}
        className="absolute w-[110%] h-[110%] -top-[5%] -left-[5%] z-30 pointer-events-none mix-blend-overlay"
        style={{
          backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E")`,
          opacity: 0.15,
        }}
      />
      
    </div>
  );
}
