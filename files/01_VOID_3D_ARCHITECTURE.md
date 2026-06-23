# 01 · VOID TAB — 3 Arquitecturas 3D con R3F
> **Contexto:** Three.js r184 + R3F 9.6 + Drei 10.7 ya instalados. Sin instalar nada adicional.  
> **Decisión de diseño base:** El fondo global (ThermalVisualizer, ConstellationVisualizer) se mantiene en Canvas 2D en AppShell. R3F opera DENTRO del card VOID o en Zen Mode.

---

## Comparativa de Alternativas

| Criterio | Alt A: Nebula Core | Alt B: Plasma Shader | Alt C: Quantum Portal |
|---|---|---|---|
| Impacto Visual | ★★★★★ | ★★★★☆ | ★★★★★ |
| Complejidad Impl. | Alta | Media | Muy Alta |
| Rendimiento | ★★★★☆ | ★★★★★ | ★★★☆☆ |
| Audio-Reactivo | ★★★★★ | ★★★★★ | ★★★★☆ |
| Zen Mode | Épico | Bueno | Épico |
| GLSL requerido | No | Sí (medium) | Sí (advanced) |
| Compatibilidad Canvas2D | Perfecta | Perfecta | Perfecta |

---

## ALTERNATIVA A: "NEBULA CORE"
### R3F Particle System + Morphing Geometry

**Concepto visual:** Una nebulosa estelar viva centrada en el card VOID. Una esfera de geometría oscila y pulsa con el bass. Miles de partículas GPU en órbita responden a frecuencias específicas. En Zen Mode, la cámara vuela hacia el núcleo.

### Arquitectura de Archivos

```
src/features/void/
├── VoidTab.jsx                      # (modificar) renderiza VoidScene en lugar de placeholder
└── scene/
    ├── VoidScene.jsx                # <Canvas> R3F root + camera + postprocessing
    ├── NebulaCore.jsx               # Geometría central morphing (icosahedron)
    ├── ParticleField.jsx            # GPU Points: 3000+ partículas audio-reactivas
    ├── OrbitalRings.jsx             # 3 anillos de torus a distintos ángulos
    ├── useAudioUniforms.js          # Hook: getAnalyserData → Float32Array → uniforms
    └── ZenCamera.jsx                # CameraControls con animación de vuelo a núcleo
```

### Código Base — `VoidScene.jsx`

```jsx
import { Canvas } from '@react-three/fiber';
import { Bloom, EffectComposer } from '@react-three/postprocessing';
import { Environment, CameraControls } from '@react-three/drei';
import { useAudioStore } from '../../../store/useAudioStore';
import NebulaCore from './NebulaCore';
import ParticleField from './ParticleField';
import OrbitalRings from './OrbitalRings';
import ZenCamera from './ZenCamera';

/**
 * Root de la escena R3F del tab VOID.
 * El Canvas está contenido DENTRO del card glass-l2 de VoidTab.
 * @param {boolean} isZenMode - Activa modo fullscreen + animación de cámara
 */
export default function VoidScene({ isZenMode }) {
  return (
    <Canvas
      camera={{ position: [0, 0, 5], fov: 75 }}
      gl={{ antialias: true, alpha: true }}   // alpha:true para ver el fondo thermal debajo
      dpr={[1, 1.5]}                           // Cap DPR en 1.5x por rendimiento
      style={{ background: 'transparent' }}
    >
      <ambientLight intensity={0.1} />
      
      <NebulaCore />
      <ParticleField count={3000} />
      <OrbitalRings />
      <ZenCamera isZenMode={isZenMode} />

      <EffectComposer>
        <Bloom
          intensity={1.5}
          luminanceThreshold={0.3}
          luminanceSmoothing={0.9}
          radius={0.8}
        />
      </EffectComposer>
    </Canvas>
  );
}
```

### Código Base — `NebulaCore.jsx`

