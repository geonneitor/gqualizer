import { useRef, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useVisualizerAudioStore } from '../../store/useVisualizerAudioStore';

// --- GLSL SHADERS ---

const vertexShader = `
varying vec2 vUv;
varying vec3 vPosition;
void main() {
  vUv = uv;
  vPosition = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const fragmentShader = `
uniform float uTime;
uniform float uLow;
uniform float uMid;
uniform float uHigh;
uniform vec2 uResolution;

varying vec2 vUv;
varying vec3 vPosition;

// Classic 3D Noise by Stefan Gustavson
vec4 permute(vec4 x){return mod(((x*34.0)+1.0)*x, 289.0);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159 - 0.85373472095314 * r;}
vec3 fade(vec3 t) {return t*t*t*(t*(t*6.0-15.0)+10.0);}

float cnoise(vec3 P){
  vec3 Pi0 = floor(P); // Integer part for indexing
  vec3 Pi1 = Pi0 + vec3(1.0); // Integer part + 1
  Pi0 = mod(Pi0, 289.0);
  Pi1 = mod(Pi1, 289.0);
  vec3 Pf0 = fract(P); // Fractional part for interpolation
  vec3 Pf1 = Pf0 - vec3(1.0); // Fractional part - 1.0
  vec4 ix = vec4(Pi0.x, Pi1.x, Pi0.x, Pi1.x);
  vec4 iy = vec4(Pi0.yy, Pi1.yy);
  vec4 iz0 = Pi0.zzzz;
  vec4 iz1 = Pi1.zzzz;

  vec4 ixy = permute(permute(ix) + iy);
  vec4 ixy0 = permute(ixy + iz0);
  vec4 ixy1 = permute(ixy + iz1);

  vec4 gx0 = ixy0 / 7.0;
  vec4 gy0 = fract(floor(gx0) / 7.0) - 0.5;
  gx0 = fract(gx0);
  vec4 gz0 = vec4(0.5) - abs(gx0) - abs(gy0);
  vec4 sz0 = step(gz0, vec4(0.0));
  gx0 -= sz0 * (step(0.0, gx0) - 0.5);
  gy0 -= sz0 * (step(0.0, gy0) - 0.5);

  vec4 gx1 = ixy1 / 7.0;
  vec4 gy1 = fract(floor(gx1) / 7.0) - 0.5;
  gx1 = fract(gx1);
  vec4 gz1 = vec4(0.5) - abs(gx1) - abs(gy1);
  vec4 sz1 = step(gz1, vec4(0.0));
  gx1 -= sz1 * (step(0.0, gx1) - 0.5);
  gy1 -= sz1 * (step(0.0, gy1) - 0.5);

  vec3 g000 = vec3(gx0.x,gy0.x,gz0.x);
  vec3 g100 = vec3(gx0.y,gy0.y,gz0.y);
  vec3 g010 = vec3(gx0.z,gy0.z,gz0.z);
  vec3 g110 = vec3(gx0.w,gy0.w,gz0.w);
  vec3 g001 = vec3(gx1.x,gy1.x,gz1.x);
  vec3 g101 = vec3(gx1.y,gy1.y,gz1.y);
  vec3 g011 = vec3(gx1.z,gy1.z,gz1.z);
  vec3 g111 = vec3(gx1.w,gy1.w,gz1.w);

  vec4 norm0 = taylorInvSqrt(vec4(dot(g000, g000), dot(g010, g010), dot(g100, g100), dot(g110, g110)));
  g000 *= norm0.x;
  g010 *= norm0.y;
  g100 *= norm0.z;
  g110 *= norm0.w;
  vec4 norm1 = taylorInvSqrt(vec4(dot(g001, g001), dot(g011, g011), dot(g101, g101), dot(g111, g111)));
  g001 *= norm1.x;
  g011 *= norm1.y;
  g101 *= norm1.z;
  g111 *= norm1.w;

  float n000 = dot(g000, Pf0);
  float n100 = dot(g100, vec3(Pf1.x, Pf0.yz));
  float n010 = dot(g010, vec3(Pf0.x, Pf1.y, Pf0.z));
  float n110 = dot(g110, vec3(Pf1.xy, Pf0.z));
  float n001 = dot(g001, vec3(Pf0.xy, Pf1.z));
  float n101 = dot(g101, vec3(Pf1.x, Pf0.y, Pf1.z));
  float n011 = dot(g011, vec3(Pf0.x, Pf1.yz));
  float n111 = dot(g111, Pf1);

  vec3 fade_xyz = fade(Pf0);
  vec4 n_z = mix(vec4(n000, n100, n010, n110), vec4(n001, n101, n011, n111), fade_xyz.z);
  vec2 n_yz = mix(n_z.xy, n_z.zw, fade_xyz.y);
  float n_xyz = mix(n_yz.x, n_yz.y, fade_xyz.x); 
  return 2.2 * n_xyz;
}

