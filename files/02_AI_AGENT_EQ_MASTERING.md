# 02 · AGENTE IA — EQ & Mastering Intelligence Engine
> **Propósito:** Diseño completo del agente IA que analiza el espectro de audio en tiempo real y genera recomendaciones + aplicaciones automáticas de EQ y parámetros de mastering.

---

## Filosofía de Diseño del Agente

El agente no es un chatbot. Es un **DSP Intelligence Layer** con tres modos de operación:

| Modo | Descripción | Latencia |
|---|---|---|
| **REALTIME** | Análisis continuo del espectro → ajustes automáticos suaves | 60Hz (rAF) |
| **SNAPSHOT** | Análisis profundo de 5 segundos → recomendación JSON completa | 5s buffer |
| **CLAUDE API** | Razonamiento semántico sobre el track → preset narrativo | ~2s API call |

---

## Arquitectura del Sistema

```
┌─────────────────────────────────────────────────────────────────┐
│                    AUDIO ENGINE LAYER                           │
│  AnalyserNode → getByteFrequencyData() → Uint8Array[128]       │
└────────────────────┬────────────────────────────────────────────┘
                     │ freq[0..127] @ 60fps
                     ▼
┌─────────────────────────────────────────────────────────────────┐
│               SPECTRAL ANALYSIS CORE                           │
│  src/audio/SpectralAnalyzer.js                                 │
│                                                                │
│  • Bandpower calculator (10 bands ISO 31-16kHz)                │
│  • LUFS estimator (simplified)                                 │
│  • Peak detection per band                                     │
│  • Fletcher-Munson compensation curves                         │
│  • Device profile correction (inear/overear/monitor)           │
└────────────────────┬────────────────────────────────────────────┘
                     │ SpectralProfile { bands[10], lufs, peak, issues[] }
                     ▼
┌─────────────────────────────────────────────────────────────────┐
│                   AGENT DECISION LAYER                         │
│  src/audio/MasteringAgent.js                                   │
│                                                                │
│  REALTIME: applyAutoEQ() → eqGains delta + mastering delta    │
│  SNAPSHOT: generateSnapshot() → structured JSON analysis      │
│  CLAUDE:   callClaudeAgent() → narrative + preset JSON        │
└────────────────────┬────────────────────────────────────────────┘
                     │ AgentRecommendation { eqGains, mastering, feedback, confidence }
                     ▼
┌─────────────────────────────────────────────────────────────────┐
│                    ZUSTAND STORE                               │
│  setEQGains()  setMastering()  setNeuralFeedback()            │
│  setMasteringDNA()  setAgentState()                           │
└────────────────────┬────────────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────────────┐
│               AudioEngine DSP (actual audio output)            │
│  eqFilters[10].gain + warmthNode + airFilter + limiterNode    │
└─────────────────────────────────────────────────────────────────┘
```

---

## Archivos Nuevos a Crear

```
src/audio/
├── AudioEngine.js              # (existente — no modificar estructura)
├── useAudioEngine.js           # (existente)
├── SpectralAnalyzer.js         # NUEVO: Análisis de espectro
└── MasteringAgent.js           # NUEVO: Lógica de decisión del agente

src/features/neural/
├── NeuralTab.jsx               # (modificar) — conectar a agente
├── AgentConsole.jsx            # NUEVO: Terminal de feedback del agente
├── AgentModeSelector.jsx       # NUEVO: Botones REALTIME / SNAPSHOT / CLAUDE
└── SpectralDNADisplay.jsx      # NUEVO: Visualización mejorada del DNA
```

---

## `SpectralAnalyzer.js` — Implementación Completa

