/**
 * MasteringAgent.js
 * Bridges SpectralAnalyzer + aiTuner (heuristic) + sonicMemory (persistence)
 * to produce a single recommendation consumed by the TUNER tab.
 */
import { SpectralAnalyzer } from './SpectralAnalyzer';
import { getAudioEngineInstance } from './AudioEngine';
import { analyzeFftAndTune } from './aiTuner';
import { getSongFingerprint, saveSongProfile } from './sonicMemory';
import { saveMasteringProfile } from './vaultStorage';

export class MasteringAgent {
  constructor() {
    this.analyzer = new SpectralAnalyzer();
    this.mode = 'idle';
    this._rafId = null;
    this._snapshotBuffer = [];
    this._autoApply = false;
  }

  startRealtime(store, autoApply = false) {
    if (this.mode === 'realtime') return;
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
          const newGains = state.eqGains.map((g, i) =>
            Math.min(12, Math.max(-12, g + delta.gains[i] * 0.04))
          );
          store.getState().setEQGains(newGains);
          newGains.forEach((gain, i) => engine.setEQGain(i, gain));
        }
      }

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
   * 3-second deep analysis. Returns a recommendation ready for the TUNER tab.
   * Uses the heuristic aiTuner + SpectralAnalyzer to produce:
   *   - quality (0-100)
   *   - issues (topological problems)
   *   - eqCorrections (10-band dB offsets to apply)
   *   - masteringCorrections (6 mastering knobs)
   *   - summary (natural-language narrative)
   *   - confidence, genre
   */
  async generateSnapshot(store) {
    const engine = getAudioEngineInstance();
    const state = store.getState();

    this._snapshotBuffer = [];
    const DURATION_MS = 3000;
    const SAMPLE_INTERVAL = 100;

    store.getState().setTunerFeedback('📡 Capturando espectro... 0%');

    return new Promise((resolve) => {
      let elapsed = 0;
      const interval = setInterval(async () => {
        const { freq } = engine.getAnalyserData();
        if (freq?.length) {
          const profile = this.analyzer.analyze(freq, state.deviceType);
          this._snapshotBuffer.push(profile);
        }

        elapsed += SAMPLE_INTERVAL;
        const pct = Math.round((elapsed / DURATION_MS) * 100);
        store.getState().setTunerFeedback(`📡 Analizando espectro... ${pct}%`);

        if (elapsed >= DURATION_MS) {
          clearInterval(interval);

          // P-03 FIX: if no spectrum was captured (e.g. music paused mid-analysis),
          // resolve with null immediately so callers can reset their UI state.
          if (!this._snapshotBuffer.length) {
            store.getState().setTunerFeedback('⚠ Sin señal de audio. Reproduce un track e inténtalo de nuevo.');
            store.getState().setTunerState('idle');
            resolve(null);
            return;
          }

          const recommendation = await this._buildSnapshotRecommendation(this._snapshotBuffer, state, engine, freq);
          store.getState().setTunerFeedback(`✅ Análisis completo. Score: ${recommendation.quality}/100`);

          // Persist the analysis. Two layers:
          //  - sonicMemory (localStorage) → quick-access summary, used by snapshot fast path.
          //  - vaultStorage (IndexedDB)  → full DNA + EQ + mastering snapshot, durable.
          if (state.currentFile && state.userProfile?.totalListeningMs !== undefined && state.tunerLearnFromUser) {
            const duration = state.duration || 0;
            const fp = getSongFingerprint(state.currentFile, duration);
            try {
              saveSongProfile(fp, {
                genre: recommendation.genre,
                quality: recommendation.quality,
                eqGains: recommendation.eqCorrections,
                mastering: recommendation.masteringCorrections,
                deviceType: state.deviceType,
              });
            } catch (e) {
              console.warn('SonicMemory: failed to save profile', e);
            }
            try {
              // Re-calculate avgBands for saving purpose if needed based on the logic in _buildSnapshotRecommendation
              const avgBands = Array.from({ length: 10 }, (_, i) => ({
                avgEnergy: this._snapshotBuffer.reduce((s, p) => s + p.bands[i].avgEnergy, 0) / this._snapshotBuffer.length,
              }));
              await saveMasteringProfile({
                fingerprint: fp,
                eqGains: recommendation.eqCorrections,
                mastering: recommendation.masteringCorrections,
                dna: {
                  sub:      avgBands[0].avgEnergy,
                  mud:      avgBands[3].avgEnergy,
                  presence: avgBands[5].avgEnergy,
                  air:      avgBands[8].avgEnergy,
                },
                genre: recommendation.genre,
                quality: recommendation.quality,
                deviceType: state.deviceType,
              });
            } catch (e) {
              // Vault is best-effort; localStorage cache still has the summary.
            }
          }

          // If learning is on, increment the genre counter
          if (state.tunerLearnFromUser && recommendation.genre) {
            store.getState().incrementGenreCount(recommendation.genre);
          }

          resolve(recommendation);
        }
      }, SAMPLE_INTERVAL);
    });
  }

  async _buildSnapshotRecommendation(snapshots, state, engine, lastFreq) {
    if (!snapshots.length) return null;

    // Average topological issues across the capture window
    const avgBands = Array.from({ length: 10 }, (_, i) => ({
      avgEnergy: snapshots.reduce((s, p) => s + p.bands[i].avgEnergy, 0) / snapshots.length,
      peak:      Math.max(...snapshots.map(p => p.bands[i].peak)),
    }));

    const issueCount = {};
    snapshots.forEach(p => p.issues.forEach(issue => {
      issueCount[issue] = (issueCount[issue] || 0) + 1;
    }));
    const persistentIssues = Object.entries(issueCount)
      .filter(([_, count]) => count / snapshots.length > 0.3)
      .map(([issue]) => issue);

    const avgQuality = Math.round(snapshots.reduce((s, p) => s + p.overallScore, 0) / snapshots.length);

    // Heuristic mastering tuning — aiTuner v5
    const fft = lastFreq || engine.getAnalyserData().freq;
    const volumePct = Math.round((state.volume || 0.8) * 100);
    // Fatigue factor: tracks listening session length to gently tame treble after the first hour.
    const listeningMs = state.userProfile?.totalListeningMs || 0;
    const fatigueFactor = Math.max(0.7, 1.0 - Math.min(0.3, (listeningMs - 3600000) / (2 * 3600000)));

    // M-02: pass SpectralAnalyzer issue codes so aiTuner feedback is coherent
    // with the actual 30-frame averaged analysis — no duplicated logic.
    const tuned = await analyzeFftAndTune(
      fft,
      state.deviceType,
      volumePct,
      fatigueFactor,
      { bass: 1, crisp: 1, width: 1 },
      'neutral',
      persistentIssues
    );

    // aiTuner returns absolute target gains; convert to relative corrections
    // by subtracting the current EQ state. This way, "Optimize" is additive
    // to whatever the user already has.
    const eqCorrections = tuned.eqGains.map((target, i) => {
      const current = state.eqGains[i] || 0;
      return parseFloat(Math.min(6, Math.max(-6, target - current)).toFixed(2));
    });

    return {
      type: 'snapshot',
      quality: avgQuality,
      genre: tuned.genre,
      issues: persistentIssues,
      eqCorrections,
      masteringCorrections: tuned.mastering,
      summary: tuned.feedback || `Mezcla analizada. Calidad: ${avgQuality}/100.`,
      confidence: tuned.confidence,
    };
  }

  _computeEQDelta(profile, currentGains) {
    const gains = new Array(10).fill(0);
    let hasChanges = false;

    profile.bands.forEach((band, i) => {
      const target = -band.avgEnergy * 3.5 + (1 - band.avgEnergy) * 1.5;
      const delta = target - currentGains[i];
      if (Math.abs(delta) > 0.08) {
        gains[i] = delta;
        hasChanges = true;
      }
    });

    return { gains, hasChanges };
  }
}

let agentInstance = null;
export function getMasteringAgentInstance() {
  if (!agentInstance) {
    agentInstance = new MasteringAgent();
  }
  return agentInstance;
}
