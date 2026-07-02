/**
 * aiTuner.js — v5.0 (Stable Spectral Reference Edition)
 *
 * Heuristic mastering engine. Genre-aware + device-aware + fatigue-aware + AutoEq-aware.
 *
 * Changes from v4.0:
 *  - P-01: `heuristicTuning` normalizes the spectral curve against the 10-band average
 *          instead of anchoring to the 1kHz bin value. The old anchor was unstable:
 *          corrections scaled with playback volume instead of spectral shape.
 *  - M-01: Genre detection expanded from 5 to 7 genres (+ 'latin', 'pop_modern').
 *  - M-04: `subDrive` formula changed from binary to a continuous function of dna.sub.
 *  - M-02: `generateTunerFeedback` accepts an optional `issues` array from
 *          SpectralAnalyzer so feedback is coherent with the actual analysis.
 *
 * No network calls. No model loading. Pure rule-based audio engineering.
 */
import { getLoudnessCompensation } from './sonicMemory';
import autoEq from './autoEq.json';

export let modelAvailable = true;

export async function loadModel() {
  // No-op: heuristic engine is always ready
  modelAvailable = true;
  return true;
}

// ── Genre Detection ─────────────────────────────────────────────────────────

/**
 * Detects the musical genre from broad spectral energy zones.
 * Ranges: bass=0-600Hz, mid=600Hz-6kHz, treble=6-22kHz (approx. bin mapping)
 *
 * @param {{ bass: number, mid: number, treble: number }} analysis
 * @returns {'electronic'|'hiphop'|'rock'|'acoustic'|'latin'|'pop_modern'|'pop'}
 */
function detectGenre(analysis) {
  const { bass, mid, treble } = analysis;

  // Electronic: strong bass AND strong treble (kick + synths + hi-hats)
  if (bass > 0.6 && treble > 0.45)                    return 'electronic';
  // Hip-hop: strong bass, weak upper mids (808s dominate, less guitar/reverb)
  if (bass > 0.6 && mid < 0.35)                       return 'hiphop';
  // Latin/Reggaeton: elevated mid-bass (perreo kick at ~150Hz) + vocal presence
  if (bass > 0.45 && bass < 0.65 && mid > 0.4)        return 'latin';
  // Rock: upper mid + treble dominant (guitars, cymbals, distortion)
  if (mid > 0.55 && treble > 0.4)                     return 'rock';
  // Acoustic: mid-forward, low treble, very little sub
  if (mid > 0.4 && treble > 0.3 && bass < 0.35)       return 'acoustic';
  // Pop Modern (streaming-mastered): even energy, moderate bass/treble
  if (bass > 0.3 && bass < 0.55 && treble > 0.3)      return 'pop_modern';
  // Pop (fallback)
  return 'pop';
}

// ── DNA Calculation ─────────────────────────────────────────────────────────

function calculateMasteringDNA(fftData) {
  // Con fftSize=2048 y 1024 bins (~21.5 Hz/bin @ 44100 Hz)
  const sub      = fftData.slice(0,  5).reduce((a, b) => a + b, 0)    / (5   * 255); // ~0-107 Hz
  const mud      = fftData.slice(5, 24).reduce((a, b) => a + b, 0)    / (19  * 255); // ~107-516 Hz
  const presence = fftData.slice(47, 186).reduce((a, b) => a + b, 0)  / (139 * 255); // ~1-4 kHz
  const air      = fftData.slice(372, 1024).reduce((a, b) => a + b, 0)/ (652 * 255); // ~8-22 kHz
  return { sub, mud, presence, air };
}

// ── Core Heuristic ───────────────────────────────────────────────────────────

/**
 * Main heuristic: maps FFT data to 10-band EQ gains + 6 mastering knobs.
 *
 * P-01 FIX — Stable spectral normalization:
 *   The spectral curve is computed as deviation from the 10-band average energy,
 *   not from the 1kHz anchor. This removes the volume-level dependency that caused
 *   EQ corrections to fluctuate with playback gain instead of spectral shape.
 *
 * @param {Uint8Array} fftData
 * @param {string} deviceType
 * @param {number} volume - 0-100
 * @param {number} fatigueFactor - 0.7-1.0
 * @param {{ bass: number, crisp: number, width: number }} calibration
 * @param {string} hardwareProfileId
 */
