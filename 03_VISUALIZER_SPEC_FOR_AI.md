# SONIC SYNC — Visualizer Implementation Spec
### Para: Agente IA (Gemma 4 27B o equivalente)
### Estado: Auditoría completada · Listo para implementación
### Regla #1: Si no puedes verificar que algo existe y funciona en este stack exacto, **di que no lo sabes y pregunta antes de escribir código.**

---

## 0. Contexto Inamovible — Lee Esto Primero

Este documento es el resultado de una auditoría técnica real sobre el código fuente en:
`C:\Users\USER END\Desktop\gequalizer_app\sonic-sync\src\`

**Stack verificado (extraído de `package.json` real):**
```json
{
  "react": "^19.2.6",
  "react-dom": "^19.2.6",
  "@react-three/fiber": "^9.6.1",
  "@react-three/drei": "^10.7.7",
  "three": "^0.184.0",
  "framer-motion": "^12.40.0",
  "tailwindcss": "^4.3.0",
  "zustand": "^5.0.14",
  "lucide-react": "^1.17.0",
  "vite": "^8.0.12"
}
```

**⚠️ PAQUETES QUE NO ESTÁN INSTALADOS (no los uses sin instalar primero):**
- `@react-three/postprocessing` → **NO está en package.json**. Bloom, ChromaticAberration, etc. requieren instalarlo explícitamente con `npm install @react-three/postprocessing`.
- `vite-plugin-glsl` → No está. Los imports `.glsl` NO funcionan. Los shaders deben ser template literals en JS/JSX o strings crudos.
- `react-router-dom` → No está. El routing es CSS show/hide manual en `App.jsx`.
- `@react-three/rapier`, `cannon-es`, o cualquier física → No está.

**Si ves que un archivo existente usa algo de esta lista, es una deuda técnica activa, no un ejemplo a seguir.**

---

## 1. Mapa de Archivos de Visualización (Fuente de Verdad)

```
src/
├── components/layout/
│   └── AppShell.jsx                ← Renderiza el fondo global Canvas 2D
│
├── features/void/
│   ├── VoidTab.jsx                 ← Tab principal. VoidScene REMOVIDO temporalmente.
│   ├── visualizers/                ← Canvas 2D legacy (fondo global)
│   │   ├── ConstellationVisualizer.jsx
│   │   ├── ThermalVisualizer.jsx   ← El más sofisticado. El mejor del proyecto.
│   │   ├── QuantumVisualizer.jsx   ← Tiene bugs críticos. Ver Sección 3.
│   │   ├── HexSpirographVisualizer.jsx (no conectado)
│   │   └── OrbitalVisualizer.jsx   (no conectado)
│   └── scene/                      ← R3F 3D. Existe pero NO montado en VoidTab.
│       ├── VoidScene.jsx
│       ├── NebulaCore.jsx
│       ├── ParticleField.jsx
│       ├── FrequencyRings.jsx
│       ├── QuantumField.jsx
│       ├── ZenCameraRig.jsx
│       └── useAudioUniforms.js
│
├── audio/
│   ├── AudioEngine.js              ← Singleton DSP. El método getAnalyserData() 
│   │                                 devuelve { freq: Uint8Array, time: Uint8Array }
│   ├── MasteringAgent.js
│   └── SpectralAnalyzer.js
│
└── store/useAudioStore.js          ← Zustand. Keys relevantes para visualizadores:
                                      isPlaying, activeVisualizer, isZenMode,
                                      globalTemperature, eqGains, masteringDNA
