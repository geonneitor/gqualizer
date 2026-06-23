# 00 · SONIC SYNC — Auditoría Técnica & Hoja de Ruta
> **Fecha:** Junio 2026 · **Stack Confirmado via Filesystem**  
> **Propósito:** Documento base de referencia inmutable. Úsalo como contexto raíz para todos los agentes IA que trabajen en este proyecto.

---

## 1. Snapshot del Stack Actual (100% verificado)

| Capa | Librería / Versión | Estado |
|---|---|---|
| Runtime | React 19.2 + Vite 8 | ✅ Activo |
| Estilos | Tailwind CSS v4 (`@theme` API) | ✅ Activo |
| Animación | Framer Motion 12.40 | ✅ Activo |
| 3D Engine | Three.js r184 + R3F 9.6 + Drei 10.7 | ⚠️ **Instalado, NO USADO** |
| Estado Global | Zustand 5.0 | ✅ Activo |
| Iconos | Lucide React 1.17 | ✅ Activo |
| Audio DSP | Web Audio API (nativo browser) | ✅ Activo |
| Build/Lint | ESLint 10 + Vite Plugin React 6 | ✅ Activo |

> **ALERTA CRÍTICA:** `@react-three/fiber`, `@react-three/drei` y `three` están pagados en el bundle pero ningún componente los importa. Son la oportunidad de mayor impacto para el tab VOID.

---

## 2. Anatomía de Componentes (Mapa Canónico)

```
src/
├── App.jsx                          # Root: AuthGuard + Tab Router (CSS show/hide)
│
├── audio/
│   ├── AudioEngine.js               # Singleton DSP: 10-Band EQ + Warmth + Haas + Limiter
│   └── useAudioEngine.js            # Hook wrapper del singleton
│
├── store/
│   └── useAudioStore.js             # Estado global Zustand: playback, EQ, mastering, DNA, heat
│
├── components/
│   ├── layout/
│   │   ├── AppShell.jsx             # Shell principal: TopBar + LeftNav + RightPlayer + MobileNav
│   │   └── GlobalAICore.jsx         # Orb IA draggable + telemetría HUD (Framer layoutId)
│   └── ui/
│       ├── AppLogo.jsx              # Logo estático
│       └── CorePlasma.jsx           # Orb plasma (canvas 2D animado)
│
├── features/
│   ├── void/
│   │   ├── VoidTab.jsx              # Card transparente + modo switcher + Zen Mode
│   │   └── visualizers/
│   │       ├── ConstellationVisualizer.jsx  # Canvas 2D: partículas conectadas
│   │       ├── ThermalVisualizer.jsx        # Canvas 2D: heatmap + orbes estelares (doble canvas)
│   │       ├── HexSpirographVisualizer.jsx  # Canvas 2D: spirograph hexagonal
│   │       └── OrbitalVisualizer.jsx        # Canvas 2D: órbitas planetarias
│   │
│   ├── spectra/
│   │   ├── SpectraTab.jsx           # Tab EQ principal
│   │   ├── EqSlider.jsx             # Slider vertical individual de banda
│   │   └── CanvasVisualizer.jsx     # Espectro de frecuencias 2D
│   │
│   ├── neural/
│   │   └── NeuralTab.jsx            # UI del AI Center: device selector + DNA meters
│   │
│   ├── alchemy/
│   │   └── AlchemyTab.jsx           # 6 knobs mastering tornasol + bypass
│   │
│   ├── archive/
│   │   └── ArchiveTab.jsx           # File loader
│   │
│   └── auth/
│       └── LoginScreen.jsx          # Pantalla de login
│
└── styles/
    ├── tokens.css                   # Design tokens: colores, tipografía, radii, spacing
    └── global.css                   # Reset + utilidades glass
```

---

## 3. Flujo de Datos de Audio (DSP Chain)

```
[File/Synth Source]
       │
       ▼
[sourceNode (MediaElementSource)]
       │
       ▼
[EQ Filter Bank: 10 BiquadFilters]
  31 · 62 · 125 · 250 · 500 · 1k · 2k · 4k · 8k · 16k Hz
       │
       ▼
[WaveShaper: Warmth / Saturation analógica]
       │
       ▼
[High-shelf 12kHz: Air Filter]
       │
       ▼
[ChannelSplitter → Delay (Haas Stereo Width) → ChannelMerger]
       │
       ▼
[DynamicsCompressor: Punch / Limiting]
       │
       ▼
[AnalyserNode: FFT 256 → freqData + timeData]  ←── Todos los visualizadores leen aquí
       │
       ▼
[GainNode: Master Volume]
       │
       ▼
[AudioContext.destination (speakers)]
```

**Telemetría que expone el engine cada 1 segundo:**
- `masteringDNA`: { sub, mud, presence, air } — sumas de bins de frecuencia
- CSS custom props: `--music-energy`, `--bass-energy`, `--strike-energy`, `--thermal-heat`
- `globalTemperature`: timer de 40 min que sube con reproducción

---

## 4. Estado Zustand — Inventario Completo

