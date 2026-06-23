/**
 * deviceProfiler.js — Hardware & Environment Analysis
 *
 * Detects the host device's capabilities so the rest of the app can adapt:
 *   - Low-end phones get a lighter visualizer (fewer particles, lower DPR)
 *   - Battery < 20% triggers eco mode
 *   - Slow connections throttle prefetched assets
 *
 * Privacy: All detection happens in-browser. Nothing is sent anywhere.
 */

const LOW_END_BATTERY_THRESHOLD = 0.2;

/**
 * Probes the current device.
 * @returns {Promise<{
 *   cores: number,
 *   memory: number,
 *   connection: string,
 *   isLowEnd: boolean,
 *   battery: { level: number, charging: boolean } | null,
 *   platform: string,
 *   vendor: string,
 * }>}
 */
export const getDeviceProfile = async () => {
  const profile = {
    cores: navigator.hardwareConcurrency || 4,
    memory: navigator.deviceMemory || 4, // GB
    connection: 'unknown',
    isLowEnd: false,
    battery: null,
    platform: navigator.platform,
    vendor: navigator.vendor,
  };

  // Connection analysis
  if (navigator.connection) {
    profile.connection = navigator.connection.effectiveType;
    if (['slow-2g', '2g', '3g'].includes(profile.connection)) {
      profile.isLowEnd = true;
    }
  }

  // Memory / CPU thresholds
  if (profile.cores <= 2 || profile.memory <= 2) {
    profile.isLowEnd = true;
  }

  // Battery status — opted out gracefully when the API is unavailable
  // (Safari and Firefox don't ship navigator.getBattery as of 2026).
  if (navigator.getBattery) {
    try {
      const b = await navigator.getBattery();
      profile.battery = { level: b.level, charging: b.charging };
      if (b.level < LOW_END_BATTERY_THRESHOLD && !b.charging) {
        profile.isLowEnd = true;
      }
    } catch (e) {
      // Battery API is best-effort; absence is not an error.
    }
  }

  return profile;
};

/**
 * Returns a coarse capability score (10-100) the app uses to tune quality
 * settings. 100 = desktop flagship, 10 = ancient phone on 2G.
 */
export const getCapabilityScore = (profile) => {
  let score = 50;
  score += profile.cores * 5;
  score += profile.memory * 5;
  if (profile.connection === '4g') score += 20;
  if (profile.isLowEnd) score -= 30;
  return Math.max(10, Math.min(100, score));
};

/**
 * Returns quality settings tuned for the current device. Higher capability
 * means more visual fidelity; low-end devices get a leaner experience.
 */
export const getQualityPreset = (profile) => {
  if (profile.isLowEnd) {
    return {
      dpr: 1.0,
      particleCount: 0.4,           // 40% of base
      bloomEnabled: false,
      skyLayersEnabled: false,      // disable 3D layer stack on weak devices
      thermalQuality: 'low',
    };
  }
  if (profile.cores >= 8 && profile.memory >= 8) {
    return {
      dpr: 1.5,
      particleCount: 1.0,
      bloomEnabled: true,
      skyLayersEnabled: true,
      thermalQuality: 'high',
    };
  }
  return {
    dpr: 1.0,
    particleCount: 0.8,
    bloomEnabled: true,
    skyLayersEnabled: true,
    thermalQuality: 'medium',
  };
};
