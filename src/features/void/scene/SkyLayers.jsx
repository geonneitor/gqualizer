import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useAudioStore } from '../../../store/useAudioStore';
import { getAudioEngineInstance } from '../../../audio/AudioEngine';

/**
 * SkyLayers (Tomorrowland Festival Particles)
 * 
 * Replaces the geometric 3D network with an atmospheric, volumetric particle system.
 * Thousands of fireflies / stardust particles float around the camera.
 * - Sub-bass pushes particles violently outward from the center (festival pyro/laser feel).
 * - Treble causes massive glowing flashes on random particles.
 * - Temperature colors the entire dust field, perfectly cohesing with ThermalVisualizer.
 */

function generateParticles(count) {
  const positions = new Float32Array(count * 3);
  const randoms = new Float32Array(count * 3);
  
  for (let i = 0; i < count; i++) {
    // Generate inside a large volume around the camera
    const radius = 3 + Math.random() * 45;
    const theta = Math.random() * Math.PI * 2;
    // Concentrate slightly around the horizon (phi near 0)
    const phi = (Math.random() - 0.5) * Math.PI * 0.8; 
    
    positions[i * 3 + 0] = radius * Math.cos(theta) * Math.cos(phi);
    positions[i * 3 + 1] = radius * Math.sin(phi);
    positions[i * 3 + 2] = radius * Math.sin(theta) * Math.cos(phi) - 5; // offset in Z to center mass in front
    
    // x: size variation, y: color/drift variation, z: explosion reactivity
    randoms[i * 3 + 0] = Math.random();
    randoms[i * 3 + 1] = Math.random();
    randoms[i * 3 + 2] = Math.random();
  }
  return { positions, randoms };
}

const vertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uBass;
  uniform float uTreble;
  
  attribute vec3 aRandom;
  
  varying float vAlpha;
  varying float vGlow;
  
  void main() {
    vec3 p = position;
    
    // Slow drift based on time and randoms (ambient wind)
    p.y += sin(uTime * 0.15 + aRandom.x * 10.0) * 3.0;
    p.x += cos(uTime * 0.12 + aRandom.y * 10.0) * 3.0;
    
    // Explosion from center on Bass
    vec3 center = vec3(0.0, 0.0, -10.0);
    vec3 dir = normalize(p - center);
    
    // Bass pushes particles outward violently (pyrotechnics / laser burst effect)
    // aRandom.z ensures some particles shoot out further/faster than others
    p += dir * uBass * 18.0 * aRandom.z;
    
    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    
    // Particle size
    float baseSize = 8.0 + aRandom.x * 20.0;
    
    // Treble makes some particles flash huge like strobes
    // Use a sharp wave to only flash a few at a time
    float flash = pow(sin(uTime * 5.0 + aRandom.z * 100.0) * 0.5 + 0.5, 20.0);
    float size = baseSize + flash * uTreble * 150.0;
    
    // Perspective scale
    gl_PointSize = size * (12.0 / -mvPosition.z);
    
    // Depth fade so they disappear gracefully in the distance or right at the camera
    vAlpha = smoothstep(60.0, 5.0, -mvPosition.z) * smoothstep(0.5, 2.0, -mvPosition.z);
    
    // Treble glow factor to pass to fragment
    vGlow = aRandom.y + flash * uTreble;
  }
`;

const fragmentShader = /* glsl */ `
  uniform float uTemperature;
  
  varying float vAlpha;
  varying float vGlow;
  
  vec3 getCold() { return vec3(0.05, 0.25, 0.8); } // Electric blue
  vec3 getHot() { return vec3(1.0, 0.3, 0.05); }   // Fire orange/red
  
  void main() {
    // Make circular particles with soft glow falloff
    vec2 pt = gl_PointCoord - vec2(0.5);
    float r = length(pt);
    if (r > 0.5) discard;
    
    // Smooth radial gradient for the particle
    float falloff = 1.0 - (r * 2.0);
    falloff = pow(falloff, 1.5); // sharpen the core
    
    // Base thermal color
    vec3 baseColor = mix(getCold(), getHot(), uTemperature);
    
    // Flashing particles get a bright white/cyan core
    vec3 coreColor = mix(baseColor, vec3(1.0, 1.0, 1.0), clamp(vGlow * 0.8, 0.0, 1.0));
    
    // Overall alpha depends on depth, falloff, and audio energy
    float alpha = vAlpha * falloff * (0.2 + uTemperature * 0.4 + vGlow * 0.6);
    
    gl_FragColor = vec4(coreColor, alpha);
  }
`;

export default function SkyLayers() {
  const engine = getAudioEngineInstance();
  const groupRef = useRef();
  const materialRef = useRef();

  const POINTS_COUNT = 12000;

  const { positions, randoms } = useMemo(() => {
    return generateParticles(POINTS_COUNT);
  }, []);

  const uniforms = useMemo(() => ({
    uTime: { value: 0 },
    uTemperature: { value: 0 },
    uBass: { value: 0 },
    uTreble: { value: 0 }
  }), []);

  useFrame((state) => {
    const { freq } = engine.getAnalyserData();
    const temperature = useAudioStore.getState().globalTemperature;
    
    // Slowly rotate the entire festival space to feel like floating
    if (groupRef.current) {
      groupRef.current.rotation.y = state.clock.elapsedTime * 0.03;
      groupRef.current.rotation.z = state.clock.elapsedTime * 0.01;
    }

    let bass = 0;
    let treble = 0;

    if (freq?.length) {
      // Average lowest frequencies (kick/sub)
      bass = (freq[0] + freq[1] + freq[2] + freq[3]) / (4 * 255);
      // Boost the bass value a bit to make the explosion punchier
      bass = Math.pow(bass, 1.5); 
      
      // High frequencies for strobes
      treble = (freq[10] + freq[11] + freq[12] + freq[13]) / (4 * 255);
    }

    if (materialRef.current) {
      materialRef.current.uniforms.uTime.value = state.clock.elapsedTime;
      materialRef.current.uniforms.uTemperature.value = temperature;
      materialRef.current.uniforms.uBass.value = bass;
      materialRef.current.uniforms.uTreble.value = treble;
    }
  });

  return (
    <group ref={groupRef}>
      <points>
        <bufferGeometry>
          <bufferAttribute
            attach="attributes-position"
            count={POINTS_COUNT}
            array={positions}
            itemSize={3}
          />
          <bufferAttribute
            attach="attributes-aRandom"
            count={POINTS_COUNT}
            array={randoms}
            itemSize={3}
          />
        </bufferGeometry>
        <shaderMaterial
          ref={materialRef}
          vertexShader={vertexShader}
          fragmentShader={fragmentShader}
          uniforms={uniforms}
          transparent={true}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </points>
    </group>
  );
}