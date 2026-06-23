/**
 * ExpansionWave.jsx — The "memorable moment" of the VOID.
 *
 * A single fullscreen 3D plane placed at the back of the scene. When an
 * expansion event fires, a spherical wavefront emanates from the center,
 * briefly tinting pixels in its wake. After ~3 seconds the wave fades to
 * zero and the plane becomes invisible until the next event.
 *
 * Implementation: a custom ShaderMaterial with a single uniform `uPulse` —
 * a 4-component vector (startTime, peak, hue, intensity). When uPulse.x is
 * in the future and `now - startTime < 3s`, the shader paints a soft ring
 * whose radius grows linearly with elapsed time.
 */

import { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useExpansionEvent } from './useExpansionEvent';

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform float uTime;       // seconds since startup
  uniform vec4  uPulse;      // (startTime, peak, hue, intensity)
  uniform vec3  uColorWarm;
  uniform vec3  uColorCool;

  // Distance from screen center, normalized so corners are at distance 1.
  float radialDist(vec2 uv) {
    vec2 c = uv - 0.5;
    return length(c) * 2.0;
  }

  void main() {
    float dist = radialDist(vUv);
    vec3 col = vec3(0.0);
    float alpha = 0.0;

    if (uPulse.x > 0.0) {
      float elapsed = uTime - uPulse.x;
      // 3-second envelope. Linear ring radius 0 → 1.4. Sharp leading edge,
      // soft trailing falloff.
      float t = clamp(elapsed / 3.0, 0.0, 1.0);
      float ringRadius = t * 1.4;

      // Soft ring: thin leading edge, wider tail.
      float ringWidth = 0.12 + t * 0.15;
      float ring = smoothstep(ringWidth, 0.0, abs(dist - ringRadius));

      // Decay over the 3 seconds.
      float decay = 1.0 - t;
      decay = decay * decay; // ease-in cubic

      vec3 waveColor = mix(uColorWarm, uColorCool, 0.4 + 0.4 * sin(uPulse.z + t * 6.0));
      col = waveColor * ring * uPulse.w * decay * 1.8;
      alpha = ring * uPulse.w * decay * 0.9;
    }

    gl_FragColor = vec4(col, alpha);
  }
`;

export default function ExpansionWave() {
  const meshRef = useRef();
  const materialRef = useRef();
  const pulse = useRef([0, 0, 0, 0]); // startTime, peak, hue, intensity
  const { clock } = useThree();

  useExpansionEvent((evt) => {
    // Map event type to a hue offset for visual variety.
    const hueByType = { sub: 0.0, treble: 0.55, temperature: 0.85 };
    const intensityByType = { sub: 1.2, treble: 1.0, temperature: 1.4 };
    pulse.current = [
      clock.elapsedTime,
      1.0,
      hueByType[evt.type] ?? 0.0,
      intensityByType[evt.type] ?? 1.0,
    ];
  });

  useFrame(() => {
    if (!materialRef.current) return;
    materialRef.current.uniforms.uTime.value = clock.elapsedTime;
    materialRef.current.uniforms.uPulse.value = new THREE.Vector4(
      pulse.current[0],
      pulse.current[1],
      pulse.current[2],
      pulse.current[3]
    );
  });

  return (
    <mesh ref={meshRef} position={[0, 0, -16]} renderOrder={100}>
      <planeGeometry args={[40, 24, 1, 1]} />
      <shaderMaterial
        ref={materialRef}
        vertexShader={vertexShader}
        fragmentShader={fragmentShader}
        uniforms={{
          uTime: { value: 0 },
          uPulse: { value: new THREE.Vector4(0, 0, 0, 0) },
          uColorWarm: { value: new THREE.Color('#ff716c') },
          uColorCool: { value: new THREE.Color('#7bd1fa') },
        }}
        transparent
        depthWrite={false}
        depthTest={false}
        blending={THREE.AdditiveBlending}
      />
    </mesh>
  );
}