```

---

## 2. Pregunta Abierta #1 — Arquitectura Dual (Necesita Decisión ANTES de Implementar)

**El problema:**
Existen dos sistemas visuales paralelos sin coordinación clara:

| Sistema | Dónde vive | Quién lo controla | Estado |
|---|---|---|---|
| Canvas 2D | `AppShell.jsx` (fondo toda la app) | `activeVisualizer` en Zustand | Activo |
| R3F 3D | `VoidTab/scene/VoidScene.jsx` | `activeVisualizer` en Zustand | **No montado** |

El switcher de modos en `VoidTab` (constellation / thermal / quantum) actualmente controla
el **fondo global**, no el contenido del tab. Esto es un bug de UX.

**Las dos opciones posibles (elige una antes de implementar):**

**Opción A: Sistemas independientes**
- Canvas 2D sigue siendo el fondo global (siempre activo)
- R3F tiene sus propios modos dentro del card VOID (nebula / quantum / rings)
- Requiere un segundo state en Zustand: `voidVisualizer` separado de `activeVisualizer`

**Opción B: Un solo sistema por tab activo**
- Cuando el tab activo es VOID, el fondo usa el Canvas 2D Y el card muestra R3F
- Cuando el tab no es VOID, solo corre el Canvas 2D
- El switcher solo existe dentro del VOID tab y controla solo R3F
- `activeVisualizer` sigue su función actual para el fondo

**Mi recomendación:** Opción B. Menos estado global, más coherencia. Pero confirma.

---

## 3. Bugs Confirmados — Implementa en Este Orden

### BUG-01 · ThermalVisualizer — `setState` a 60fps
**Archivo:** `src/features/void/visualizers/ThermalVisualizer.jsx`
**Severidad:** 🔴 Alta — causa re-renders de React a frecuencia de pantalla

**Código problemático (línea ~116 aprox):**
```js
setTilt({ rx: smoothM.current.y * -7, ry: smoothM.current.x * 7 });
```
Esta llamada está dentro del loop `requestAnimationFrame`. React no está diseñado para recibir state updates a 60fps. Esto crea una cascada de re-renders inútiles.

**Fix — eliminar el useState, escribir directo al DOM:**
```js
// ELIMINAR:
// const [tilt, setTilt] = useState({ rx: 0, ry: 0 });

// AGREGAR ref al wrapper:
const wrapRef = useRef(null); // ya existe

// REEMPLAZAR setTilt({ ... }) dentro del rAF por:
if (wrapRef.current) {
  wrapRef.current.style.transform =
    `perspective(1100px) rotateX(${smoothM.current.y * -7}deg) rotateY(${smoothM.current.x * 7}deg) scale(1.09)`;
}
```
**En el JSX, reemplazar el `style` dinámico del wrapper:**
```jsx
// ANTES:
style={{
  transform: `perspective(1100px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) scale(1.09)`,
  willChange: 'transform',
}}

// DESPUÉS:
style={{ willChange: 'transform' }}
// El transform lo escribe el rAF directamente al DOM.
```
`willChange: 'transform'` se queda — es correcto declararlo en CSS/style para que el browser cree un compositor layer de antemano.

---

### BUG-02 · QuantumVisualizer — Partículas inicializadas con width/height = 0
**Archivo:** `src/features/void/visualizers/QuantumVisualizer.jsx`
**Severidad:** 🔴 Alta — todos los puntos aparecen apilados en el centro

**El problema:**
```js
// En useEffect, la secuencia es:
// 1. Se crean 800 partículas con width=0, height=0 → radius=0 → todo en (0,0)
// 2. Después corre resize() que actualiza width y height
// Pero las posiciones ya están fijas en el Float32Array

