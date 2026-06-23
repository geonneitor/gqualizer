# SONIC SYNC · Implementation Spec v2
**Target agent:** Gemma 4 27B (o equivalente)
**Regla absoluta:** Lee cada archivo antes de tocarlo. Diffs únicamente, no rewrites. Si algo no está verificado en `package.json`, decláralo antes de usarlo.

---

## 0. Stack Lock (fuente: `package.json` real)

```
react 19.2 · react-dom 19.2 · vite 8.0
@react-three/fiber 9.6 · @react-three/drei 10.7 · three 0.184
framer-motion 12.40 · tailwindcss 4.3 · zustand 5.0 · lucide-react 1.17
```

**NO instalado — no importar sin instalar primero:**
- `@react-three/postprocessing` → ver Sección 7
- `vite-plugin-glsl` → shaders van como template literals en JS

---

## 1. Decisiones de Arquitectura — Cerradas, No Debatir

| ID | Decisión | Valor |
|----|----------|-------|
| D1 | Navegación Void | OrbitControls (drei) — subtle, contemplative, sin pointer lock |
| D2 | Background global | Cambia con `activeVisualizer`. Thermal=ThermalVisualizer, Space=ConstellationVisualizer, Quantum=QuantumVisualizer |
| D3 | Postprocessing | Diferido — ver Sección 7 |
| D4 | UI shake (scale rAF) | **Eliminar.** Reemplazar con sistema de identidad por modo (Sección 3) |
| D5 | Switcher VoidTab | Controla `activeVisualizer` global. VoidScene R3F tiene modos propios independientes via `voidSceneMode` (nuevo key en store) |

---

## 2. Cambios al Store — `src/store/useAudioStore.js`

Agregar dos keys nuevos al store existente. No reescribir el store, solo añadir.

```js
// AGREGAR junto a activeVisualizer:
voidSceneMode: 'nebula',       // 'nebula' | 'rings'
setVoidSceneMode: (m) => set({ voidSceneMode: m }),
```

`activeVisualizer` controla el background global.
`voidSceneMode` controla qué geometría R3F se muestra dentro del Void.

---

## 3. Sistema de Identidad por Modo — Mode Identity System

### 3.1 Tokens CSS nuevos — `src/styles/tokens.css`

Agregar al final del archivo existente:

```css
/* ── Mode Identity Tokens ─────────────────────────────────────────── */
/* Default (sin modo activo) */
:root {
  --mode-energy-color:  var(--color-accent);
  --mode-border-glow:   0 0 0px transparent;
  --mode-bg-tint:       transparent;
  --mode-particle-hue:  200;
}

[data-mode="thermal"] {
  --mode-energy-color:  #ff8c5a;
  --mode-border-glow:   0 0 14px rgba(255, 113, 108, calc(var(--bass-energy, 0) * 0.7));
  --mode-bg-tint:       rgba(255, 80, 40, 0.035);
  --mode-particle-hue:  15;
}

[data-mode="constellation"] {
  --mode-energy-color:  #7bd1fa;
  --mode-border-glow:   0 0 14px rgba(123, 209, 250, calc(var(--bass-energy, 0) * 0.6));
  --mode-bg-tint:       rgba(40, 80, 200, 0.03);
  --mode-particle-hue:  200;
}

[data-mode="quantum"] {
  --mode-energy-color:  #c081ff;
  --mode-border-glow:   0 0 14px rgba(192, 129, 255, calc(var(--bass-energy, 0) * 0.65));
  --mode-bg-tint:       rgba(100, 40, 200, 0.03);
  --mode-particle-hue:  270;
}
```

### 3.2 Aplicar tokens a elementos UI — `src/styles/global.css`

Agregar al final:

```css
/* Elementos que reaccionan al modo activo */
.glass-l2 {
  box-shadow: var(--mode-border-glow);
  background-color: var(--mode-bg-tint);
  transition: box-shadow 0.8s ease, background-color 1.2s ease;
}

.mode-energy-text {
  color: var(--mode-energy-color);
  transition: color 0.8s ease;
}

.mode-energy-dot {
  background-color: var(--mode-energy-color);
  box-shadow: 0 0 6px var(--mode-energy-color);
  transition: background-color 0.8s ease, box-shadow 0.8s ease;
}
```