// SDF Helpers
float sdSphere(vec3 p, float s) {
  return length(p) - s;
}

// Mat2 rotation
mat2 rot(float a) {
  float s = sin(a), c = cos(a);
  return mat2(c, -s, s, c);
}

// The Map Function: describes the world (the shape of the audiolito)
vec2 map(vec3 p) {
  // Rotate the space slowly based on time
  p.xy *= rot(uTime * 0.2);
  p.xz *= rot(uTime * 0.1);
  
  // Base sphere
  float baseRadius = 1.0 + (uLow * 0.3); // Expands with bass
  float d = sdSphere(p, baseRadius);
  
  // Audio-reactive Noise Displacement
  float noiseFrequency = 1.5 + (uMid * 2.0);
  float noiseAmplitude = 0.3 + (uHigh * 0.8) + (uLow * 0.4);
  
  // Flowing plasma effect
  vec3 noisePos = p * noiseFrequency + vec3(0.0, uTime * 0.5, uTime * 0.2);
  float noiseVal = cnoise(noisePos);
  
  // Add a secondary higher frequency noise for detail
  float detailNoise = cnoise(p * 4.0 - uTime) * (0.1 + uHigh * 0.2);
  
  d += noiseVal * noiseAmplitude + detailNoise;
  
  // Material ID (1.0 = plasma/crystal)
  return vec2(d, 1.0);
}

// Calculate Normals for lighting
vec3 calcNormal(vec3 p) {
  const vec2 e = vec2(0.001, 0.0);
  return normalize(vec3(
    map(p + e.xyy).x - map(p - e.xyy).x,
    map(p + e.yxy).x - map(p - e.yxy).x,
    map(p + e.yyx).x - map(p - e.yyx).x
  ));
}