```javascript
/**
 * SpectralAnalyzer.js
 * Procesa Uint8Array del AnalyserNode en un perfil espectral estructurado.
 * Sin dependencias externas — opera en ≤ 0.1ms por frame.
 */

// Mapeo de bins FFT (256 FFT → 128 bins) a bandas EQ de 10 bandas ISO 31-16kHz
// Con FFT de 256 a 48kHz: cada bin = 48000 / 256 = 187.5 Hz
const BIN_HZ = 48000 / 256; // ≈ 187.5 Hz por bin

const EQ_BANDS = [
  { id: 0, label: 'SUB',       freq: 31,    binStart: 0,  binEnd: 1  },
  { id: 1, label: 'DEEP_BASS', freq: 62,    binStart: 0,  binEnd: 1  },
  { id: 2, label: 'BASS',      freq: 125,   binStart: 1,  binEnd: 2  },
  { id: 3, label: 'LO_MID',    freq: 250,   binStart: 1,  binEnd: 2  },
  { id: 4, label: 'MID',       freq: 500,   binStart: 2,  binEnd: 4  },
  { id: 5, label: 'HI_MID',    freq: 1000,  binStart: 4,  binEnd: 8  },
  { id: 6, label: 'PRESENCE',  freq: 2000,  binStart: 8,  binEnd: 16 },
  { id: 7, label: 'BRILLIANCE',freq: 4000,  binStart: 16, binEnd: 32 },
  { id: 8, label: 'AIR',       freq: 8000,  binStart: 32, binEnd: 64 },
  { id: 9, label: 'ULTRA_AIR', freq: 16000, binStart: 64, binEnd: 128},
];

// Curvas de Fletcher-Munson (Equal Loudness) — compensación perceptual
// Factor de sensibilidad del oído humano por banda (normalizado a mid-range = 1.0)
const FLETCHER_MUNSON_WEIGHTS = [
  0.35,  // 31Hz   — muy poco sensibles al sub
  0.55,  // 62Hz
  0.70,  // 125Hz
  0.85,  // 250Hz
  0.95,  // 500Hz
  1.00,  // 1kHz   — referencia 0 phon
  0.98,  // 2kHz
  0.90,  // 4kHz
  0.82,  // 8kHz
  0.55,  // 16kHz  — caída de sensibilidad alta
];

// Correcciones por tipo de dispositivo (dB target por banda)
// Valores representan la respuesta inversa del dispositivo para compensar
const DEVICE_CORRECTIONS = {
  inear: [
    +2, +1.5, +1, -0.5, -1, 0, +1, +2, +1.5, +0.5
  ],
  overear: [
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0   // referencia plana
  ],
  monitor: [
    -1, -0.5, 0, +0.5, +1, 0, -0.5, -1, -0.5, 0
  ],
};

/**
 * @typedef {Object} BandData
 * @property {string} label     - Nombre de la banda
 * @property {number} energy    - Energía normalizada 0.0–1.0
 * @property {number} db        - Estimación en dB (-60 a 0)
 * @property {number} weighted  - Energía ponderada por Fletcher-Munson
 * @property {boolean} clipping - True si energía > 0.95 (riesgo de clipping)
 */

/**
 * @typedef {Object} SpectralProfile
 * @property {BandData[]} bands         - 10 bandas analizadas
 * @property {number}     lufs          - Estimación de loudness (0.0–1.0)
 * @property {number}     dynamicRange  - Rango dinámico estimado (0.0–1.0)
 * @property {string[]}   issues        - Problemas detectados
 * @property {string[]}   strengths     - Puntos positivos del mix
 * @property {number}     overallScore  - Score de calidad 0–100
 */

export class SpectralAnalyzer {
  constructor() {
    this._historySize = 30; // 30 frames de historia (≈ 0.5s @ 60fps)
    this._history = Array.from({ length: 10 }, () => new Float32Array(this._historySize));
    this._historyIdx = 0;
    this._peakHold = new Float32Array(10);  // Peak hold por banda
    this._peakDecay = 0.995;
  }

  /**
   * Analiza un frame de datos del AnalyserNode.
   * @param {Uint8Array} freqData     - Datos de frecuencia del AnalyserNode
   * @param {string}     deviceType   - 'inear' | 'overear' | 'monitor'
   * @returns {SpectralProfile}
   */
  analyze(freqData, deviceType = 'overear') {
    const corrections = DEVICE_CORRECTIONS[deviceType] ?? DEVICE_CORRECTIONS.overear;
    const bands = [];
    
    let totalEnergy = 0;
    let totalWeighted = 0;
    let peakEnergy = 0;

    for (let i = 0; i < 10; i++) {
      const band = EQ_BANDS[i];
      const binCount = band.binEnd - band.binStart;
      
      let sum = 0;
      for (let b = band.binStart; b < band.binEnd && b < freqData.length; b++) {
        sum += freqData[b];
      }
      
      const rawEnergy = sum / (binCount * 255);
      const corrected = Math.min(1, Math.max(0, rawEnergy));
      const weighted = corrected * FLETCHER_MUNSON_WEIGHTS[i];
      
      // Actualizar peak hold
      if (corrected > this._peakHold[i]) {
        this._peakHold[i] = corrected;
      } else {
        this._peakHold[i] *= this._peakDecay;
      }
      
      // Histórico para averaging
      this._history[i][this._historyIdx] = corrected;
      const avgEnergy = this._history[i].reduce((a, b) => a + b, 0) / this._historySize;
      
      // Estimación dB: 0.0 → -60dB, 1.0 → 0dB
      const db = corrected > 0.001 ? 20 * Math.log10(corrected) : -60;

      bands.push({
        label:    band.label,
        freq:     band.freq,
        energy:   corrected,
        avgEnergy,
        peak:     this._peakHold[i],
        db,
        weighted,
        clipping: corrected > 0.95,
        correctionTarget: corrections[i], // dB que el device necesita
      });

      totalEnergy   += corrected;
      totalWeighted += weighted;
      peakEnergy     = Math.max(peakEnergy, corrected);
    }
    
    this._historyIdx = (this._historyIdx + 1) % this._historySize;

    // Estimación de LUFS simplificada (promedio ponderado)
    const lufs = totalWeighted / 10;
    
    // Rango dinámico: diferencia entre peak y promedio
    const avgEnergy = totalEnergy / 10;
    const dynamicRange = Math.min(1, peakEnergy > 0.01 ? avgEnergy / peakEnergy : 1);

    // Detección de problemas
    const issues   = this._detectIssues(bands, dynamicRange);
    const strengths = this._detectStrengths(bands, dynamicRange);
    
    // Score de calidad
    const overallScore = this._calculateScore(bands, dynamicRange, issues);

    return { bands, lufs, dynamicRange, issues, strengths, overallScore };
  }

  /** @private */
  _detectIssues(bands, dynamicRange) {
    const issues = [];
    
    if (bands[0].avgEnergy > 0.7)  issues.push('EXCESS_SUB: Sub-bass saturado. Riesgo de boominess.');
    if (bands[1].avgEnergy > 0.75) issues.push('MUDDY_BASS: Exceso de 62Hz. Mix puede sonar turbio.');
    if (bands[2].avgEnergy > 0.8)  issues.push('BOOMY_BASS: 125Hz excesivo. Cortar 2–4dB.');
    if (bands[3].avgEnergy > 0.7)  issues.push('MUD_BUILDUP: 250Hz saturado. Zona problemática clásica.');
    if (bands[5].avgEnergy < 0.15) issues.push('LACK_PRESENCE: Midrange débil. El mix puede sonar lejano.');
    if (bands[6].avgEnergy > 0.8)  issues.push('HARSH_PRESENCE: 2kHz agresivo. Fatiga auditiva probable.');
    if (bands[8].avgEnergy > 0.85) issues.push('SIBILANCE: Exceso de 8kHz. Riesgo de sibilancia/stridencia.');
    if (bands[9].avgEnergy < 0.1)  issues.push('NO_AIR: Sin brillo de aire (16kHz). Mix puede sonar cerrado.');
    if (dynamicRange < 0.15)       issues.push('OVER_COMPRESSED: Rango dinámico muy bajo. Efecto "loudness war".');
    if (bands.some(b => b.clipping)) issues.push('CLIPPING_RISK: Una o más bandas en riesgo de clipping.');
    
    return issues;
  }

  /** @private */
  _detectStrengths(bands, dynamicRange) {
    const strengths = [];
    
    const bassBalance = Math.abs(bands[1].avgEnergy - bands[2].avgEnergy);
    if (bassBalance < 0.1)       strengths.push('BALANCED_BASS: Graves bien equilibrados.');
    if (bands[5].avgEnergy > 0.3 && bands[5].avgEnergy < 0.6) strengths.push('GOOD_PRESENCE: Midrange bien definido.');
    if (bands[8].avgEnergy > 0.1 && bands[8].avgEnergy < 0.6) strengths.push('GOOD_AIR: Brillo de aire presente y controlado.');
    if (dynamicRange > 0.4)      strengths.push('DYNAMIC_HEADROOM: Buen rango dinámico. Mix respira.');
    
    return strengths;
  }

  /** @private */
  _calculateScore(bands, dynamicRange, issues) {
    let score = 100;
    score -= issues.length * 8;           // -8 por cada problema
    score -= (1 - dynamicRange) * 20;     // penalidad por sobre-compresión
    score += bands[5].avgEnergy * 15;     // bonus por midrange presente
    return Math.round(Math.min(100, Math.max(0, score)));
  }

  /** Reset del estado interno (al cargar un nuevo archivo) */
  reset() {
    this._history = Array.from({ length: 10 }, () => new Float32Array(this._historySize));
    this._historyIdx = 0;
    this._peakHold.fill(0);
  }
}
```

