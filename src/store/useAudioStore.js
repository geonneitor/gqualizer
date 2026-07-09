import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { saveSetting, getSetting } from '../audio/vaultStorage';

const vaultStorageEngine = {
  getItem: async (name) => {
    const val = await getSetting(name);
    return val !== undefined ? JSON.parse(val) : null;
  },
  setItem: async (name, value) => {
    await saveSetting(name, JSON.stringify(value));
  },
  removeItem: async (name) => {
    // no-op, not needed for our use case
  }
};

export const useAudioStore = create(
  persist(
    (set) => ({
      // Playback State
      isPlaying: false,
      currentFile: '',
      duration: 0,
      volume: 0.8,
      deviceType: 'unknown', // 'unknown' | 'overear' | 'inear_bt' | 'studio' | 'speaker'
      isCalibrationModalOpen: false,

      // 10-Band EQ Gains (defaults to 0 dB)
      eqGains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],

      // Mastering Knobs (GQUALIZE alchemy)
      // Toned down aggressive defaults to avoid autotune/robot phase issues
      mastering: {
        width: 0.0,    // Center/Mono compatible default
        warmth: 0.0,
        air: 0.0,
        subDrive: 0.0,
        space: 0.05,
        punch: 0.2,
      },

      // Mastering DNA telemetry values (0.0 to 1.0)
      masteringDNA: {
        sub: 0.15,
        mud: 0.08,
        presence: 0.25,
        air: 0.12,
      },

      // TUNER feedback (was neuralFeedback)
      tunerFeedback: 'Esperando señal de audio...',
      tunerState: 'idle', // 'idle' | 'listening' | 'analyzing' | 'applying' | 'error'
      lastRecommendation: null,

      // Session heat — drives visual "temperature" of the UI
      globalTemperature: 0.0,

      // AI Orb Settings
      aiColor: 'var(--color-accent)',
      aiNotificationsMuted: false,

      // Zen Mode (immersive fullscreen)
      isZenMode: false,
      setZenMode: (val) => set({ isZenMode: val }),

      // TUNER learning: opt-in profile building (local-only, never sent without consent)
      tunerLearnFromUser: false,
      userProfile: {
        bassAdjustment: 0,      // learned from repeated bass slider movement
        presenceAdjustment: 0,  // learned from repeated presence slider movement
        preferredDevice: null,  // last device user picked
        totalSessions: 0,
        totalListeningMs: 0,
        genresDetected: {},     // { 'electronic': 5, 'rock': 2, ... }
      },

      // Sharing (opt-in, manual, never automatic)
      shareAnonymously: false,

      // Active visualizer theme ('thermal' | 'bio' | ...). See themeRegistry.js.
      // Session preference, not persisted in v1.
      activeVisualizer: 'thermal',
      voidSceneMode: 'nebula',

      // Setters
      setPlaying: (isPlaying) => set({ isPlaying }),
      setFile: (fileName, duration) => set({ currentFile: fileName, duration, isPlaying: true }),
      setVolume: (volume) => set({ volume }),
      setDeviceType: (deviceType) => set({ deviceType }),
      setCalibrationModalOpen: (isOpen) => set({ isCalibrationModalOpen: isOpen }),

      setTunerFeedback: (msg) => set({ tunerFeedback: msg }),
      setTunerState: (s) => set({ tunerState: s }),
      setLastRecommendation: (r) => set({ lastRecommendation: r }),

      setEQGain: (index, db) => set((state) => {
        const newGains = [...state.eqGains];
        newGains[index] = db;
        return { eqGains: newGains };
      }),

      setEQGains: (eqGains) => set({ eqGains }),
      resetEQGains: () => set({ eqGains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }),

      setMastering: (mastering) => set((state) => ({
        mastering: { ...state.mastering, ...mastering }
      })),

      setMasteringDNA: (dna) => set((state) => ({
        masteringDNA: { ...state.masteringDNA, ...dna }
      })),

      setGlobalTemperature: (temp) => set({ globalTemperature: temp }),

      setAiColor: (color) => set({ aiColor: color }),
      setAiNotificationsMuted: (muted) => set({ aiNotificationsMuted: muted }),

      setTunerLearnFromUser: (v) => set({ tunerLearnFromUser: v }),
      setShareAnonymously: (v) => set({ shareAnonymously: v }),

      setActiveVisualizer: (id) => set({ activeVisualizer: id }),
      setVoidSceneMode: (m) => set({ voidSceneMode: m }),

      updateUserProfile: (patch) => set((state) => ({
        userProfile: { ...state.userProfile, ...patch }
      })),

      incrementGenreCount: (genre) => set((state) => ({
        userProfile: {
          ...state.userProfile,
          genresDetected: {
            ...state.userProfile.genresDetected,
            [genre]: (state.userProfile.genresDetected[genre] || 0) + 1
          }
        }
      })),

      /**
       * Returns a sanitized, shareable profile snapshot for the user to copy.
       * NEVER includes filenames, paths, audio data, or identifying info.
       * Only EQ + mastering preferences + genre distribution.
       */
      getShareableProfile: () => {
        const state = useAudioStore.getState();
        return {
          app: 'GQUALIZE',
          version: '2.0',
          generatedAt: new Date().toISOString().split('T')[0],
          eqGains: state.eqGains,
          mastering: state.mastering,
          deviceType: state.deviceType,
          genresHeard: state.userProfile.genresDetected,
          // intentionally NO: currentFile, duration, listeningMs, anything identifying
        };
      },
    }),
    {
      name: 'gqualize-user-prefs-v1', // vaultStorage key
      storage: vaultStorageEngine,
      // Persist user preferences and long-term session state
      partialize: (state) => ({
        deviceType:           state.deviceType,
        tunerLearnFromUser:   state.tunerLearnFromUser,
        userProfile:          state.userProfile,
        globalTemperature:    state.globalTemperature,
        aiNotificationsMuted: state.aiNotificationsMuted,
      }),
    }
  )
);