```jsx
import { useRef, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { IcosahedronGeometry, MeshStandardMaterial } from 'three';
import { getAudioEngineInstance } from '../../../../audio/AudioEngine';

/**
 * Esfera icosaédrica central que:
 * 1. Morphea sus vértices con el bass (freq bins 0-3)
 * 2. Pulsa en escala con el energy general
 * 3. Rota lentamente sobre Y
 */
export default function NebulaCore() {
  const meshRef = useRef();
  const engine = getAudioEngineInstance();
  
  // Crear geometría con posicionBuffer clonado para morphing
  const { geometry, originalPositions } = useMemo(() => {
    const geo = new IcosahedronGeometry(1.2, 4); // subdivisions: 4
    const orig = geo.attributes.position.array.slice(); // copia inmutable
    return { geometry: geo, originalPositions: orig };
  }, []);

  useFrame((state, delta) => {
    const { freq } = engine.getAnalyserData();
    if (!freq?.length || !meshRef.current) return;

    const bassEnergy = (freq[0] + freq[1] + freq[2] + freq[3]) / (4 * 255);
    const midEnergy  = freq[20] / 255;
    const time = state.clock.elapsedTime;
    
    // Morphing de vértices
    const pos = meshRef.current.geometry.attributes.position;
    const N = pos.count;
    for (let i = 0; i < N; i++) {
      const i3 = i * 3;
      const ox = originalPositions[i3];
      const oy = originalPositions[i3 + 1];
      const oz = originalPositions[i3 + 2];
      // Noise-like displacement en dirección normal
      const noise = Math.sin(time * 1.5 + ox * 2) * Math.cos(time + oy) * 0.15;
      const bassPush = bassEnergy * 0.35;
      const scale = 1.0 + noise + bassPush;
      pos.setXYZ(i, ox * scale, oy * scale, oz * scale);
    }
    pos.needsUpdate = true;
    meshRef.current.geometry.computeVertexNormals();

    // Escala global pulsa con mid-energy
    const s = 1.0 + midEnergy * 0.12;
    meshRef.current.scale.setScalar(s);
    
    // Rotación lenta
    meshRef.current.rotation.y += delta * 0.08;
    meshRef.current.rotation.x += delta * 0.03;
  });

  return (
    <mesh ref={meshRef} geometry={geometry}>
      <meshStandardMaterial
        color="#7bd1fa"
        emissive="#3a6fa8"
        emissiveIntensity={1.2}
        wireframe={false}
        metalness={0.3}
        roughness={0.4}
        transparent
        opacity={0.85}
      />
    </mesh>
  );
}
```

### Código Base — `ParticleField.jsx`

```jsx
import { useRef, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { BufferGeometry, BufferAttribute, PointsMaterial, AdditiveBlending } from 'three';
import { getAudioEngineInstance } from '../../../../audio/AudioEngine';

/**
 * Sistema de partículas GPU-acelerado.
 * @param {number} count - Número de partículas (recomendado: 2000-4000)
 */
export default function ParticleField({ count = 3000 }) {
  const pointsRef = useRef();
  const engine = getAudioEngineInstance();
  
  // Posiciones iniciales en esfera (generadas una sola vez)
  const { positions, velocities } = useMemo(() => {
    const pos = new Float32Array(count * 3);
    const vel = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const r = 2.5 + Math.random() * 3.5; // radio 2.5 a 6 units
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      pos[i*3]     = r * Math.sin(phi) * Math.cos(theta);
      pos[i*3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      pos[i*3 + 2] = r * Math.cos(phi);
      // Velocidad orbital inicial
      vel[i*3]     = (Math.random() - 0.5) * 0.02;
      vel[i*3 + 1] = (Math.random() - 0.5) * 0.02;
      vel[i*3 + 2] = (Math.random() - 0.5) * 0.02;
    }
    return { positions: pos, velocities: vel };
  }, [count]);

  useFrame((state, delta) => {
    const { freq } = engine.getAnalyserData();
    if (!freq?.length || !pointsRef.current) return;

    const pos = pointsRef.current.geometry.attributes.position.array;
    const time = state.clock.elapsedTime;
    const bassEnergy = (freq[0] + freq[1]) / (2 * 255);

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      // Bin de frecuencia asignado a esta partícula
      const binIdx = Math.floor((i / count) * (freq.length - 1));
      const energy = freq[binIdx] / 255;

      // Orbitar el centro con velocidad modulada por audio
      const x = pos[i3], y = pos[i3+1], z = pos[i3+2];
      const r = Math.sqrt(x*x + y*y + z*z);
      
      // Fuerza centrífuga suave + rotación orbital
      const orbitSpeed = 0.003 + energy * 0.015 + bassEnergy * 0.02;
      const angle = orbitSpeed;
      // Rotación en XZ plane
      pos[i3]   = x * Math.cos(angle) - z * Math.sin(angle);
      pos[i3+2] = x * Math.sin(angle) + z * Math.cos(angle);
      // Oscilación Y con audio
      pos[i3+1] += Math.sin(time * 0.5 + i * 0.1) * energy * 0.008;
    }

    pointsRef.current.geometry.attributes.position.needsUpdate = true;
    // Color shift dinámico con bass
    if (pointsRef.current.material) {
      pointsRef.current.material.size = 0.015 + bassEnergy * 0.04;
    }
  });

  const geometry = useMemo(() => {
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(positions.slice(), 3));
    return geo;
  }, [positions]);

  return (
    <points ref={pointsRef} geometry={geometry}>
      <pointsMaterial
        size={0.02}
        color="#c081ff"
        transparent
        opacity={0.7}
        blending={AdditiveBlending}
        depthWrite={false}
        sizeAttenuation
      />
    </points>
  );
}
```

