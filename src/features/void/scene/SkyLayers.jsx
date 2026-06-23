import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useAudioStore } from '../../../store/useAudioStore';
import { getAudioEngineInstance } from '../../../audio/AudioEngine';

/**
 * SkyLayers (Immersive Holographic Spirographs)
 * 
 * Redesigned to be incredibly SUBTLE. Instead of objects blocking the view,
 * this creates a massive, ethereal 3D structure of flowing lines (Lissajous knots)
 * that surround the camera. When the user moves the mouse/OrbitControls,
 * they feel "inside" the energy structure, perfectly blending with the 
 * Thermal/Void colorimetry in the background.
 */

// Math generator for a 3D Lissajous Knot (Spirograph)
function generateSpiro(pointsCount, a, b, c, scale) {
  const positions = new Float32Array(pointsCount * 3);
  for (let i = 0; i < pointsCount; i++) {
    // Large multiplier creates many intersecting wraps
    const t = (i / pointsCount) * Math.PI * 150; 
    
    positions[i * 3 + 0] = Math.sin(a * t) * scale;
    positions[i * 3 + 1] = Math.sin(b * t) * scale;
    positions[i * 3 + 2] = Math.cos(c * t) * scale * 1.5; // Elongate for tunnel effect
  }
  return positions;
}

const vertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uBass;
  uniform float uTreble;
  
  varying float vDepthAlpha;
  
  void main() {
    vec3 pos = position;
    
    // Subtle audio reaction: expand lines outward slightly on bass
    float distXY = length(pos.xy);
    if(distXY > 0.1) {
       pos.xy += (pos.xy / distXY) * uBass * 1.5;
    }
    
    // High frequency adds a slight wave ripple
    float ripple = sin(pos.z * 0.5 - uTime * 2.0) * uTreble;
    pos.x += ripple;
    pos.y += ripple;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    
    // Smooth depth fade so lines disappear gracefully in the distance
    vDepthAlpha = smoothstep(50.0, 5.0, -mvPosition.z);
  }
`;

const fragmentShader = /* glsl */ `
  uniform float uTemperature;
  varying float vDepthAlpha;
  
  vec3 getCold() { return vec3(0.05, 0.15, 0.45); } // Deep aesthetic blue
  vec3 getHot() { return vec3(1.0, 0.2, 0.1); }     // Intense thermal red/orange
  
  void main() {
    // Perfectly match the 2D Thermal colorimetry
    vec3 color = mix(getCold(), getHot(), uTemperature);
    
    // Very low opacity. It's a subtle holographic environment, not a solid object.
    float alpha = vDepthAlpha * (0.08 + uTemperature * 0.1);
    
    gl_FragColor = vec4(color, alpha);
  }
`;

export default function SkyLayers() {
  const engine = getAudioEngineInstance();
  const groupRef = useRef();
  const materialRefs = useRef([]);

  const POINTS_COUNT = 15000;

  // We create 3 distinct spirograph layers wrapping the camera
  const spirographs = useMemo(() => {
    return [
      { geo: generateSpiro(POINTS_COUNT, 3.1, 2.9, 1.5, 20), speed: 0.02 },
      { geo: generateSpiro(POINTS_COUNT, 4.2, 1.8, 2.1, 28), speed: -0.015 },
      { geo: generateSpiro(POINTS_COUNT, 1.5, 3.5, 2.8, 35), speed: 0.03 },
    ];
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
    
    // Slowly rotate the entire structure so it feels like you're drifting
    if (groupRef.current) {
      groupRef.current.rotation.y = state.clock.elapsedTime * 0.05;
      groupRef.current.rotation.z = state.clock.elapsedTime * 0.02;
    }

    let bass = 0;
    let treble = 0;

    if (freq?.length) {
      bass = (freq[0] + freq[1] + freq[2] + freq[3]) / (4 * 255);
      treble = (freq[10] + freq[11] + freq[12] + freq[13]) / (4 * 255);
    }

    // Update uniforms for all lines
    materialRefs.current.forEach(mat => {
      if (mat) {
        mat.uniforms.uTime.value = state.clock.elapsedTime;
        mat.uniforms.uTemperature.value = temperature;
        mat.uniforms.uBass.value = bass;
        mat.uniforms.uTreble.value = treble;
      }
    });
  });

  return (
    <group ref={groupRef}>
      {spirographs.map((spiro, i) => (
        <line key={i}>
          <bufferGeometry>
            <bufferAttribute
              attach="attributes-position"
              count={POINTS_COUNT}
              array={spiro.geo}
              itemSize={3}
            />
          </bufferGeometry>
          <shaderMaterial
            ref={el => materialRefs.current[i] = el}
            vertexShader={vertexShader}
            fragmentShader={fragmentShader}
            uniforms={THREE.UniformsUtils.clone(uniforms)}
            transparent={true}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </line>
      ))}
    </group>
  );
}