### 3.3 Reemplazar el rAF de scale en AppShell — `src/components/layout/AppShell.jsx`

**ELIMINAR** el `useEffect` completo que contiene:
```js
// Identificador: buscar "const tick = () => {" dentro de useEffect([isPlaying, isZenMode])
// que termina con: topBarRef.current.style.transform = scaleStr;
```

**REEMPLAZAR** por este único useEffect:

```js
// Audio reactivity → CSS custom properties (sin re-renders, sin layout thrash)
useEffect(() => {
  if (!isPlaying || isZenMode) return;
  let rafId;
  const engine = getAudioEngineInstance();

  const tick = () => {
    const { freq } = engine.getAnalyserData();
    if (freq?.length) {
      const bass = (freq[0] + freq[1] + freq[2] + freq[3]) / (4 * 255);
      document.documentElement.style.setProperty('--bass-energy', bass.toFixed(3));
    }
    rafId = requestAnimationFrame(tick);
  };

  rafId = requestAnimationFrame(tick);
  return () => {
    cancelAnimationFrame(rafId);
    document.documentElement.style.setProperty('--bass-energy', '0');
  };
}, [isPlaying, isZenMode]);
```

**TAMBIÉN** en AppShell, cuando `activeVisualizer` cambia, escribir `data-mode`:

```js
// Agregar este useEffect:
useEffect(() => {
  document.body.dataset.mode = activeVisualizer;
}, [activeVisualizer]);
```

**ELIMINAR** las referencias a `uiGlowShadow` y `uiBorderColor` en el JSX — ahora lo maneja CSS vía `glass-l2`.

**MANTENER** la lógica de color del `globalTemperature` en los textos — esa es independiente y está bien.

**Agregar `will-change: transform`** a los cuatro elementos que Framer Motion anima (topBar, leftSidebar, rightSidebar, main). Solo añadir al `style` existente:
```jsx
// En cada motion.nav / motion.aside / motion.section que ya tiene style={{...}}:
style={{ ..., willChange: 'transform' }}
```

**ELIMINAR** las cuatro referencias a `topBarRef`, `leftSidebarRef`, `rightSidebarRef`, `mainContentRef` del código de scale ya eliminado. Verificar que los refs quedan o también se eliminan si ya no tienen otro uso.

---

## 4. Bug Fixes — En Este Orden Exacto

### BUG-01 · `src/features/void/visualizers/ThermalVisualizer.jsx`
**Problema:** `useState` + `setTilt()` dentro del rAF → re-render React a 60fps.

```js
// ELIMINAR:
const [tilt, setTilt] = useState({ rx: 0, ry: 0 });

// DENTRO del rAF, REEMPLAZAR setTilt({...}) por:
if (wrapRef.current) {
  wrapRef.current.style.transform =
    `perspective(1100px) rotateX(${(smoothM.current.y * -7).toFixed(2)}deg) ` +
    `rotateY(${(smoothM.current.x * 7).toFixed(2)}deg) scale(1.09)`;
}
```

```jsx
// EN JSX, el div wrapper que tiene style con tilt — REEMPLAZAR style por:
style={{ willChange: 'transform' }}
// El transform lo escribe el rAF directo al DOM.
```

### BUG-02 · `src/features/void/visualizers/QuantumVisualizer.jsx`
**Problema A:** Partículas inicializadas con `width = height = 0`.
**Problema B:** Double resize handler (`ResizeObserver` + `window.addEventListener`).
**Problema C:** `isPlaying` del hook es dead code (stale closure evitada con `getState()` interno).

Diff:

```js
// 1. ELIMINAR la inicialización del Float32Array de partículas del body del useEffect.
//    Mover a función separada llamada DENTRO de resize(), solo la primera vez:

let initialized = false;

const initParticles = () => {
  for (let i = 0; i < N; i++) {
    const i4 = i * 4;
    const angle  = Math.random() * Math.PI * 2;
    const radius = Math.random() * Math.min(width, height) * 0.4; // width/height reales aquí
    particles[i4]     = centerX + Math.cos(angle) * radius;
    particles[i4 + 1] = centerY + Math.sin(angle) * radius;
    particles[i4 + 2] = angle;
    particles[i4 + 3] = Math.random();
  }
};

const resize = () => {
  // ... código existente de resize ...
  if (!initialized) { initParticles(); initialized = true; }
};

// 2. ELIMINAR:
window.addEventListener('resize', resize);
// Y en el cleanup ELIMINAR:
window.removeEventListener('resize', resize);
// El ResizeObserver es suficiente.

// 3. ELIMINAR la línea del componente:
const isPlaying = useAudioStore(s => s.isPlaying); // nunca usada en el effect
```

### BUG-03 · `src/features/void/scene/ParticleField.jsx`
**Problema:** `CanvasTexture` creada en `useMemo` nunca se dispone → GPU leak.

```js
// REEMPLAZAR el bloque useMemo de orbTexture por:
const orbTextureRef = useRef(null);

useEffect(() => {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0,   'rgba(255,255,255,1)');
  g.addColorStop(0.2, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.2)');
  g.addColorStop(1,   'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  orbTextureRef.current = new CanvasTexture(c);
  return () => { orbTextureRef.current?.dispose(); orbTextureRef.current = null; };
}, []);

// EN JSX <pointsMaterial>:
// CAMBIAR: map={orbTexture}
// POR:     map={orbTextureRef.current ?? undefined}
```

### BUG-04 · `src/features/void/scene/QuantumField.jsx`
**Mismo fix que BUG-03.** `particleTexture` → `particleTextureRef` con `useEffect` + `.dispose()`.
Aplicar patrón idéntico al BUG-03.

---

## 5. Performance Fixes

### PERF-01 · `src/features/void/scene/QuantumField.jsx`
**Problema:** `Math.random()` × 3000 en `useFrame` + quantum leap no persiste.

```js
// AGREGAR fuera del useFrame (en useMemo):
const randomTable = useMemo(() => {
  const t = new Float32Array(count);
  for (let i = 0; i < count; i++) t[i] = Math.random();
  return t;
}, [count]);

const frameCount = useRef(0);

// DENTRO de useFrame, al inicio:
frameCount.current++;
if (frameCount.current % 30 === 0) {
  const chunk = Math.floor(count / 10);
  const offset = ((frameCount.current / 30) % 10) * chunk;
  for (let i = offset; i < Math.min(offset + chunk, count); i++) {
    randomTable[i] = Math.random();
  }
}

// REEMPLAZAR Math.random() < 0.05 * bassEnergy  por  randomTable[i] < 0.05 * bassEnergy

// FIX del quantum leap que no persiste — actualizar originalPositions:
if (bassEnergy > 0.6 && randomTable[i] < 0.05 * bassEnergy) {
  const r = 2.0 + randomTable[i] * 6.0;
  // Tres Math.random() aquí son aceptables (bajo volumen, condicional raro)
  originalPositions[i3]     += (Math.random() - 0.5) * r;
  originalPositions[i3 + 1] += (Math.random() - 0.5) * r;
  originalPositions[i3 + 2] += (Math.random() - 0.5) * r;
}
```

### PERF-02 · `src/features/void/scene/NebulaCore.jsx`
**Problema A:** `IcosahedronGeometry(1.2, 4)` = 1082 vértices modificados en CPU a 60fps.
**Problema B:** `computeVertexNormals()` en cada frame — costoso y innecesario.

```js
// FIX A — reducir subdivisión:
// CAMBIAR: new IcosahedronGeometry(1.2, 4)
// POR:     new IcosahedronGeometry(1.2, 2)   // 162 vértices, -85% costo

// FIX B — ELIMINAR esta línea del useFrame:
meshRef.current.geometry.computeVertexNormals();
// Las normales del estado base son suficientes para morphing suave.
// Si el shading se ve incorrecto, cambiar meshStandardMaterial → meshBasicMaterial.
```