### `useAudioUniforms.js` — Hook de Datos de Audio para Three.js

```javascript
import { useRef, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import { getAudioEngineInstance } from '../../../../audio/AudioEngine';

/**
 * Hook que expone datos del AnalyserNode como uniforms para shaders.
 * Actualiza cada frame sin re-renders de React.
 * @returns {{ uniforms: { uFreq, uBass, uMid, uHigh, uTime } }}
 */
export function useAudioUniforms() {
  const engine = getAudioEngineInstance();
  
  const uniforms = useRef({
    uFreq:  { value: new Float32Array(128) },
    uBass:  { value: 0 },
    uMid:   { value: 0 },
    uHigh:  { value: 0 },
    uTime:  { value: 0 },
  });

  useFrame((state) => {
    const { freq } = engine.getAnalyserData();
    if (!freq?.length) return;
    
    let bass = 0, mid = 0, high = 0;
    for (let i = 0;  i < 4;   i++) bass += freq[i];
    for (let i = 4;  i < 32;  i++) mid  += freq[i];
    for (let i = 32; i < 128; i++) high += freq[i];

    uniforms.current.uBass.value  = bass  / (4   * 255);
    uniforms.current.uMid.value   = mid   / (28  * 255);
    uniforms.current.uHigh.value  = high  / (96  * 255);
    uniforms.current.uTime.value  = state.clock.elapsedTime;
    
    // Normalizar freq array a 0.0–1.0 para uso en shader
    for (let i = 0; i < Math.min(128, freq.length); i++) {
      uniforms.current.uFreq.value[i] = freq[i] / 255;
    }
  });

  return uniforms.current;
}
```

---

## ALTERNATIVA B: "PLASMA SHADER"
### GLSL Fullscreen Shader — Máximo Rendimiento

**Concepto visual:** Un plano fullscreen con un fragment shader que genera plasma fluido. Los uniformes de audio modulan la velocidad, densidad y paleta de color. Es el approach de mayor rendimiento: UN draw call, cero geometría, todo en GPU.

**Cuándo elegir esta:** Si el rendimiento es crítico, si el usuario usa hardware integrado, o si quieres el efecto más "nativo" y cinematográfico.

### Arquitectura de Archivos

```
src/features/void/
└── scene/
    ├── VoidScene.jsx           # Canvas R3F con ShaderMesh plano
    ├── PlasmaShader.jsx        # Mesh con ShaderMaterial custom
    └── shaders/
        ├── plasma.vert.glsl    # Vertex passthrough estándar
        └── plasma.frag.glsl    # Fragment shader: plasma audio-reactivo
```

### `PlasmaShader.jsx`

```jsx
import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { getAudioEngineInstance } from '../../../../audio/AudioEngine';

// GLSL inline (o importar desde .glsl con plugin Vite)
const vertexShader = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position, 1.0);
  }
`;