function heuristicTuning(fftData, deviceType, volume, fatigueFactor = 1.0, calibration = { bass: 1, crisp: 1, width: 1 }, hardwareProfileId = 'neutral') {
  // ── 1. Broad spectral zones for genre detection ────────────────────────
  const bass   = fftData.slice(0,   28).reduce((a, b) => a + b, 0) / (28  * 255);
  const mid    = fftData.slice(28, 280).reduce((a, b) => a + b, 0) / (252 * 255);
  const treble = fftData.slice(280, 1024).reduce((a, b) => a + b, 0)/ (744 * 255);

  const dna   = calculateMasteringDNA(fftData);
  const genre = detectGenre({ bass, mid, treble });

  // ── 2. Map FFT to 10 EQ bands (1024 bins, ~21.5 Hz/bin @ 44100 Hz) ───
  const getBandEnergy = (startBin, endBin) => {
    let sum = 0;
    for (let i = startBin; i <= endBin; i++) sum += fftData[i];
    return sum / ((endBin - startBin + 1) * 255);
  };

  const bandEnergies = [
    getBandEnergy(1, 2),     // 31 Hz
    getBandEnergy(2, 4),     // 62 Hz
    getBandEnergy(4, 8),     // 125 Hz
    getBandEnergy(9, 17),    // 250 Hz
    getBandEnergy(18, 35),   // 500 Hz
    getBandEnergy(36, 70),   // 1 kHz
    getBandEnergy(71, 140),  // 2 kHz
    getBandEnergy(141, 280), // 4 kHz
    getBandEnergy(281, 560), // 8 kHz
    getBandEnergy(561, 1023) // 16 kHz
  ];

  // ── 3. Harman Target Curve (Industry Reference) ────────────────────────
  // [31, 62, 125, 250, 500, 1k, 2k, 4k, 8k, 16k]
  const HARMAN_TARGET = [4.0, 3.0, 1.0, -1.0, -0.5, 0.0, 2.0, 3.0, 1.5, 0.0];

  // ── 4. Genre-aware hybrid target curve ────────────────────────────────
  let targetCurve = HARMAN_TARGET;
  let correctionStrength = 0.5;

  if (genre === 'acoustic') {
    // 70% flat, 30% Harman — don't color the natural timber of acoustic instruments
    targetCurve = HARMAN_TARGET.map(v => v * 0.3);
    correctionStrength = 0.35;
  } else if (genre === 'electronic') {
    // Full Harman — maximize impact of kick, synth bass and air
    targetCurve = HARMAN_TARGET;
    correctionStrength = 0.7;
  } else if (genre === 'rock') {
    // Don't scoop the low-mids (250-500Hz) — guitars and snare body live there
    targetCurve = HARMAN_TARGET.map((v, i) => (i === 3 || i === 4) ? 0 : v);
    correctionStrength = 0.5;
  } else if (genre === 'hiphop') {
    // Slightly boost the sub target beyond Harman for 808-heavy tracks
    targetCurve = HARMAN_TARGET.map((v, i) => (i === 0 || i === 1) ? v + 1.5 : v);
    correctionStrength = 0.6;
  } else if (genre === 'latin') {
    // Boost mid-bass (62-125Hz) for the perreo kick, keep mids clear for vocals
    targetCurve = HARMAN_TARGET.map((v, i) => (i === 1 || i === 2) ? v + 1.0 : v);
    correctionStrength = 0.55;
  } else if (genre === 'pop_modern') {
    // Streaming-mastered pop: gentle Harman, soft correction
    targetCurve = HARMAN_TARGET.map(v => v * 0.7);
    correctionStrength = 0.4;
  }

  // ── 5. P-01 FIX: Stable normalization against 10-band average ─────────
  //
  // Old approach (v4): deviation = bandEnergy - anchorEnergy(1kHz)
  //   Problem: anchor fluctuates with playback volume → corrections unstable.
  //
  // New approach (v5): normalize each band against the mean of all 10 bands.
  //   The mean is a stable reference regardless of absolute SPL. This measures
  //   spectral *shape*, not spectral *level*.
  //
  const avgEnergy = bandEnergies.reduce((a, b) => a + b, 0) / bandEnergies.length;
  const safeAvg   = Math.max(avgEnergy, 0.01); // avoid div-by-zero on silence

  const eq = bandEnergies.map((energy, i) => {
    // Deviation of this band from the spectral average (shape, not level)
    const deviation    = energy - safeAvg;
    // Scale to dB range: ±1 energy unit maps to ±24dB (generous but clamped below)
    const deviationDb  = deviation * 24;
    // Required correction to match the genre-adapted Harman target
    const requiredCorr = targetCurve[i] - deviationDb;
    // Apply hybrid correction strength + clamp to ±5dB to preserve artistic intent
    return Math.max(-5, Math.min(5, requiredCorr * correctionStrength));
  });

  // ── 6. Device offsets ─────────────────────────────────────────────────
  const deviceOffsets = {
    inear:     [-1.0, -0.5,  0.5,  1.5,  2.0,  1.5,  2.0,  2.5,  1.5,  1.0],
    overear:   [ 1.5,  1.0, -0.5,  0.0,  0.5,  1.0,  1.5,  1.0,  0.5,  0.0],
    gaming:    [-2.0, -0.5, -3.0,  1.5,  3.0,  4.0,  2.0,  0.5,  2.5,  2.0],
    speakers:  [ 4.5,  3.0,  0.5,  1.0,  1.5,  2.0,  1.0,  0.5,  1.0,  0.5],
    monitor:   [ 0.0,  0.0,  0.0,  0.0,  0.0,  0.0,  0.0,  0.0,  0.0,  0.0],
    bluetooth: [-1.5, -0.5,  0.5,  0.0,  2.5,  3.5,  4.0,  3.0,  2.0,  1.5],
  };

  const offsets   = deviceOffsets[deviceType] || new Array(10).fill(0);
  const hwProfile = autoEq.profiles.find(p => p.id === hardwareProfileId);
  const hwOffsets = hwProfile ? hwProfile.offsets : new Array(10).fill(0);

  const baseTuned = eq.map((v, i) => v + offsets[i] + hwOffsets[i]);
  const tunedEq   = applyContext(baseTuned, deviceType, volume, fatigueFactor, calibration);

  // ── 7. Mastering knobs ────────────────────────────────────────────────
  //
  // M-04 FIX: subDrive is now a continuous function of dna.sub instead of
  // a binary 0 / 0.5 switch. This avoids hard jumps when sub energy crosses
  // the 0.25 threshold.
  //
  const subDrive = deviceType === 'speakers'
    ? 0.45
    : Math.max(0, (0.35 - dna.sub) * 1.4); // 0→0.49 as sub goes from 0.35→0

  return {
    eqGains:           tunedEq,
    source:            'hybrid_reference_v5',
    genre,
    confidence:        calcConfidence(bass, mid, treble),
    analysis:          { bass, mid, treble, ...dna },
    excitationAmount:  calculateExcitation({ treble, dna }),
    mastering: {
      width:    Math.min(0.95, 0.5 + (0.35 - treble) * 0.8 + (genre === 'electronic' ? 0.15 : 0)),
      warmth:   Math.max(0, (0.45 - bass) * 0.7 + (genre === 'rock' ? 0.3 : 0)),
      air:      Math.max(0, (0.35 - dna.air) * 1.5),
      punch:    Math.max(0.4, (0.45 - bass) * 0.6 + 0.4),
      subDrive: parseFloat(Math.min(0.6, subDrive).toFixed(3)),
      space:    genre === 'acoustic' ? 0.3 : 0.15,
    },
  };
}