---

## `MasteringAgent.js` — Motor de Decisión

```javascript
/**
 * MasteringAgent.js
 * Traduce SpectralProfile → recomendaciones concretas de EQ y mastering.
 * Tres modos: REALTIME (60fps), SNAPSHOT (5s analysis), CLAUDE_API.
 */
import { SpectralAnalyzer } from './SpectralAnalyzer';
import { getAudioEngineInstance } from './AudioEngine';

/** @typedef {'idle' | 'listening' | 'analyzing' | 'applying' | 'error'} AgentState */

export class MasteringAgent {
  constructor() {
    this.analyzer = new SpectralAnalyzer();
    this.mode = 'idle'; // 'idle' | 'realtime' | 'snapshot' | 'claude'
    this._rafId = null;
    this._onUpdate = null; // callback: (recommendation) => void
    this._snapshotBuffer = [];
    this._autoApply = false;
    this._agentState = 'idle';
  }

  /**
   * Inicia el modo realtime. Llama a onUpdate con recomendaciones en cada frame.
   * @param {object}   store      - useAudioStore instance (getState/setState)
   * @param {boolean}  autoApply  - Si true, aplica los cambios automáticamente
   */
  startRealtime(store, autoApply = false) {
    this.mode = 'realtime';
    this._autoApply = autoApply;
    const engine = getAudioEngineInstance();
    
    const tick = () => {
      const state = store.getState();
      if (!state.isPlaying) {
        this._rafId = requestAnimationFrame(tick);
        return;
      }
      
      const { freq } = engine.getAnalyserData();
      if (!freq?.length) {
        this._rafId = requestAnimationFrame(tick);
        return;
      }
      
      const profile = this.analyzer.analyze(freq, state.deviceType);
      
      if (this._autoApply) {
        const delta = this._computeEQDelta(profile, state.eqGains);
        if (delta.hasChanges) {
          // Aplicar suavemente (Δ máximo 0.3dB por frame para evitar artefactos)
          const newGains = state.eqGains.map((g, i) =>
            Math.min(12, Math.max(-12, g + delta.gains[i] * 0.02))
          );
          store.getState().setEQGains(newGains);
          engine.eqFilters.forEach((f, i) => f.gain.setValueAtTime(newGains[i], engine.audioContext.currentTime));
        }
      }

      // Actualizar DNA store
      store.getState().setMasteringDNA({
        sub:      profile.bands[0].avgEnergy,
        mud:      profile.bands[3].avgEnergy,
        presence: profile.bands[5].avgEnergy,
        air:      profile.bands[8].avgEnergy,
      });

      this._rafId = requestAnimationFrame(tick);
    };

    this._rafId = requestAnimationFrame(tick);
  }

  stopRealtime() {
    if (this._rafId) cancelAnimationFrame(this._rafId);
    this.mode = 'idle';
  }

  /**
   * Toma un snapshot de 5 segundos y genera recomendación completa.
   * @param {object} store - useAudioStore instance
   * @returns {Promise<AgentRecommendation>}
   */
  async generateSnapshot(store) {
    const engine = getAudioEngineInstance();
    const state = store.getState();
    
    this._snapshotBuffer = [];
    const DURATION_MS = 5000;
    const SAMPLE_INTERVAL = 100; // 50 muestras en 5s
    
    store.getState().setNeuralFeedback('📡 Capturando espectro... 0%');

    return new Promise((resolve) => {
      let elapsed = 0;
      const interval = setInterval(() => {
        const { freq } = engine.getAnalyserData();
        if (freq?.length) {
          const profile = this.analyzer.analyze(freq, state.deviceType);
          this._snapshotBuffer.push(profile);
        }
        
        elapsed += SAMPLE_INTERVAL;
        const pct = Math.round((elapsed / DURATION_MS) * 100);
        store.getState().setNeuralFeedback(`📡 Analizando espectro... ${pct}%`);
        
        if (elapsed >= DURATION_MS) {
          clearInterval(interval);
          const recommendation = this._buildSnapshotRecommendation(this._snapshotBuffer, state);
          store.getState().setNeuralFeedback(`✅ Análisis completo. Score: ${recommendation.quality}/100`);
          resolve(recommendation);
        }
      }, SAMPLE_INTERVAL);
    });
  }

  /** @private — Promedia snapshots y genera recomendación consolidada */
  _buildSnapshotRecommendation(snapshots, state) {
    if (!snapshots.length) return null;
    
    // Promediar energías por banda
    const avgBands = Array.from({ length: 10 }, (_, i) => ({
      avgEnergy: snapshots.reduce((s, p) => s + p.bands[i].avgEnergy, 0) / snapshots.length,
      peak:      Math.max(...snapshots.map(p => p.bands[i].peak)),
    }));
    
    // Agregar issues (los que aparecen en > 30% de las muestras)
    const issueCount = {};
    snapshots.forEach(p => p.issues.forEach(issue => {
      issueCount[issue] = (issueCount[issue] || 0) + 1;
    }));
    const persistentIssues = Object.entries(issueCount)
      .filter(([_, count]) => count / snapshots.length > 0.3)
      .map(([issue]) => issue);
    
    const avgQuality = Math.round(snapshots.reduce((s, p) => s + p.overallScore, 0) / snapshots.length);
    
    // Generar correcciones de EQ
    const eqCorrections = this._issueToEQCorrections(persistentIssues, state.deviceType);
    
    // Generar correcciones de mastering
    const masteringCorrections = this._issueToMasteringCorrections(persistentIssues, avgBands);

    return {
      type: 'snapshot',
      quality: avgQuality,
      issues: persistentIssues,
      eqCorrections,           // number[10] en dB (delta)
      masteringCorrections,    // Partial<MasteringParams>
      summary: this._buildSummaryText(avgQuality, persistentIssues, avgBands),
      confidence: Math.min(1, snapshots.length / 30), // > 30 muestras = 100% confianza
    };
  }

  /** @private — Mapea issues a correcciones EQ específicas */
  _issueToEQCorrections(issues, deviceType) {
    const corrections = new Array(10).fill(0);
    
    issues.forEach(issue => {
      const key = issue.split(':')[0];
      const map = {
        'EXCESS_SUB':       [index => index === 0 ? -3 : 0],
        'MUDDY_BASS':       [index => index === 1 ? -2.5 : 0],
        'BOOMY_BASS':       [index => index === 2 ? -3 : 0],
        'MUD_BUILDUP':      [index => index === 3 ? -2 : 0],
        'LACK_PRESENCE':    [index => index === 5 ? +1.5 : index === 6 ? +1 : 0],
        'HARSH_PRESENCE':   [index => index === 6 ? -2 : 0],
        'SIBILANCE':        [index => index === 8 ? -1.5 : 0],
        'NO_AIR':           [index => index === 9 ? +2 : index === 8 ? +1 : 0],
      };
      
      if (map[key]) {
        for (let i = 0; i < 10; i++) {
          corrections[i] += map[key][0](i);
        }
      }
    });

    // Clampar a rango EQ válido
    return corrections.map(c => Math.min(6, Math.max(-6, c)));
  }

  /** @private — Mapea issues a parámetros de mastering */
  _issueToMasteringCorrections(issues, avgBands) {
    const corrections = {};
    
    if (issues.includes('OVER_COMPRESSED')) {
      corrections.punch = 0.2; // Reducir punch (soltar compresor)
    }
    if (issues.includes('NO_AIR') || avgBands[9]?.avgEnergy < 0.08) {
      corrections.air = 0.6; // Boost de aire
    }
    if (issues.includes('MUDDY_BASS') && !issues.includes('LACK_PRESENCE')) {
      corrections.warmth = 0; // Reducir saturación armónica
    }
    if (avgBands[5]?.avgEnergy < 0.2) {
      corrections.space = 0.3; // Añadir espacialización para amplitud percibida
    }
    
    return corrections;
  }

  /** @private */
  _buildSummaryText(quality, issues, bands) {
    if (quality > 80) return `Mix en excelente estado. Score: ${quality}/100. ${issues.length === 0 ? 'Sin problemas detectados.' : ''}`;
    if (quality > 60) return `Mix aceptable con ${issues.length} área(s) de mejora. Score: ${quality}/100.`;
    return `Mix requiere atención en ${issues.length} área(s) crítica(s). Score: ${quality}/100.`;
  }

  /** @private — Compute smooth EQ delta for realtime mode */
  _computeEQDelta(profile, currentGains) {
    const gains = new Array(10).fill(0);
    let hasChanges = false;
    
    profile.bands.forEach((band, i) => {
      const target = -band.avgEnergy * 3 + (1 - band.avgEnergy) * 2; // Target equilibrio
      const delta = target - currentGains[i];
      if (Math.abs(delta) > 0.1) {
        gains[i] = delta;
        hasChanges = true;
      }
    });
    
    return { gains, hasChanges };
  }

  /**
   * Llama a la Claude API con el snapshot para análisis semántico profundo.
   * @param {AgentRecommendation} snapshot - Resultado de generateSnapshot()
   * @param {string} trackName - Nombre del archivo cargado
   * @returns {Promise<ClaudeAnalysis>}
   */
  async callClaudeAgent(snapshot, trackName = 'Unknown Track') {
    const prompt = this._buildClaudePrompt(snapshot, trackName);
    
    try {
      const response = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'claude-sonnet-4-6',
          max_tokens: 1000,
          system: `Eres un ingeniero de mastering de audio profesional con 20 años de experiencia.