const N = 800;
const particles = new Float32Array(N * 4);
for (let i = 0; i < N; i++) {
  // width y height son 0 aquí ↓
  const radius = Math.random() * Math.min(width, height) * 0.4; // → 0
```

**Fix — inicializar partículas DESPUÉS de resize():**
```js
// Mover la inicialización de partículas a una función separada
// y llamarla DENTRO de resize() solo la primera vez:

let initialized = false;

const resize = () => {
  const rect = canvas.parentElement.getBoundingClientRect();
  width = rect.width || window.innerWidth;
  height = rect.height || window.innerHeight;
  canvas.width = width;
  canvas.height = height;
  centerX = width / 2;
  centerY = height / 2;

  if (!initialized) {
    initParticles(); // ← llamar aquí
    initialized = true;
  }
};

const initParticles = () => {
  for (let i = 0; i < N; i++) {
    const i4 = i * 4;
    const angle = Math.random() * Math.PI * 2;
    const radius = Math.random() * Math.min(width, height) * 0.4; // width real ahora
    particles[i4]     = centerX + Math.cos(angle) * radius;
    particles[i4 + 1] = centerY + Math.sin(angle) * radius;
    particles[i4 + 2] = angle;
    particles[i4 + 3] = Math.random();
  }
};
```

---

### BUG-03 · QuantumVisualizer — Double resize handler
**Archivo:** `src/features/void/visualizers/QuantumVisualizer.jsx`
**Severidad:** 🟡 Media — `resize()` se ejecuta dos veces en cada evento

```js
// ELIMINAR esta línea:
window.addEventListener('resize', resize);
// Y en el cleanup:
window.removeEventListener('resize', resize);

// El ResizeObserver es suficiente y más preciso.
// Asegurar que el cleanup también desconecta el observer:
return () => {
  cancelAnimationFrame(animationRef.current);
  observer.disconnect(); // ← ya existe, está correcto
  // NO agregar window.removeEventListener si lo eliminamos arriba
};
```

---

### BUG-04 · ParticleField + QuantumField — GPU texture leak
**Archivos:**
- `src/features/void/scene/ParticleField.jsx`
- `src/features/void/scene/QuantumField.jsx`
**Severidad:** 🟠 Media — memoria GPU acumulada en mount/unmount cycles

**En ambos archivos, la `CanvasTexture` creada en `useMemo` nunca se libera.**

**Fix en `ParticleField.jsx`:**
```js
// Cambiar useMemo por useEffect para poder cleanup:
const orbTextureRef = useRef(null);

useEffect(() => {
  const canvas = document.createElement('canvas');
  canvas.width = 64; canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0,   'rgba(255,255,255,1)');
  grad.addColorStop(0.2, 'rgba(255,255,255,0.9)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.2)');
  grad.addColorStop(1,   'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  orbTextureRef.current = new CanvasTexture(canvas);

  return () => {
    orbTextureRef.current?.dispose(); // ← libera GPU memory
    orbTextureRef.current = null;
  };
}, []); // solo en mount/unmount
```
**Aplicar el mismo patrón en `QuantumField.jsx`** con `particleTextureRef`.

En el `useFrame`, usar `orbTextureRef.current` en lugar de `orbTexture`.
En el JSX del `<pointsMaterial>`, pasar `map={orbTextureRef.current}` — nota: esto puede ser `null` en el primer frame. Añadir guard: `map={orbTextureRef.current ?? undefined}`.

---

## 4. Performance — Implementa Después de los Bugs

### PERF-01 · QuantumField — `Math.random()` × 3000 por frame
**Archivo:** `src/features/void/scene/QuantumField.jsx`
**Costo real:** ~3000 calls a `Math.random()` a 60fps = **180,000 calls/seg en el thread principal**

**El problema exacto:**
```js
// En useFrame, por cada uno de los 3000 partículas:
if (bassEnergy > 0.6 && Math.random() < 0.05 * bassEnergy) {
  // quantum leap
}
```
Además el quantum leap reescribe `x, y, z` a posiciones aleatorias pero en el siguiente frame el loop usa `originalPositions[i3]` como base, deshaciendo el salto inmediatamente. **El efecto visual nunca se mantiene.**

**Fix — pre-computar tabla de randoms + arreglar la lógica del leap:**
```js
// Fuera del useFrame (en useMemo):
const randomTable = useMemo(() => {
  const table = new Float32Array(count);
  for (let i = 0; i < count; i++) table[i] = Math.random();
  return table;
}, [count]);

// Para refresco periódico sin Math.random() en el hot path:
const frameCounter = useRef(0);

useFrame((state) => {
  frameCounter.current++;
  
  // Refrescar 1/10 de la tabla cada 30 frames (~2x/seg)
  if (frameCounter.current % 30 === 0) {
    const slice = Math.floor(count / 10);
    const offset = ((frameCounter.current / 30) % 10) * slice;
    for (let i = offset; i < offset + slice; i++) {
      randomTable[i] = Math.random();
    }
  }

  // Dentro del loop de partículas, usar randomTable[i] en lugar de Math.random()
  if (bassEnergy > 0.6 && randomTable[i] < 0.05 * bassEnergy) {
    // quantum leap — actualizar TAMBIÉN originalPositions para que persista
    const r = 2.0 + randomTable[i] * 6.0;
    originalPositions[i3]     += (Math.random() - 0.5) * r; // solo aquí 3 calls, aceptable
    originalPositions[i3 + 1] += (Math.random() - 0.5) * r;
    originalPositions[i3 + 2] += (Math.random() - 0.5) * r;
  }
});
```

---

### PERF-02 · NebulaCore — CPU vertex morphing sobre 1082 vértices a 60fps
**Archivo:** `src/features/void/scene/NebulaCore.jsx`
**Costo real:** Loop JS de 1082 iteraciones + `computeVertexNormals()` (costoso) = **bloquea el main thread**

**Opción A (sin GLSL, low effort):** Reducir subdivision de 4 a 1-2
```js
// IcosahedronGeometry(1.2, 4) → 1082 vértices
// IcosahedronGeometry(1.2, 2) → 162 vértices
// IcosahedronGeometry(1.2, 1) → 42 vértices
const geo = new IcosahedronGeometry(1.2, 2); // reducir a 2
```
A nivel visual la diferencia es mínima con bloom/emissive. Impacto: -85% costo del loop.

**Opción B (con GLSL vertex shader, high quality):** Mover el morphing a GPU.
Requiere `ShaderMaterial` con vertex shader custom. No requiere librerías adicionales — Three.js lo soporta nativo. Requiere conocimiento de GLSL. El shader va como template literal en el archivo `.jsx`.

**Recomendación:** Opción A primero. Si el resultado visual es aceptable, no hace falta Opción B. No sobre-ingenieres esto si A resuelve el problema.

**Independiente de la opción elegida — eliminar `computeVertexNormals()` por frame:**
```js
// ELIMINAR esta línea del useFrame:
meshRef.current.geometry.computeVertexNormals();

// Solo calcular normales cuando la geometría cambia significativamente.
// Para morphing suave, las normales del estado base son suficientemente correctas.
// Alternativa: meshStandardMaterial → meshBasicMaterial o meshLambertMaterial
// que no dependen de normales para el shading.
```

---

### PERF-03 · AppShell — 4 style.transform writes sin `will-change`
**Archivo:** `src/components/layout/AppShell.jsx`

**El problema:**
```js
// En el rAF de audio reactivity, 4 escrituras síncronas:
topBarRef.current.style.transform     = scaleStr;
leftSidebarRef.current.style.transform = scaleStr;
rightSidebarRef.current.style.transform = scaleStr;
mainContentRef.current.style.transform = scaleStr;
```
Sin `will-change: transform` declarado, el browser no crea compositor layers y hace layout recalculation en cada write.

**Fix — agregar `will-change` a los elementos en JSX:**
```jsx
// En el <motion.nav> del TopBar:
style={{ ..., willChange: 'transform' }}

// En el <motion.aside> del LeftSidebar:
style={{ ..., willChange: 'transform' }}

// En el <motion.section> del RightPlayer:
style={{ ..., willChange: 'transform' }}

// En el <main> ref={mainContentRef}:
style={{ willChange: 'transform' }}
```
Nota: `will-change` tiene costo de memoria. Solo usarlo en elementos que **realmente** se transforman frecuentemente (que estos lo son).

---

### PERF-04 · ThermalVisualizer — regex por partícula, por layer
**Archivo:** `src/features/void/visualizers/ThermalVisualizer.jsx`
**Costo real:** 55 partículas × 4 layers × `String.replace(regex)` = **220 regex calls/frame**

```js
// PATRÓN ACTUAL (repetido ~220 veces por frame):
fgCtx.fillStyle = col.replace(/[\d.]+\)$/, '0.006)');