```javascript
// PLAYBACK
isPlaying: boolean
currentFile: string
duration: number
volume: number           // 0.0 – 1.0
deviceType: 'inear' | 'overear' | 'monitor'

// EQ
eqGains: number[10]      // dB por banda (-12 a +12)

// MASTERING ALCHEMY
mastering: {
  width: 0–1,     // Haas delay (0–25ms)
  warmth: 0–1,    // WaveShaper k (0–40)
  air: 0–1,       // High-shelf 12kHz (0–8dB)
  subDrive: 0–1,  // NO implementado aún en AudioEngine
  space: 0–1,     // Space (NO implementado aún)
  punch: 0–1      // Compressor threshold (-12 a -36dB)
}

// DNA TELEMETRY (actualizado 1Hz desde AudioEngine)
masteringDNA: { sub, mud, presence, air }  // 0.0 – 1.0

// NEURAL FEEDBACK
neuralFeedback: string   // Mensaje de texto del engine

// TEMPERATURA GLOBAL (timer 40 min)
globalTemperature: 0.0 – 1.0
thermalHeat: 0.0 – 1.0

// AI ORB
aiColor: string          // CSS var: accent / tertiary / error
aiNotificationsMuted: boolean

// VISUALIZADOR
activeVisualizer: 'constellation' | 'thermal' | 'quantum'

// ZEN MODE
isZenMode: boolean
```

---

## 5. Deuda Técnica Identificada

### 🔴 Crítica
| # | Problema | Archivo | Impacto |
|---|---|---|---|
| T1 | `subDrive` y `space` en Alchemy no tienen implementación DSP | `AudioEngine.js` | Knobs sin efecto real |
| T2 | Tab routing con CSS `display:block/hidden` monta TODOS los tabs al inicio | `App.jsx` | Memoria y renders innecesarios |
| T3 | `window.innerWidth/Height` hardcodeado en `GlobalAICore.jsx` drag constraints | `GlobalAICore.jsx` | Crash en SSR / resize |
| T4 | `useAudioStore` importado dinámicamente en `AudioEngine.js` con riesgo de race condition | `AudioEngine.js` | Estado desincronizado al inicio |

### 🟡 Mejoras de Prioridad Media
| # | Problema | Descripción |
|---|---|---|
| M1 | No existe tipografía display diferenciada | `tokens.css` usa Inter para todo. Sin personalidad para display |
| M2 | `HexSpirographVisualizer` y `OrbitalVisualizer` no están conectados al switcher | Solo aparecen en la carpeta, no en el modo selector |
| M3 | `LoginScreen.jsx` sin diseño premium | Pantalla de entrada sin trabajar |
| M4 | Sin manejo de error en `loadFile` | Si el archivo no es audio, el engine falla silenciosamente |
| M5 | `CorePlasma.jsx` sin ver — presumiblemente canvas 2D del orb | No leído aún en esta sesión |

### 🟢 Oportunidades
| # | Oportunidad | Beneficio |
|---|---|---|
| O1 | Three.js + R3F instalados y sin usar | Implementar VOID 3D sin instalar nada |
| O2 | `masteringDNA` expone datos reales del espectro | Base perfecta para agente IA |
| O3 | CSS custom props `--music-energy`, `--bass-energy` en `:root` | Animaciones CSS puras sin JS extra |
| O4 | Framer Motion `layoutId="ai-core-container"` activo | Transiciones de layout premium ya funcionando |

---

## 6. Decisiones de Arquitectura Confirmadas (NO cambiar sin autorización)

1. **Singleton AudioEngine** — No migrar a hook/context. El patrón es correcto para Web Audio API.
2. **Zustand flat store** — No fragmentar en slices por ahora. El store es manejable.
3. **Tailwind v4 `@theme`** — No revertir a `tailwind.config.js`. La API nueva es correcta.
4. **Framer Motion para shell animations** — No reemplazar por CSS transitions. `layoutId` es clave.
5. **Canvas 2D para visualizadores globales** — Se mantienen como background layer. R3F va EN el VOID tab, no reemplaza.

---

## 7. Prioridades de Implementación Recomendadas

```
SPRINT 1 — Deuda Crítica (1-2 días)
├── [T1] Implementar subDrive y space en AudioEngine
├── [T2] Migrar tab routing a conditional rendering (lazy)
└── [T4] Fix race condition en AudioEngine import dinámico

SPRINT 2 — VOID 3D (3-5 días)
├── Elegir una de las 3 arquitecturas del doc 01_VOID_3D
├── Implementar la escena R3F base
└── Conectar AnalyserNode → uniforms/points R3F

SPRINT 3 — AI Agent (3-5 días)
├── Implementar pipeline completo del doc 02_AI_AGENT
├── Conectar NeuralTab a las recomendaciones
└── Wiring bidireccional: IA → EQ + Mastering knobs

SPRINT 4 — UI Polish (2-3 días)
├── Display font diferenciada
├── LoginScreen premium
└── Transiciones de tab mejoradas
```