void main() {
  // Normalize pixel coordinates (from -1 to 1)
  vec2 uv = (vUv - 0.5) * 2.0;
  // Fix aspect ratio
  uv.x *= uResolution.x / uResolution.y;
  
  // Camera setup
  vec3 ro = vec3(0.0, 0.0, 4.0); // Ray Origin (Camera position)
  vec3 rd = normalize(vec3(uv, -1.0)); // Ray Direction
  
  // Raymarching Loop
  float t = 0.0; // Total distance traveled
  vec2 res = vec2(0.0);
  
  const int MAX_STEPS = 64;
  const float MAX_DIST = 10.0;
  const float SURF_DIST = 0.001;
  
  for(int i = 0; i < MAX_STEPS; i++) {
    vec3 p = ro + rd * t; // Current position
    res = map(p); // Distance to nearest object
    
    if(res.x < SURF_DIST || t > MAX_DIST) break;
    t += res.x;
  }
  
  vec3 color = vec3(0.0); // Background color
  
  // If we hit the object
  if(t < MAX_DIST) {
    vec3 p = ro + rd * t;
    vec3 n = calcNormal(p);
    
    // Lighting setup
    vec3 lightDir = normalize(vec3(1.0, 1.0, 1.0));
    vec3 lightDir2 = normalize(vec3(-1.0, -0.5, 0.5));
    
    // Diffuse light
    float dif = max(0.0, dot(n, lightDir));
    float dif2 = max(0.0, dot(n, lightDir2)) * 0.5;
    
    // Fresnel / Rim Lighting (Subsurface scattering feel)
    vec3 viewDir = normalize(ro - p);
    float fresnel = pow(1.0 - max(0.0, dot(n, viewDir)), 3.0);
    
    // Core Plasma Color reacting to audio
    vec3 baseColor = vec3(0.1, 0.1, 0.1);
    
    // Bass = Reds/Purples, Mid = Blues, High = Cyans/Whites
    vec3 lowColor = vec3(1.0, 0.2, 0.3) * uLow;
    vec3 midColor = vec3(0.2, 0.4, 1.0) * uMid;
    vec3 highColor = vec3(0.4, 1.0, 0.8) * uHigh;
    
    vec3 plasmaColor = baseColor + lowColor + midColor + highColor;
    
    // If no audio is playing, give it a subtle idle color
    if (uLow == 0.0 && uMid == 0.0 && uHigh == 0.0) {
      plasmaColor = vec3(0.2, 0.3, 0.4) * 0.5;
    }
    
    // Combine lighting
    color = plasmaColor * (dif + dif2 + 0.2) + fresnel * plasmaColor * 2.0;
    
    // Add specular highlight for crystal feel
    vec3 halfVector = normalize(lightDir + viewDir);
    float spec = pow(max(0.0, dot(n, halfVector)), 32.0);
    color += spec * vec3(1.0);
  }
  
  // Apply a subtle vignette to the whole screen space
  float vignette = 1.0 - length(uv) * 0.3;
  color *= vignette;
  
  gl_FragColor = vec4(color, 1.0);
}
`;

export default function Audiolito() {
  const materialRef = useRef();
  
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uLow: { value: 0 },
      uMid: { value: 0 },
      uHigh: { value: 0 },
      uResolution: { value: new THREE.Vector2(window.innerWidth, window.innerHeight) }
    }),
    []
  );

  useFrame((state) => {
    if (!materialRef.current) return;
    
    // Update Time
    materialRef.current.uniforms.uTime.value = state.clock.getElapsedTime();
    
    // Update Resolution just in case it changed
    materialRef.current.uniforms.uResolution.value.set(
      window.innerWidth * Math.min(window.devicePixelRatio, 2), 
      window.innerHeight * Math.min(window.devicePixelRatio, 2)
    );

    // Get live audio data directly (no re-renders!)
    const getFrequencies = useVisualizerAudioStore.getState().getFrequencies;
    const freqs = getFrequencies();
    
    // Smooth interpolation (lerp) for the uniforms so they don't jump too harshly
    const LERP_FACTOR = 0.1;
    
    materialRef.current.uniforms.uLow.value += (freqs.low - materialRef.current.uniforms.uLow.value) * LERP_FACTOR;
    materialRef.current.uniforms.uMid.value += (freqs.mid - materialRef.current.uniforms.uMid.value) * LERP_FACTOR;
    materialRef.current.uniforms.uHigh.value += (freqs.high - materialRef.current.uniforms.uHigh.value) * LERP_FACTOR;
  });

  return (
    <mesh>
      {/* 
        A fullscreen plane that our Raymarching fragment shader will draw onto.
        Because Raymarching calculates 3D inside the shader, we just need a 2D canvas 
        that covers the screen or a large area.
      */}
      <planeGeometry args={[10, 10]} />
      <shaderMaterial
        ref={materialRef}
        vertexShader={vertexShader}
        fragmentShader={fragmentShader}
        uniforms={uniforms}
        transparent={true}
        depthWrite={false}
      />
    </mesh>
  );
}