// REFACTOR — pre-computar strings de color fuera del loop de render:
// La función starColor() ya devuelve 'hsla(..., alpha)'.
// En lugar de hacer replace en el render, pasar alpha directamente:

function starColorAlpha(energy, alpha) {
  const idx = Math.min(5, Math.floor(energy * 6));
  return STAR_COLORS[idx] + alpha + ')';
}

// En el render pass, usar directamente:
fgCtx.fillStyle = starColorAlpha(e, 0.006); // sin regex
fgCtx.fillStyle = starColorAlpha(e, 0.035);
// etc.
```
`STAR_COLORS` ya termina en `'hsla(8, 100%, 55%, '` — solo concatenar el alpha y el cierre `)`.

---

## 5. VoidTab — Integración de VoidScene (Decisión Pendiente de Sección 2)

**Estado actual de `VoidTab.jsx`:**
```jsx
{/* Visualizer Removed Temporarily per user request */}
<div className="absolute inset-0 z-0 bg-black/30"></div>
```

**Una vez que se decida la arquitectura (Opción A o B de Sección 2), implementar:**

```jsx
// AGREGAR import al inicio de VoidTab.jsx:
import { Suspense } from 'react';
import VoidScene from './scene/VoidScene';

// REEMPLAZAR el div negro por:
<div className="absolute inset-0 z-0">
  <Suspense fallback={<div className="absolute inset-0 bg-black/50" />}>
    <VoidScene activeTab="void" />
  </Suspense>