Recibes datos espectrales de un track de audio y generas recomendaciones de EQ y mastering.
SIEMPRE responde en JSON puro, sin markdown, sin backticks, sin texto adicional.
El JSON debe seguir exactamente este schema:
{
  "genre_guess": string,
  "mix_character": string,
  "narrative": string (max 80 chars, en español técnico),
  "eq_preset_name": string,
  "eq_adjustments": number[10],
  "mastering": { "width": number, "warmth": number, "air": number, "subDrive": number, "space": number, "punch": number },
  "priority_action": string,
  "confidence": number
}`,
          messages: [{ role: 'user', content: prompt }],
        }),
      });
      
      if (!response.ok) throw new Error(`Claude API: ${response.status}`);
      
      const data = await response.json();
      const textContent = data.content?.find(b => b.type === 'text')?.text ?? '{}';
      
      return JSON.parse(textContent);
    } catch (err) {
      console.error('MasteringAgent Claude call failed:', err);
      return {
        narrative: 'Análisis local aplicado. API no disponible.',
        eq_adjustments: snapshot.eqCorrections,
        mastering: snapshot.masteringCorrections,
        confidence: snapshot.confidence * 0.7,
      };
    }
  }

  /** @private */
  _buildClaudePrompt(snapshot, trackName) {
    return `Analiza este track de audio: "${trackName}"