const fragmentShader = `
  precision highp float;
  varying vec2 vUv;
  
  uniform float uTime;
  uniform float uBass;    // 0.0 – 1.0
  uniform float uMid;     // 0.0 – 1.0
  uniform float uHigh;    // 0.0 – 1.0
  uniform vec3  uColorA;  // Accent color: 7bd1fa
  uniform vec3  uColorB;  // Tertiary:     c081ff
  uniform vec3  uColorC;  // Error/heat:   ff716c
  
  // Función de ruido simplex 2D (sin dependencias externas)
  vec2 hash(vec2 p) {
    p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
    return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);
  }
  
  float noise(vec2 p) {
    const float K1 = 0.366025404;
    const float K2 = 0.211324865;
    vec2 i = floor(p + (p.x + p.y) * K1);
    vec2 a = p - i + (i.x + i.y) * K2;
    vec2 o = step(a.yx, a.xy);
    vec2 b = a - o + K2;
    vec2 c = a - 1.0 + 2.0 * K2;
    vec3 h = max(0.5 - vec3(dot(a,a), dot(b,b), dot(c,c)), 0.0);
    vec3 n = h * h * h * h * vec3(dot(a, hash(i)), dot(b, hash(i+o)), dot(c, hash(i+1.0)));
    return dot(n, vec3(70.0));
  }
  
  float fbm(vec2 p, int octaves) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 6; i++) {
      if (i >= octaves) break;
      v += a * noise(p);
      p  = p * 2.1 + vec2(3.7, 1.4);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 uv = vUv * 2.0 - 1.0;
    
    // Distorsión modulada por audio
    float speed = 0.25 + uBass * 0.6 + uMid * 0.2;
    float t = uTime * speed;
    
    // Plasma base con fBm
    float n1 = fbm(uv * (1.5 + uMid * 0.8) + vec2(t * 0.3, t * 0.2), 4);
    float n2 = fbm(uv * (2.0 + uHigh) + vec2(-t * 0.2, t * 0.35) + n1 * 0.6, 4);
    float plasma = fbm(uv + n2, 4);
    
    // Normalizar a 0–1
    float v = plasma * 0.5 + 0.5;
    
    // Pulso radial con bass
    float radial = 1.0 - length(uv) * 0.8;
    v = mix(v, v * radial, 0.4 + uBass * 0.4);
    
    // Mezcla de colores: fría→accent, media→tertiary, caliente→error
    vec3 color = mix(uColorA, uColorB, smoothstep(0.3, 0.6, v));
    color = mix(color, uColorC, smoothstep(0.6, 1.0, v) * (0.2 + uBass * 0.6));
    
    // Intensidad final
    float alpha = 0.5 + uBass * 0.3 + v * 0.2;
    
    gl_FragColor = vec4(color * alpha, alpha * 0.85);
  }
`;

export default function PlasmaShader() {
  const matRef = useRef();
  const engine = getAudioEngineInstance();
  
  const uniforms = useRef({
    uTime:   { value: 0 },
    uBass:   { value: 0 },
    uMid:    { value: 0 },
    uHigh:   { value: 0 },
    uColorA: { value: [0.482, 0.820, 0.980] }, // #7bd1fa
    uColorB: { value: [0.753, 0.506, 1.000] }, // #c081ff
    uColorC: { value: [1.000, 0.443, 0.424] }, // #ff716c
  });

  useFrame((state) => {
    const { freq } = engine.getAnalyserData();
    const u = matRef.current?.uniforms;
    if (!u) return;
    
    u.uTime.value = state.clock.elapsedTime;
    if (freq?.length) {
      let bass = 0, mid = 0, high = 0;
      for (let i = 0;  i < 4;   i++) bass += freq[i];
      for (let i = 4;  i < 32;  i++) mid  += freq[i];
      for (let i = 32; i < 128; i++) high += freq[i];
      u.uBass.value  = bass  / (4   * 255);
      u.uMid.value   = mid   / (28  * 255);
      u.uHigh.value  = high  / (96  * 255);
    }
  });

  return (
    // Plano 2x2 que cubre exactamente el frustum con cámara ortográfica
    <mesh>
      <planeGeometry args={[2, 2]} />
      <shaderMaterial
        ref={matRef}
        vertexShader={vertexShader}
        fragmentShader={fragmentShader}
        uniforms={uniforms.current}
        transparent
        depthWrite={false}
      />
    </mesh>
  );
}
```

---

## ALTERNATIVA C: "QUANTUM PORTAL" ⭐ RECOMENDADA
### Híbrido R3F Card + 3D Geometry + Zen Mode Flythrough

**Concepto visual:** El card VOID actúa como una "ventana dimensional". Dentro de la card hay una escena 3D con un vórtice/portal cuántico. Al entrar en Zen Mode, la cámara hace un flythrough hacia el portal y la escena ocupa toda la pantalla con bloom máximo. Es la experiencia más memorable y alineada con la identidad "Neural_Audio_OS".

**Por qué esta es la mejor:** Mantiene compatibilidad con el background thermal, aprovecha el `layoutId` de Framer Motion existente para transiciones, y diferencia el VOID tab de manera clara.

### Arquitectura Completa

```
src/features/void/
├── VoidTab.jsx                      # Actualizado: monta VoidScene + controles
└── scene/
    ├── VoidScene.jsx                # <Canvas> con configuración y refs
    ├── QuantumPortal.jsx            # El vórtice: geometría toroidal + partículas internas
    ├── ParticleCloud.jsx            # Nube de partículas orbitales (2000 pts)
    ├── FrequencyRings.jsx           # 10 anillos concéntricos = 10 bandas EQ
    ├── ZenCameraRig.jsx             # Control de cámara: idle orbit → zen flythrough
    ├── PostFX.jsx                   # EffectComposer: Bloom + ChromaticAberration
    └── useAudioUniforms.js          # Hook reutilizable (definido en Alt A)