</div>
```

**`<Suspense>` es obligatorio** — sin él, cualquier error de inicialización de WebGL tira toda la UI.

**`VoidScene.jsx` tiene un problema adicional no resuelto:**
```jsx
// ANTES (problemático — window puede ser undefined en algunos contextos):
dpr={window.devicePixelRatio > 1.5 ? 1.5 : window.devicePixelRatio}

// DESPUÉS (R3F acepta array — maneja el rango automáticamente):
dpr={[1, 1.5]}
```

---

## 6. Instalación Requerida — Paquetes Reales Verificados

Estos paquetes SÍ existen y SÍ son compatibles con el stack actual:

### Para Bloom/Postprocessing en R3F:
```bash
npm install @react-three/postprocessing
```
- Repo: `https://github.com/pmndrs/react-postprocessing`
- Versión actual: 3.x (compatible con R3F 9.x y Three 0.184)
- Uso verificado: `import { EffectComposer, Bloom } from '@react-three/postprocessing'`
- **NO está instalado actualmente.** Sin instalarlo, cualquier referencia a Bloom en VoidScene crashea.

### Para shaders GLSL como archivos separados (opcional):
```bash
npm install vite-plugin-glsl --save-dev
```
- Permite `import shader from './plasma.frag.glsl'`
- Si no lo instalas, los shaders deben ser template literals en JS. Ambas opciones funcionan.
- **Solo instalar si decides usar archivos `.glsl` separados. No es obligatorio.**

### Para `@react-three/postprocessing` en VoidScene — uso mínimo correcto:
```jsx
import { EffectComposer, Bloom } from '@react-three/postprocessing';

// Dentro del Canvas:
<EffectComposer>
  <Bloom
    intensity={1.2}
    luminanceThreshold={0.2}
    luminanceSmoothing={0.8}
    mipmapBlur // mejor calidad que radius en v3
  />
</EffectComposer>
```
**Nota:** En `@react-three/postprocessing` v3, el prop `radius` fue reemplazado por `mipmapBlur`. Si usas `radius` en v3, genera un warning silencioso y el efecto puede no aplicarse. Verificar la versión instalada con `npm list @react-three/postprocessing` antes de escribir código.

---

## 7. Lo Que NO Debes Hacer — Anti-Patrones Confirmados