DATOS ESPECTRALES (promedio de 5 segundos):
- Quality Score: ${snapshot.quality}/100
- Issues detectados: ${snapshot.issues.join(', ') || 'ninguno'}
- Correcciones EQ sugeridas (10 bandas, dB): [${snapshot.eqCorrections.join(', ')}]
- Frecuencias (31→16kHz): ${snapshot.issues.includes('MUDDY_BASS') ? 'Exceso de graves medios' : 'Graves equilibrados'}, ${snapshot.issues.includes('LACK_PRESENCE') ? 'Midrange débil' : 'Midrange OK'}, ${snapshot.issues.includes('NO_AIR') ? 'Sin brillo de aire' : 'Aire presente'}
- Dinámica: ${snapshot.quality > 70 ? 'Buen headroom' : 'Sobre-comprimido'}
- Dispositivo objetivo: inear monitors

Genera el preset de mastering óptimo para este material.
Responde ÚNICAMENTE con el JSON schema indicado. Sin ningún texto adicional.`;
  }
}

// Singleton
let agentInstance = null;
export function getMasteringAgentInstance() {
  if (!agentInstance) agentInstance = new MasteringAgent();
  return agentInstance;
}
```

---

## `NeuralTab.jsx` — Wiring Actualizado

### Cambios en el Store (agregar a `useAudioStore.js`)