```

### `VoidScene.jsx` — Entrada de la escena

```jsx
import { Canvas } from '@react-three/fiber';
import { EffectComposer, Bloom, ChromaticAberration } from '@react-three/postprocessing';
import { Vector2 } from 'three';
import { useAudioStore } from '../../../store/useAudioStore';
import QuantumPortal from './QuantumPortal';
import FrequencyRings from './FrequencyRings';
import ZenCameraRig from './ZenCameraRig';

export default function VoidScene() {
  const isZenMode = useAudioStore(s => s.isZenMode);

  return (
    <Canvas
      camera={{ position: [0, 0, 8], fov: 60 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      dpr={window.devicePixelRatio > 2 ? 2 : window.devicePixelRatio}
      style={{ position: 'absolute', inset: 0, background: 'transparent' }}
    >
      <ambientLight intensity={0.05} />
      <pointLight position={[0, 0, 0]} intensity={2} color="#7bd1fa" />

      <QuantumPortal />
      <FrequencyRings />
      <ZenCameraRig isZenMode={isZenMode} />

      <EffectComposer>
        <Bloom
          intensity={isZenMode ? 2.5 : 1.2}
          luminanceThreshold={0.2}
          luminanceSmoothing={0.8}
          radius={0.9}
        />
        <ChromaticAberration
          offset={new Vector2(0.0008, 0.0008)}
        />
      </EffectComposer>
    </Canvas>
  );
}
```

### `FrequencyRings.jsx` — Las 10 Bandas EQ en 3D

```jsx
import { useRef, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { TorusGeometry, MeshBasicMaterial, AdditiveBlending } from 'three';
import { getAudioEngineInstance } from '../../../../audio/AudioEngine';
import { useAudioStore } from '../../../../store/useAudioStore';

const EQ_COLORS = [
  '#c081ff', '#a06cf0', '#8057e0', // Sub / Low
  '#7bd1fa', '#5bbcec', '#3ba7de', // Mid
  '#b1ddf7', '#d4eeff', '#ffffff', // High
  '#ff716c',                        // Air / Presence (red hot)
];

/**
 * 10 anillos toroidales concéntricos, uno por banda EQ.
 * Escalan en Y con la energía de su banda.
 * Color = paleta de diseño del sistema.
 */
export default function FrequencyRings() {
  const refs = useRef([]);
  const engine = getAudioEngineInstance();
  const eqGains = useAudioStore(s => s.eqGains);

  // Geometrías estáticas (instanciadas una vez)
  const geometries = useMemo(() =>
    Array.from({ length: 10 }, (_, i) => new TorusGeometry(1.5 + i * 0.35, 0.015, 8, 64))
  , []);

  useFrame(() => {
    const { freq } = engine.getAnalyserData();
    if (!freq?.length) return;

    refs.current.forEach((mesh, i) => {
      if (!mesh) return;
      // Mapa de bins por banda (aproximado al layout 10-band)
      const binStart = Math.floor((i / 10) * freq.length);
      const binEnd   = Math.floor(((i + 1) / 10) * freq.length);
      let energy = 0;
      for (let b = binStart; b < binEnd; b++) energy += freq[b];
      energy /= ((binEnd - binStart) * 255);

      // EQ gain como offset visual (gain en dB → escala suave)
      const gainOffset = eqGains[i] / 12; // -12/+12 dB → -1/+1
      const scaleY = 1 + energy * 1.5 + gainOffset * 0.3;
      
      mesh.scale.setScalar(1 + energy * 0.15);
      mesh.rotation.z += 0.002 + energy * 0.015;
      mesh.rotation.x += 0.001 * (i % 2 === 0 ? 1 : -1);
      
      // Opacity reactiva
      if (mesh.material) {
        mesh.material.opacity = 0.15 + energy * 0.7;
      }
    });
  });

  return (
    <group>
      {geometries.map((geo, i) => (
        <mesh
          key={i}
          ref={el => refs.current[i] = el}
          geometry={geo}
          rotation={[Math.PI / 2, 0, (i * Math.PI) / 10]}
        >
          <meshBasicMaterial
            color={EQ_COLORS[i]}
            transparent
            opacity={0.3}
            blending={AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      ))}
    </group>
  );
}
```

### `ZenCameraRig.jsx` — Transición de Cámara

```jsx
import { useRef, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Vector3, MathUtils } from 'three';

const IDLE_POS    = new Vector3(0, 0, 8);
const ZEN_POS     = new Vector3(0, 0, 0.5); // Dentro del portal
const IDLE_TARGET = new Vector3(0, 0, 0);

/**
 * Anima suavemente la cámara entre idle orbit y zen flythrough.
 * Sin dependencias externas — usa useThree().camera directamente.
 */
export default function ZenCameraRig({ isZenMode }) {
  const { camera } = useThree();
  const targetPos = useRef(IDLE_POS.clone());
  const orbitAngle = useRef(0);

  useEffect(() => {
    targetPos.current.copy(isZenMode ? ZEN_POS : IDLE_POS);
  }, [isZenMode]);

  useFrame((state, delta) => {
    // Órbita suave en idle
    if (!isZenMode) {
      orbitAngle.current += delta * 0.08;
      const idleX = Math.sin(orbitAngle.current) * 1.5;
      const idleY = Math.cos(orbitAngle.current * 0.7) * 0.8;
      targetPos.current.set(idleX, idleY, 8);
    }
    
    // Lerp suave hacia target
    camera.position.lerp(targetPos.current, isZenMode ? 0.015 : 0.04);
    camera.lookAt(IDLE_TARGET);
    camera.updateProjectionMatrix();
  });

  return null;
}
```

### `VoidTab.jsx` — Integración Final (diff minimal)

```jsx
// AGREGAR import al inicio
import VoidScene from './scene/VoidScene';

// DENTRO del return, reemplazar el comentario de visualizador transparente:
// ANTES: {/* VoidTab ahora es completamente transparente... */}
// DESPUÉS:
<div className="absolute inset-0 z-0">
  <VoidScene />
</div>
```

---

## Notas de Implementación Comunes

### Instalación de Postprocessing (requerido para Alt A y C)
```bash
# Verificar primero si ya está instalado:
npm list @react-three/postprocessing
# Si no está:
npm install @react-three/postprocessing
```

### Performance Checklist para VOID 3D
- [ ] `dpr` capeado en 2 máximo
- [ ] `alpha: true` en `gl` para transparencia con fondo Canvas 2D
- [ ] `depthWrite: false` en materiales con `blending: AdditiveBlending`
- [ ] Loop `requestAnimationFrame` de Canvas 2D en `AppShell` no interfiere (son contextos separados)
- [ ] Usar `useRef` para datos de audio en `useFrame` — NUNCA `useState`
- [ ] Geometry instanciada con `useMemo`, no recreada por frame

### Reducción de Motion (Accesibilidad)
```jsx
// En VoidScene.jsx, detectar prefers-reduced-motion
const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
// Si true: deshabilitar postprocessing + reducir velocidades de animación a 0.2x
```