| Anti-patrón | Por qué no | Alternativa |
|---|---|---|
| `useState` dentro de un rAF loop | Re-render de React a 60fps, bloquea el compositor | `useRef` + escritura directa al DOM |
| `Math.random()` por partícula en `useFrame` | N×60fps calls en main thread | Pre-computar tabla de randoms |
| `computeVertexNormals()` en cada frame | Recalcula normales para todos los vértices síncronamente | Calcular solo al cargar, o usar `meshBasicMaterial` |
| Inicializar arrays de partículas antes de `resize()` | `width/height` son 0 en mount | Init dentro de la primera ejecución de `resize()` |
| `window.addEventListener('resize')` + `ResizeObserver` en el mismo componente | Double-fire en cada resize | Usar solo `ResizeObserver` |
| Importar `@react-three/postprocessing` sin instalarlo | Runtime crash inmediato | `npm install @react-three/postprocessing` primero |
| Usar `String.replace(regex)` en hot paths de render | 220+ regex/frame innecesariamente | Pre-computar strings de color con parámetro alpha |
| `CanvasTexture` sin `.dispose()` en cleanup | GPU memory leak progresivo | `useEffect` con return `() => texture.dispose()` |

---

## 8. Preguntas Abiertas — El Agente Debe Preguntar Antes de Implementar

El agente que trabaje con este documento **debe hacer estas preguntas y esperar respuesta antes de escribir código**. No asumir.

**P1 (Bloqueante):** ¿Cuál es la arquitectura visual elegida — Opción A (sistemas independientes) u Opción B (un sistema por contexto)? Ver Sección 2. Esta decisión afecta el state de Zustand y la lógica del switcher en VoidTab.

**P2 (Bloqueante):** ¿Se debe instalar `@react-three/postprocessing` ahora? Si sí, ¿el Bloom va solo en VoidScene o también en el background Canvas 2D? (El Canvas 2D no puede usar postprocessing de R3F — son sistemas separados.)

**P3 (Diseño):** El `ThermalVisualizer` es el visualizador más sofisticado y mejor implementado del proyecto. ¿Debe seguir siendo el fondo global por defecto, o hay una preferencia por otro?

**P4 (Performance budget):** ¿El target mínimo de hardware es una laptop con GPU integrada (Intel Iris / AMD Vega) o se asume GPU dedicada? Esto determina si el `count` de `QuantumField` se mantiene en 3000 o se reduce.

**P5 (VoidScene):** `ZenCameraRig.jsx` no fue auditado en esta sesión. Antes de montarlo, el agente debe leerlo y reportar si tiene dependencias no instaladas o patrones problemáticos similares a los encontrados.

---

## 9. Orden de Implementación Recomendado

```
FASE 1 — Bugs sin efecto secundario (cada uno es aislado, no rompe nada más):
├── BUG-01: ThermalVisualizer setState → DOM write
├── BUG-03: QuantumVisualizer double resize handler
├── BUG-04: Texture dispose en ParticleField + QuantumField
└── PERF-04: ThermalVisualizer regex → starColorAlpha()

FASE 2 — Bugs con dependencias entre sí:
└── BUG-02: QuantumVisualizer init order (hacer junto con BUG-03, mismo archivo)

FASE 3 — Performance (requiere decisión de arquitectura primero):
├── PERF-01: QuantumField random table
├── PERF-02: NebulaCore subdivision reduction
└── PERF-03: AppShell will-change

FASE 4 — Integración VoidScene (requiere P1 y P2 respondidas):
├── Instalar @react-three/postprocessing si se decide usarlo
├── Montar VoidScene en VoidTab con Suspense
├── Fix dpr en VoidScene
└── Auditar ZenCameraRig antes de conectarlo
```

---

## 10. Protocolo de Trabajo para el Agente

1. **Lee un archivo completo antes de proponer cambios en él.** No trabajes desde memoria.
2. **Usa diffs, no reescrituras.** Si cambias 5 líneas en un archivo de 200, muestra solo las 5 líneas y su contexto inmediato.
3. **Verifica existencia antes de importar.** Si vas a agregar un import, confirma que el módulo está en `package.json` o en `node_modules/`.
4. **Reporta si encuentras algo que contradiga este documento.** El código fuente manda sobre la documentación.
5. **No completes tareas de Fase 4 si las preguntas bloqueantes (P1, P2) no están respondidas.**
6. **Si una corrección genera un nuevo problema, reportarlo antes de continuar.**
