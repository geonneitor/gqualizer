/**
 * sonicMemory.js — Local-only persistence for song mastering profiles.
 *
 * Privacy: Everything stays in localStorage. Nothing leaves the device.
 * Users can opt-in to share their EQ/mastering preferences (without filenames
 * or audio data) via the userProfile sharing toggle in the TUNER tab.
 */

const STORAGE_KEY = 'gqualize-memory-v2';

export const getSongFingerprint = (fileName, duration) => {
  return `${fileName}_${Math.round(duration)}`;
};

export const saveSongProfile = (fingerprint, profile) => {
  try {
    const memory = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    memory[fingerprint] = {
      ...(memory[fingerprint] || {}),
      ...profile,
      updatedAt: Date.now(),
    };

    // Limit memory: keep the most recent 200 songs
    const keys = Object.keys(memory);
    if (keys.length > 200) {
      const oldestKey = keys.sort((a, b) => memory[a].updatedAt - memory[b].updatedAt)[0];
      delete memory[oldestKey];
    }

    localStorage.setItem(STORAGE_KEY, JSON.stringify(memory));
  } catch (e) {
    console.error('SonicMemory save error:', e);
  }
};

export const getSongProfile = (fingerprint) => {
  try {
    const memory = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return memory[fingerprint] || null;
  } catch (e) {
    return null;
  }
};

/**
 * Fletcher-Munson loudness compensation.
 * At low volumes, the human ear needs more bass and treble to perceive "flat" sound.
 *
 * @param {number} volume - 0 to 100
 * @returns {number} multiplier (1.0 = no change, 1.5 = +50% on extremes)
 */
export const getLoudnessCompensation = (volume) => {
  if (volume >= 80) return 1.0;
  if (volume <= 20) return 1.5;
  return 1.0 + (0.5 * (80 - volume) / 60);
};

/**
 * Listening fatigue factor.
 * After 1 hour, gradually reduces treble aggression to protect hearing.
 *
 * @param {number} sessionSeconds - Time listened in current session
 * @returns {number} 0.7-1.0 (1.0 = no fatigue)
 */
export const calculateFatigueFactor = (sessionSeconds) => {
  const hour = 3600;
  if (sessionSeconds < hour) return 1.0;
  const fatigue = Math.min(0.3, (sessionSeconds - hour) / (2 * hour));
  return 1.0 - fatigue;
};
