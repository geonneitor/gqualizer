/**
 * aiTuner.js — v4.0 (Zero-Fatigue Heuristic Edition)
 *
 * Heuristic mastering engine. Replaces the simpler MasteringAgent heuristics
 * with genre-aware + device-aware + fatigue-aware + AutoEq-aware tuning.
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

function detectGenre(analysis) {
  const { bass, mid, treble } = analysis;
  if (bass > 0.6 && treble > 0.45) return 'electronic';
  if (bass > 0.6 && mid < 0.35)   return 'hiphop';
  if (mid > 0.55 && treble > 0.4) return 'rock';
  if (mid > 0.4 && treble > 0.3 && bass < 0.35) return 'acoustic';
  return 'pop';
}

function calculateMasteringDNA(fftData) {
  // Con fftSize=2048 y 1024 bins (~21.5 Hz/bin @ 44100 Hz)
  const sub      = fftData.slice(0,  5).reduce((a, b) => a + b, 0)    / (5   * 255); // ~0-107 Hz
  const mud      = fftData.slice(5, 24).reduce((a, b) => a + b, 0)    / (19  * 255); // ~107-516 Hz
  const presence = fftData.slice(47, 186).reduce((a, b) => a + b, 0)  / (139 * 255); // ~1-4 kHz
  const air      = fftData.slice(372, 1024).reduce((a, b) => a + b, 0)/ (652 * 255); // ~8-22 kHz
  return { sub, mud, presence, air };
}

function heuristicTuning(fftData, deviceType, volume, fatigueFactor = 1.0, calibration = { bass: 1, crisp: 1, width: 1 }, hardwareProfileId = 'neutral') {
  // Rangos generales para detección de género
  const bass   = fftData.slice(0,   28).reduce((a, b) => a + b, 0) / (28  * 255); 
  const mid    = fftData.slice(28, 280).reduce((a, b) => a + b, 0) / (252 * 255); 
  const treble = fftData.slice(280, 1024).reduce((a, b) => a + b, 0)/ (744 * 255); 

  const dna = calculateMasteringDNA(fftData);
  const genre = detectGenre({ bass, mid, treble });

  // 1. Mapear FFT a las 10 Bandas de EQ (1024 bins, ~21.5 Hz/bin @ 44100 Hz)
  const getBandEnergy = (startBin, endBin) => {
    let sum = 0;
    for (let i = startBin; i <= endBin; i++) sum += fftData[i];
    return sum / ((endBin - startBin + 1) * 255);
  };

  const bandEnergies = [
    getBandEnergy(1, 2),     // 31 Hz (bins 1-2)
    getBandEnergy(2, 4),     // 62 Hz (bins 2-4)
    getBandEnergy(4, 8),     // 125 Hz (bins 4-8)
    getBandEnergy(9, 17),    // 250 Hz (bins 9-17)
    getBandEnergy(18, 35),   // 500 Hz (bins 18-35)
    getBandEnergy(36, 70),   // 1 kHz (bins 36-70)
    getBandEnergy(71, 140),  // 2 kHz (bins 71-140)
    getBandEnergy(141, 280), // 4 kHz (bins 141-280)
    getBandEnergy(281, 560), // 8 kHz (bins 281-560)
    getBandEnergy(561, 1023) // 16 kHz (bins 561-1023)
  ];

  // 2. Referencias de la Industria (Harman Target Curve Aproximada)
  // [31, 62, 125, 250, 500, 1k, 2k, 4k, 8k, 16k]
  const HARMAN_TARGET = [4.0, 3.0, 1.0, -1.0, -0.5, 0.0, 2.0, 3.0, 1.5, 0.0];
  
  // 3. Mezcla Híbrida: Adaptar la Curva Target al Género (Respetando la intención artística original)
  let targetCurve = HARMAN_TARGET;
  let correctionStrength = 0.5; // Corrección promedio suave por defecto

  if (genre === 'acoustic') {
    // Acústico: 70% Plano (Estricto), 30% Harman. Menos fuerza para no colorear vocales.
    targetCurve = HARMAN_TARGET.map(v => v * 0.3);
    correctionStrength = 0.35; 
  } else if (genre === 'electronic') {
    // Electrónica: 100% Harman para maximizar impacto de graves y agudos (Hi-Fi)
    targetCurve = HARMAN_TARGET;
    correctionStrength = 0.7; 
  } else if (genre === 'rock') {
    // Rock: Harman pero sin el "scoop" en medios bajos, para no hundir las guitarras
    targetCurve = HARMAN_TARGET.map((v, i) => (i === 3 || i === 4) ? 0 : v);
    correctionStrength = 0.5;
  } else if (genre === 'hiphop') {
    // Urbano: Target de graves ligeramente más alto que Harman
    targetCurve = HARMAN_TARGET.map((v, i) => (i === 0 || i === 1) ? v + 1.5 : v);
    correctionStrength = 0.6;
  }

  // 4. Calcular el Delta (Firma de la Pista vs Referencia de la Industria)
  const anchorEnergy = bandEnergies[5] || 0.01; // Usar 1kHz como punto de anclaje (0dB)

  const eq = bandEnergies.map((energy, i) => {
    // Cuánta desviación natural tiene la canción respecto a sus medios (0-1)
    const deviation = energy - anchorEnergy;
    // Escalar la desviación lineal a dB (Aprox 24dB de rango dinámico útil)
    const deviationDb = deviation * 24; 
    
    // Lo que necesitaríamos sumar/restar para que la canción sea idéntica al Target
    const requiredCorrection = targetCurve[i] - deviationDb;

    // Aplicar la fuerza de corrección híbrida (Promedio entre canción original e Industria)
    let appliedCorrection = requiredCorrection * correctionStrength;

    // Limitar la máxima corrección a ±5dB para que ninguna canción se "descomponga"
    return Math.max(-5, Math.min(5, appliedCorrection));
  });

  const deviceOffsets = {
    inear:     [-1.0, -0.5,  0.5,  1.5,  2.0,  1.5,  2.0,  2.5,  1.5,  1.0],
    overear:   [ 1.5,  1.0, -0.5,  0.0,  0.5,  1.0,  1.5,  1.0,  0.5,  0.0],
    gaming:    [-2.0, -0.5, -3.0,  1.5,  3.0,  4.0,  2.0,  0.5,  2.5,  2.0],
    speakers:  [ 4.5,  3.0,  0.5,  1.0,  1.5,  2.0,  1.0,  0.5,  1.0,  0.5],
    monitor:   [ 0.0,  0.0,  0.0,  0.0,  0.0,  0.0,  0.0,  0.0,  0.0,  0.0],
    bluetooth: [-1.5, -0.5,  0.5,  0.0,  2.5,  3.5,  4.0,  3.0,  2.0,  1.5],
  };

  const offsets = deviceOffsets[deviceType] || new Array(10).fill(0);

  const hwProfile  = autoEq.profiles.find(p => p.id === hardwareProfileId);
  const hwOffsets  = hwProfile ? hwProfile.offsets : new Array(10).fill(0);

  const baseTuned = eq.map((v, i) => v + offsets[i] + hwOffsets[i]);
  const tunedEq   = applyContext(baseTuned, deviceType, volume, fatigueFactor, calibration);

  return {
    eqGains:           tunedEq,
    source:            'hybrid_reference_v5',
    genre,
    confidence:        calcConfidence(bass, mid, treble),
    analysis:          { bass, mid, treble, ...dna },
    excitationAmount:  calculateExcitation({ bass, mid, treble, dna }),
    mastering: {
      width:    Math.min(0.95, 0.5 + (0.35 - treble) * 0.8 + (genre === 'electronic' ? 0.15 : 0)),
      warmth:   Math.max(0, (0.45 - bass) * 0.7 + (genre === 'rock' ? 0.3 : 0)),
      air:      Math.max(0, (0.35 - dna.air) * 1.5),
      punch:    Math.max(0.4, (0.45 - bass) * 0.6 + 0.4),
      subDrive: deviceType === 'speakers' ? 0.45 : (dna.sub < 0.25 ? 0.5 : 0),
      space:    genre === 'acoustic' ? 0.3 : 0.15,
    },
  };
}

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

function calculateExcitation(analysis) {
  const { treble, dna } = analysis;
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

/**
 * Genera un mensaje claro y específico basado en el análisis espectral real.
 * Sin jerga de marketing. Máximo 2 oraciones directas.
 */