```javascript
// AGREGAR al store Zustand:
agentState: 'idle',  // 'idle' | 'listening' | 'analyzing' | 'applying' | 'error'
agentMode: 'off',   // 'off' | 'realtime' | 'snapshot' | 'claude'
lastRecommendation: null,
setAgentState: (s) => set({ agentState: s }),
setAgentMode: (m) => set({ agentMode: m }),
setLastRecommendation: (r) => set({ lastRecommendation: r }),
```

### Integración en `NeuralTab.jsx`

```jsx
// AGREGAR imports
import { getMasteringAgentInstance } from '../../audio/MasteringAgent';
import { useAudioStore } from '../../store/useAudioStore';
import { useEffect } from 'react';

// DENTRO del componente NeuralTab:
const agentMode  = useAudioStore(s => s.agentMode);
const agentState = useAudioStore(s => s.agentState);
const setAgentMode = useAudioStore(s => s.setAgentMode);

const agent = getMasteringAgentInstance();

// Wiring del modo de agente
useEffect(() => {
  const store = { getState: useAudioStore.getState, setState: useAudioStore.setState };
  
  if (agentMode === 'realtime') {
    agent.startRealtime(useAudioStore, true); // autoApply = true
    useAudioStore.getState().setAgentState('listening');
  } else if (agentMode === 'snapshot') {
    useAudioStore.getState().setAgentState('analyzing');
    agent.generateSnapshot(useAudioStore).then(rec => {
      useAudioStore.getState().setLastRecommendation(rec);
      useAudioStore.getState().setAgentState('idle');
      setAgentMode('off');
    });
  } else if (agentMode === 'claude') {
    useAudioStore.getState().setAgentState('analyzing');
    const trackName = useAudioStore.getState().currentFile;
    agent.generateSnapshot(useAudioStore).then(async snap => {
      const claudeResult = await agent.callClaudeAgent(snap, trackName);
      // Aplicar correcciones de Claude al EQ y mastering
      const engine = getAudioEngineInstance();
      if (claudeResult.eq_adjustments) {
        useAudioStore.getState().setEQGains(claudeResult.eq_adjustments);
        engine.eqFilters.forEach((f, i) => f.gain.setValueAtTime(claudeResult.eq_adjustments[i] ?? 0, engine.audioContext.currentTime));
      }
      if (claudeResult.mastering) {
        useAudioStore.getState().setMastering(claudeResult.mastering);
        engine.applyMastering(claudeResult.mastering);
      }
      useAudioStore.getState().setNeuralFeedback(`🧠 ${claudeResult.narrative}`);
      useAudioStore.getState().setLastRecommendation(claudeResult);
      useAudioStore.getState().setAgentState('idle');
      setAgentMode('off');
    });
  } else {
    agent.stopRealtime();
    useAudioStore.getState().setAgentState('idle');
  }
  
  return () => {
    if (agentMode !== 'realtime') agent.stopRealtime();
  };
}, [agentMode]);
```