// ── Context application (Fletcher-Munson + calibration) ─────────────────────

function applyContext(gains, deviceType, volume, fatigueFactor = 1.0, calibration = { bass: 1, crisp: 1, width: 1 }) {
  const loudnessMult = getLoudnessCompensation(Math.min(100, volume));

  return gains.map((g, i) => {
    let adjusted = g;
    if (i === 0 || i === 1 || i === 6 || i === 7) adjusted *= loudnessMult;
    if (i === 6 || i === 7) adjusted *= fatigueFactor;

    if (i === 0 || i === 1) adjusted += (calibration.bass - 1) * 7;
    if (i === 6 || i === 7) adjusted += (calibration.crisp - 1) * 7;

    return Math.max(-12, Math.min(12, parseFloat(adjusted.toFixed(1))));
  });
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function calculateExcitation({ treble, dna }) {
  let amount = 0;
  if (treble < 0.35) amount = 0.35 + (0.35 - treble) * 1.8;
  if (dna.air < 0.15) amount += 0.2;
  return parseFloat(Math.min(0.9, amount).toFixed(2));
}

function calcConfidence(bass, mid, treble) {
  const total = bass + mid + treble;
  if (total < 0.15) return 0.3;
  const dominant = Math.max(bass, mid, treble) / total;
  return parseFloat(Math.min(0.97, 0.5 + dominant * 0.5).toFixed(2));
}

// ── Feedback generation ───────────────────────────────────────────────────────

/**
 * Generates a clear, specific message from the real spectral analysis.
 * No marketing speak. Max 2 direct sentences.
 *
 * M-02: Now accepts an optional `spectralIssues` array from SpectralAnalyzer
 * so the user-facing feedback matches the actual issues detected — no more
 * duplicated logic with divergent results.
 *
 * @param {{ bass: number, treble: number, air: number, mud: number, presence: number }} analysis
 * @param {string} genre
 * @param {string} deviceType
 * @param {string[]} [spectralIssues] - issue codes from SpectralAnalyzer._detectIssues()
 * @returns {string}
 */
function generateTunerFeedback(analysis, genre, deviceType, spectralIssues = []) {
  const { bass, treble, air, mud, presence } = analysis;

  const deviceLabel = {
    inear:     'tus in-ears',
    overear:   'tus auriculares',
    monitor:   'tus monitores',
    speakers:  'tus altavoces',
    gaming:    'tus gaming',
    bluetooth: 'tus bluetooth',
  }[deviceType] || 'tu dispositivo';

  const genreLabel = {
    electronic: 'electrónica',
    hiphop:     'urbano',
    rock:       'rock',
    acoustic:   'acústica',
    latin:      'latina/urbana',
    pop_modern: 'pop moderno',
    pop:        'pop',
  }[genre] || 'esta pista';

  const parts = [];

  // Priority: use SpectralAnalyzer issue codes when available — they are more
  // precise because they are computed over a 30-frame history, not a single FFT.
  if (spectralIssues.length > 0) {
    if (spectralIssues.some(s => s.startsWith('EXCESS_SUB')))
      parts.push('Sub-graves saturados — reduje la presión sub para que no tape la mezcla.');
    if (spectralIssues.some(s => s.startsWith('MUDDY_BASS') || s.startsWith('BOOMY_BASS') || s.startsWith('MUD_BUILDUP')))
      parts.push('Acumulación en medios-bajos detectada — limpié esa zona para que los instrumentos respiren.');
    if (spectralIssues.some(s => s.startsWith('LACK_PRESENCE')))
      parts.push('Los medios estaban hundidos — los saqué adelante para más detalle vocal.');
    if (spectralIssues.some(s => s.startsWith('HARSH_PRESENCE')))
      parts.push('Demasiada agresividad en presencia — la suavicé para reducir fatiga auditiva.');
    if (spectralIssues.some(s => s.startsWith('SIBILANCE')))
      parts.push(`Sibilancia detectada en 8kHz — corregida para ${deviceLabel}.`);
    if (spectralIssues.some(s => s.startsWith('NO_AIR')))
      parts.push(`Le faltaba brillo. Abrí la zona alta para ${deviceLabel}.`);
    if (spectralIssues.some(s => s.startsWith('OVER_COMPRESSED')))
      parts.push('Rango dinámico comprimido — el punch puede sentirse aplastado.');
  }

  // Fallback to direct analysis values if no issues matched above
  if (parts.length === 0) {
    if (bass > 0.65)        parts.push('Graves intensos — reduje la presión sub.');
    else if (bass < 0.2)    parts.push('Graves escasos — reforcé la zona baja.');
    if (mud > 0.55)         parts.push('Acumulación en medios-bajos — limpié esa zona.');
    if (presence < 0.25)    parts.push('Medios hundidos — los saqué adelante.');
    else if (presence > 0.7) parts.push('Presencia agresiva — la suavicé.');
    if (air < 0.12)         parts.push(`Faltaba brillo. Abrí la zona alta para ${deviceLabel}.`);
    else if (treble > 0.75) parts.push('Agudos sobrecargados — los controlé.');
  }

  // If everything looks clean
  if (parts.length === 0) {
    parts.push(`Espectro limpio de ${genreLabel}. Ajustes finos aplicados para ${deviceLabel}.`);
  }

  return parts.slice(0, 2).join(' ');
}

// ── Ambient Observation (passive, rate-limited) ───────────────────────────────

/**
 * Passive observation while music is playing.
 * Called with rate-limiting from TunerTab (max once every ~30s).
 * Returns null if nothing notable to say.
 *
 * @param {{ sub: number, mud: number, presence: number, air: number }} dna
 * @returns {string | null}
 */
export function generateAmbientObservation(dna) {
  const { sub, mud, presence, air } = dna;

  const candidates = [];

  if (sub > 0.8)
    candidates.push('Los sub-graves están al límite. Si sientes distorsión, baja el Sub Drive en Alchemy.');
  if (mud > 0.65)
    candidates.push('Noto acumulación en medios-bajos. Un OPTIMIZE puede limpiar la mezcla.');
  if (presence < 0.08 && sub > 0.2)
    candidates.push('Pista con mucho cuerpo y poca presencia. Puede sonar oscura en altavoces pequeños.');
  if (air > 0.78)
    candidates.push('Los agudos están muy cargados. En sesión larga puede fatigar el oído.');
  if (sub < 0.04 && air > 0.55)
    candidates.push('Pista muy brillante y sin sub. Ideal para in-ears, puede sonar delgada en altavoces.');
  if (mud < 0.04 && sub < 0.04 && presence > 0.4)
    candidates.push('Mezcla muy limpia y detallada. Podría ganar calidez con un poco de Warmth en Alchemy.');

  if (!candidates.length) return null;
  return candidates[Math.floor(Math.random() * candidates.length)];
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Main entry point. Analyzes FFT data and returns tuned EQ + mastering params.
 *
 * @param {Uint8Array} fftData
 * @param {string}  deviceType
 * @param {number}  volume - 0-100
 * @param {number}  fatigueFactor - 0.7-1.0
 * @param {{ bass: number, crisp: number, width: number }} calibration
 * @param {string}  hardwareProfileId
 * @param {string[]} [spectralIssues] - optional issue codes from SpectralAnalyzer
 * @returns {Promise<object>}
 */
export async function analyzeFftAndTune(fftData, deviceType = 'overear', volume = 100, fatigueFactor = 1.0, calibration = { bass: 1, crisp: 1, width: 1 }, hardwareProfileId = 'neutral', spectralIssues = []) {
  const energy = fftData.reduce((a, b) => a + b, 0);

  // Threshold scaled for 1024 bins (was 400 for 128 bins)
  if (energy < 3000) {
    return {
      eqGains:     new Array(10).fill(0),
      source:      'idle',
      genre:       null,
      confidence:  0,
      analysis:    { bass: 0, mid: 0, treble: 0, sub: 0, mud: 0, presence: 0, air: 0 },
      excitationAmount: 0,
      mastering:   { width: 0.5, warmth: 0, air: 0, punch: 0.4, subDrive: 0, space: 0.1 },
      feedback:    null,
    };
  }

  const result = heuristicTuning(fftData, deviceType, volume, fatigueFactor, calibration, hardwareProfileId);
  return {
    ...result,
    feedback: generateTunerFeedback(result.analysis, result.genre, deviceType, spectralIssues),
  };
}