function generateTunerFeedback(analysis, genre, deviceType) {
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
    pop:        'pop',
  }[genre] || 'esta pista';

  const parts = [];

  // Problema más prominente primero
  if (bass > 0.65)       parts.push(`Graves intensos detectados — reduje la presión sub para que no tape la mezcla.`);
  else if (bass < 0.2)   parts.push(`Los graves estaban muy escasos. Los reforcé para darle cuerpo.`);

  if (mud > 0.55)        parts.push(`Había acumulación en medios-bajos — limpié esa zona para que los instrumentos respiren.`);

  if (presence < 0.25)   parts.push(`Los medios estaban hundidos. Los saqué adelante para más detalle vocal.`);
  else if (presence > 0.7) parts.push(`Demasiada agresividad en presencia — la suavicé para reducir fatiga.`);

  if (air < 0.12)        parts.push(`Le faltaba brillo. Abrí la zona alta para ${deviceLabel}.`);
  else if (treble > 0.75) parts.push(`Los agudos estaban sobrecargados — los controlé para cuidar tu escucha.`);

  // Si todo está bien, mensaje neutro específico
  if (parts.length === 0) {
    parts.push(`Espectro limpio de ${genreLabel}. Ajustes finos aplicados para ${deviceLabel}.`);
  }

  return parts.slice(0, 2).join(' ');
}

/**
 * Observación pasiva mientras suena música.
 * Se llama con rate-limiting desde TunerTab (máx 1 cada ~30s).
 * Retorna null si no hay nada notable que decir.
 *
 * @param {{ sub: number, mud: number, presence: number, air: number }} dna
 * @returns {string | null}
 */
export function generateAmbientObservation(dna) {
  const { sub, mud, presence, air } = dna;

  // Solo hablar cuando hay algo concreto que notar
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

export async function analyzeFftAndTune(fftData, deviceType = 'overear', volume = 100, fatigueFactor = 1.0, calibration = { bass: 1, crisp: 1, width: 1 }, hardwareProfileId = 'neutral') {
  const energy = fftData.reduce((a, b) => a + b, 0);

  // Umbral escalado para 1024 bins (era 400 para 128 bins → ~3% del máximo 1024*255=261120)
  if (energy < 3000) {
    return {
      eqGains: new Array(10).fill(0),
      source: 'idle',
      genre: null,
      confidence: 0,
      analysis: { bass: 0, mid: 0, treble: 0, sub: 0, mud: 0, presence: 0, air: 0 },
      excitationAmount: 0,
      mastering: { width: 0.5, warmth: 0, air: 0, punch: 0.4, subDrive: 0, space: 0.1 },
      feedback: null,
    };
  }

  const result = heuristicTuning(fftData, deviceType, volume, fatigueFactor, calibration, hardwareProfileId);
  return {
    ...result,
    feedback: generateTunerFeedback(result.analysis, result.genre, deviceType),
  };
}