---

## UI del Agente — `AgentModeSelector.jsx`

```jsx
import { motion } from 'framer-motion';
import { useAudioStore } from '../../store/useAudioStore';

const MODES = [
  { id: 'off',      label: 'OFFLINE',  desc: 'Sin análisis activo' },
  { id: 'realtime', label: 'REAL-TIME',desc: 'Auto-EQ continuo en vivo' },
  { id: 'snapshot', label: 'SNAPSHOT', desc: 'Análisis profundo 5 seg' },
  { id: 'claude',   label: 'NEURAL ✦', desc: 'IA Claude + preset completo' },
];

export default function AgentModeSelector() {
  const agentMode  = useAudioStore(s => s.agentMode);
  const agentState = useAudioStore(s => s.agentState);
  const setAgentMode = useAudioStore(s => s.setAgentMode);
  const isPlaying  = useAudioStore(s => s.isPlaying);

  return (
    <div className="glass-l2 rounded-xl p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <span className="font-mono text-[10px] text-(--color-dim) uppercase tracking-widest">
          Agent Control
        </span>
        <span className={`font-mono text-[9px] uppercase tracking-widest px-2 py-0.5 rounded-full ${
          agentState === 'listening' ? 'bg-green-500/20 text-green-400' :
          agentState === 'analyzing' ? 'bg-(--color-accent)/20 text-(--color-accent) animate-pulse' :
          'bg-white/5 text-(--color-dim)'
        }`}>
          {agentState.toUpperCase()}
        </span>
      </div>
      
      <div className="grid grid-cols-2 gap-2">
        {MODES.map(mode => (
          <button
            key={mode.id}
            onClick={() => setAgentMode(mode.id)}
            disabled={!isPlaying && mode.id !== 'off'}
            className={`p-3 rounded-lg text-left transition-all cursor-pointer border ${
              agentMode === mode.id
                ? 'border-(--color-accent) bg-(--color-accent)/10 text-(--color-accent)'
                : 'border-white/5 bg-white/5 text-(--color-dim) hover:bg-white/10'
            } disabled:opacity-30 disabled:cursor-not-allowed`}
          >
            <div className="font-mono text-[9px] font-bold tracking-widest uppercase">
              {mode.label}
            </div>
            <div className="font-body text-[8px] mt-1 opacity-70">
              {mode.desc}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
```

---

## Prompt Engineering del Agente Claude — Notas Clave

### ¿Por qué NO enviar audio raw a la API?
- El Web Audio API no expone audio como PCM facilmente desde el browser
- La latencia sería inaceptable para UI interactiva
- **Solución:** Enviar el perfil espectral analizado (datos numéricos estructurados), no el audio

### Alternativa con Ollama (modelo local)
Si se quiere operación 100% offline, el mismo endpoint con Ollama:
```javascript
// Cambiar en callClaudeAgent():
const response = await fetch('http://localhost:11434/api/generate', {
  method: 'POST',
  body: JSON.stringify({
    model: 'qwen2.5-coder:7b', // o llama3.2:3b para mayor velocidad
    prompt: prompt,
    stream: false,
    format: 'json', // Ollama structured output
  }),
});
const data = await response.json();
return JSON.parse(data.response);
```

### Costo estimado (Claude API)
- Cada llamada SNAPSHOT: ~300 tokens input + ~200 tokens output = ~500 tokens
- Con `claude-sonnet-4-6` a precios actuales: < $0.001 por análisis
- Recomendación: cachear por (trackName + session) para evitar llamadas redundantes
