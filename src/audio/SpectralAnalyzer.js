/**
 * SpectralAnalyzer.js
 * Processes Uint8Array from AnalyserNode into a structured spectral profile.
 */

const BIN_HZ = 44100 / 2048; // ∼21.5 Hz por bin (fftSize=2048 → 1024 bins)

// Bin ranges calculados como: binStart = Math.floor(freqHz / BIN_HZ)
// Con fftSize=2048 y sampleRate≈44100 Hz → BIN_HZ≈21.5 Hz/bin
// Ahora cada banda tiene rango propio (antes SUB y DEEP_BASS comparten el mismo bin 0-1).
const EQ_BANDS = [
  { id: 0, label: 'SUB',        freq: 31,    binStart: 0,   binEnd: 3    }, // 0–64 Hz
  { id: 1, label: 'DEEP_BASS',  freq: 62,    binStart: 3,   binEnd: 6    }, // 64–129 Hz
  { id: 2, label: 'BASS',       freq: 125,   binStart: 6,   binEnd: 11   }, // 129–236 Hz
  { id: 3, label: 'LO_MID',     freq: 250,   binStart: 11,  binEnd: 22   }, // 236–473 Hz
  { id: 4, label: 'MID',        freq: 500,   binStart: 22,  binEnd: 47   }, // 473–≈1 kHz
  { id: 5, label: 'HI_MID',     freq: 1000,  binStart: 47,  binEnd: 93   }, // 1–2 kHz
  { id: 6, label: 'PRESENCE',   freq: 2000,  binStart: 93,  binEnd: 186  }, // 2–4 kHz
  { id: 7, label: 'BRILLIANCE', freq: 4000,  binStart: 186, binEnd: 372  }, // 4–8 kHz
  { id: 8, label: 'AIR',        freq: 8000,  binStart: 372, binEnd: 744  }, // 8–16 kHz
  { id: 9, label: 'ULTRA_AIR',  freq: 16000, binStart: 744, binEnd: 1024 }, // 16–22 kHz
];

// Fletcher-Munson Weights (Equal Loudness Contour approximation)
const FLETCHER_MUNSON_WEIGHTS = [
  0.35,  // 31Hz
  0.55,  // 62Hz
  0.70,  // 125Hz
  0.85,  // 250Hz
  0.95,  // 500Hz
  1.00,  // 1kHz
  0.98,  // 2kHz
  0.90,  // 4kHz
  0.82,  // 8kHz
  0.55,  // 16kHz
];

// Device target profiles (inverses to compensate device responses)
const DEVICE_CORRECTIONS = {
  inear: [
    +2, +1.5, +1, -0.5, -1, 0, +1, +2, +1.5, +0.5
  ],
  overear: [
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0
  ],
  monitor: [
    -1, -0.5, 0, +0.5, +1, 0, -0.5, -1, -0.5, 0
  ],
};

export class SpectralAnalyzer {
  constructor() {
    this._historySize = 30; // 30 frames (≈ 0.5s @ 60fps)
    this._history = Array.from({ length: 10 }, () => new Float32Array(this._historySize));
    this._historyIdx = 0;
    this._peakHold = new Float32Array(10);
    this._peakDecay = 0.995;
  }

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
      
      if (corrected > this._peakHold[i]) {
        this._peakHold[i] = corrected;
      } else {
        this._peakHold[i] *= this._peakDecay;
      }
      
      this._history[i][this._historyIdx] = corrected;
      const avgEnergy = this._history[i].reduce((a, b) => a + b, 0) / this._historySize;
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
        correctionTarget: corrections[i],
      });

      totalEnergy   += corrected;
      totalWeighted += weighted;
      peakEnergy     = Math.max(peakEnergy, corrected);
    }
    
    this._historyIdx = (this._historyIdx + 1) % this._historySize;
    const lufs = totalWeighted / 10;
    const avgEnergy = totalEnergy / 10;
    const dynamicRange = Math.min(1, peakEnergy > 0.01 ? avgEnergy / peakEnergy : 1);

    const issues = this._detectIssues(bands, dynamicRange);
    const strengths = this._detectStrengths(bands, dynamicRange);
    const overallScore = this._calculateScore(bands, dynamicRange, issues);

    return { bands, lufs, dynamicRange, issues, strengths, overallScore };
  }

  _detectIssues(bands, dynamicRange) {
    const issues = [];
    
    if (bands[0].avgEnergy > 0.7)  issues.push('EXCESS_SUB: Sub-bass saturado. Riesgo de boominess.');
    if (bands[1].avgEnergy > 0.75) issues.push('MUDDY_BASS: Exceso de 62Hz. Mix puede sonar turbio.');
    if (bands[2].avgEnergy > 0.8)  issues.push('BOOMY_BASS: 125Hz excesivo. Cortar 2–4dB.');
    if (bands[3].avgEnergy > 0.7)  issues.push('MUD_BUILDUP: 250Hz saturado. Zona de fango acústico.');
    if (bands[5].avgEnergy < 0.15) issues.push('LACK_PRESENCE: Midrange débil. Mix suena apagado/lejano.');
    if (bands[6].avgEnergy > 0.8)  issues.push('HARSH_PRESENCE: 2kHz agresivo. Fatiga auditiva inminente.');
    if (bands[8].avgEnergy > 0.85) issues.push('SIBILANCE: Exceso de 8kHz. Sibilancia estridente.');
    if (bands[9].avgEnergy < 0.1)  issues.push('NO_AIR: Sin brillo de aire (16kHz). Mix oscuro.');
    if (dynamicRange < 0.15)       issues.push('OVER_COMPRESSED: Rango dinámico severamente comprimido.');
    if (bands.some(b => b.clipping)) issues.push('CLIPPING_RISK: Una o más bandas en umbral de saturación.');
    
    return issues;
  }

  _detectStrengths(bands, dynamicRange) {
    const strengths = [];
    const bassBalance = Math.abs(bands[1].avgEnergy - bands[2].avgEnergy);
    if (bassBalance < 0.1)       strengths.push('BALANCED_BASS: Graves bien equilibrados.');
    if (bands[5].avgEnergy > 0.3 && bands[5].avgEnergy < 0.6) strengths.push('GOOD_PRESENCE: Rango medio definido.');
    if (bands[8].avgEnergy > 0.1 && bands[8].avgEnergy < 0.6) strengths.push('GOOD_AIR: Brillo y aire controlado.');
    if (dynamicRange > 0.4)      strengths.push('DYNAMIC_HEADROOM: Headroom saludable.');
    
    return strengths;
  }

  _calculateScore(bands, dynamicRange, issues) {
    let score = 100;
    score -= issues.length * 8;
    score -= (1 - dynamicRange) * 20;
    score += bands[5].avgEnergy * 15;
    return Math.round(Math.min(100, Math.max(0, score)));
  }

  reset() {
    this._history = Array.from({ length: 10 }, () => new Float32Array(this._historySize));
    this._historyIdx = 0;
    this._peakHold.fill(0);
  }
}