### PERF-03 · `src/features/void/visualizers/ThermalVisualizer.jsx`
**Problema:** `String.replace(regex)` × 220 calls/frame.

```js
// REEMPLAZAR la función starColor existente por:
/**
 * Returns a pre-concatenated HSLA color string for a given energy level.
 * Avoids regex replacement in the hot render path.
 * @param {number} energy - Normalized 0.0–1.0
 * @param {number} alpha  - Alpha value 0.0–1.0
 * @returns {string} CSS color string
 */
function starColorAlpha(energy, alpha) {
  const HUES = [8, 22, 42, 55, 50, 185];
  const LIGHT = ['55%', '60%', '68%', '80%', '95%', '92%'];
  const idx = Math.min(5, Math.floor(energy * 6));
  return `hsla(${HUES[idx]}, 100%, ${LIGHT[idx]}, ${alpha})`;
}

// REEMPLAZAR todos los usos de:
//   col.replace(/[\d.]+\)$/, '0.006)')
// POR:
//   starColorAlpha(e, 0.006)
// (y así para cada alpha: 0.006, 0.035, 0.11, 0.54, etc.)
```

---

## 6. Void Inmersivo — OrbitControls + VoidScene

### 6.1 Montar VoidScene en `src/features/void/VoidTab.jsx`

```jsx
// AGREGAR imports:
import { Suspense } from 'react';
import VoidScene from './scene/VoidScene';

// REEMPLAZAR:
// {/* Visualizer Removed Temporarily per user request */}
// <div className="absolute inset-0 z-0 bg-black/30"></div>
// POR:
<div className="absolute inset-0 z-0">
  <Suspense fallback={<div className="absolute inset-0 bg-black/20" />}>
    <VoidScene />
  </Suspense>
</div>
```

### 6.2 Actualizar `src/features/void/scene/VoidScene.jsx`

**Cambios:**
1. Agregar `OrbitControls` de `@react-three/drei` (ya instalado).
2. Fix del `dpr` con array.
3. Conectar `voidSceneMode` del store para seleccionar geometría.
4. Suspender frameloop cuando el tab no es void.

```jsx
// AGREGAR import:
import { OrbitControls } from '@react-three/drei';
import { useAudioStore } from '../../../store/useAudioStore';

// En el componente, AGREGAR:
const voidSceneMode = useAudioStore(s => s.voidSceneMode);
const isZenMode     = useAudioStore(s => s.isZenMode);
// activeTab ya llega como prop desde VoidTab

// CAMBIAR dpr:
// dpr={window.devicePixelRatio > 1.5 ? 1.5 : window.devicePixelRatio}
// POR:
dpr={[1, 1.5]}

// AGREGAR dentro del Canvas, después de las luces:
<OrbitControls
  enableZoom={false}        // sin zoom — solo observar alrededor
  enablePan={false}         // sin pan — mantener centro fijo
  autoRotate={!isZenMode}   // rotación automática sutil en modo card
  autoRotateSpeed={0.4}     // muy lento — contemplativo
  rotateSpeed={0.3}         // arrastrar lento y suave
  maxPolarAngle={Math.PI * 0.75}   // no girar completamente hacia abajo
  minPolarAngle={Math.PI * 0.25}   // ni completamente hacia arriba
  makeDefault               // permite que ZenCameraRig conviva sin conflicto
/>
```

### 6.3 Actualizar el switcher en `VoidTab.jsx`

El switcher actual controla `activeVisualizer` (background global). Agregar un segundo pill para `voidSceneMode`:

```jsx
// Mantener el pill actual (controla background):
// ['constellation', 'thermal', 'quantum'].map(...)  → setActiveVisualizer

// AGREGAR debajo, un segundo pill para la escena 3D:
const voidSceneMode    = useAudioStore(s => s.voidSceneMode);
const setVoidSceneMode = useAudioStore(s => s.setVoidSceneMode);

// JSX — posicionar encima del pill actual o en esquina superior derecha del card:
<div className="absolute top-6 right-8 glass-l3 rounded-full px-2 py-1 flex items-center gap-1 z-30 pointer-events-auto">
  {['nebula', 'rings'].map(mode => (
    <button
      key={mode}
      onClick={(e) => { e.stopPropagation(); setVoidSceneMode(mode); }}
      className={`px-4 py-1.5 rounded-full font-mono text-[9px] tracking-widest uppercase cursor-pointer transition-all ${
        voidSceneMode === mode
          ? 'text-(--color-accent) bg-white/5 font-bold'
          : 'text-(--color-dim) hover:text-white'
      }`}
    >
      {mode}
    </button>
  ))}
</div>
```

### 6.4 Conectar `voidSceneMode` en `VoidScene.jsx`

```jsx
// REEMPLAZAR la selección de geometría actual por:
{voidSceneMode === 'rings' ? (
  <FrequencyRings />
) : (
  <>
    <NebulaCore />
    <ParticleField count={600} />
  </>
)}
<FrequencyRings /> // ← MOVER solo si rings no lo duplica. 
                   // Si FrequencyRings siempre aparece, mantenerlo fuera del condicional.
```
**Verificar antes de implementar:** En el código actual de `VoidScene.jsx`, `<FrequencyRings />` aparece fuera del condicional. Si `rings` mode debe mostrar SOLO los rings sin nebula/particles, el refactor es:

```jsx
{voidSceneMode === 'nebula' && (
  <>
    <NebulaCore />
    <ParticleField count={600} />
  </>
)}
<FrequencyRings />  {/* siempre visible */}
```

---

## 7. Instalación Diferida — Postprocessing

Cuando el desarrollador decida activar Bloom:

```bash
npm install @react-three/postprocessing
```

Luego en `VoidScene.jsx` agregar:
```jsx
import { EffectComposer, Bloom } from '@react-three/postprocessing';

// Dentro del Canvas, al final antes de cerrar:
<EffectComposer>
  <Bloom
    intensity={1.2}
    luminanceThreshold={0.2}
    luminanceSmoothing={0.8}
    mipmapBlur   // prop correcto en v3 — NO usar 'radius'
  />
</EffectComposer>
```

**Verificar versión antes de escribir código:**
```bash
npm list @react-three/postprocessing
```

---

## 8. Protocolo para el Agente

```
ORDEN DE IMPLEMENTACIÓN:
├── 1. tokens.css + global.css → Mode Identity tokens
├── 2. useAudioStore.js → agregar voidSceneMode
├── 3. AppShell.jsx → eliminar rAF scale, agregar rAF CSS props, data-mode effect
├── 4. BUG-01 → ThermalVisualizer (setState → DOM)
├── 5. BUG-02 → QuantumVisualizer (init order + double resize + dead code)
├── 6. BUG-03 + BUG-04 → ParticleField + QuantumField (texture dispose)
├── 7. PERF-03 → ThermalVisualizer (regex → starColorAlpha)
├── 8. PERF-01 → QuantumField (random table)
├── 9. PERF-02 → NebulaCore (subdivision + remove computeVertexNormals)
├── 10. VoidScene.jsx → dpr fix + OrbitControls + voidSceneMode condicional
├── 11. VoidTab.jsx → montar VoidScene + Suspense + segundo pill
└── 12. Verificar ZenCameraRig.jsx → leer y reportar antes de conectar

REGLAS:
- Leer el archivo completo antes de proponer diff.
- Si un import no está en package.json, declararlo explícitamente antes de usarlo.
- makeDefault en OrbitControls puede entrar en conflicto con ZenCameraRig.
  Leer ZenCameraRig.jsx antes del paso 10 y reportar si usa useThree().camera
  directamente (conflicto) o si usa una referencia propia (sin conflicto).
- No implementar Sección 7 (postprocessing) hasta que el desarrollador lo indique.
- Después de cada 3 pasos, confirmar con el desarrollador antes de continuar.
```
