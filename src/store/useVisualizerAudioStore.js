import { create } from 'zustand';

export const useVisualizerAudioStore = create((set, get) => ({
  audioContext: null,
  analyser: null,
  source: null,
  isPlaying: false,
  audioSourceType: null, // 'file', 'system', 'mic'
  
  // Data arrays
  dataArray: null,
  
  // Initialize context
  initAudioContext: () => {
    let { audioContext, analyser } = get();
    if (!audioContext) {
      audioContext = new (window.AudioContext || window.webkitAudioContext)();
      analyser = audioContext.createAnalyser();
      analyser.fftSize = 512; // 256 frequency bins
      analyser.smoothingTimeConstant = 0.8;
      
      const bufferLength = analyser.frequencyBinCount;
      const dataArray = new Uint8Array(bufferLength);
      
      set({ audioContext, analyser, dataArray });
    }
    
    // Ensure context is running (browsers suspend it by default)
    if (audioContext.state === 'suspended') {
      audioContext.resume();
    }
    
    return { audioContext, analyser };
  },

  // Process File Upload
  playFromFile: async (file) => {
    const { initAudioContext, stopAudio } = get();
    stopAudio(); 
    
    const { audioContext, analyser } = initAudioContext();
    
    try {
      const arrayBuffer = await file.arrayBuffer();
      const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);
      
      const source = audioContext.createBufferSource();
      source.buffer = audioBuffer;
      
      source.connect(analyser);
      analyser.connect(audioContext.destination);
      
      source.start(0);
      set({ source, isPlaying: true, audioSourceType: 'file' });
      
      source.onended = () => {
        set({ isPlaying: false });
      };
    } catch (error) {
      console.error("Error decoding audio file:", error);
    }
  },

  // Process System Audio (Via Screen Share for other tabs/apps)
  playFromSystem: async () => {
    const { initAudioContext, stopAudio } = get();
    stopAudio();
    
    try {
      // In web, the only way to capture other tabs/system audio without an extension
      // is using getDisplayMedia and asking the user to share a tab or their screen with audio.
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true, // Usually required to get display media to prompt
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        }
      });
      
      // Stop video tracks to save performance, we only need audio
      stream.getVideoTracks().forEach(track => track.stop());

      // Check if we actually got audio
      if (stream.getAudioTracks().length === 0) {
        throw new Error("No audio track selected. Please ensure you checked 'Share Audio'.");
      }

      const { audioContext, analyser } = initAudioContext();
      const source = audioContext.createMediaStreamSource(stream);
      
      source.connect(analyser);
      // Do NOT connect to destination to avoid feedback loop, since it's already playing on system
      
      set({ source, isPlaying: true, audioSourceType: 'system' });

      stream.getAudioTracks()[0].onended = () => {
        set({ isPlaying: false, source: null });
      };
    } catch (error) {
      console.error("Error capturing system audio:", error);
      throw error;
    }
  },

  // Process Microphone Audio
  playFromMic: async () => {
    const { initAudioContext, stopAudio } = get();
    stopAudio();
    
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        }
      });

      const { audioContext, analyser } = initAudioContext();
      const source = audioContext.createMediaStreamSource(stream);
      
      source.connect(analyser);
      // Do NOT connect to destination to avoid feedback loop (howling)
      
      set({ source, isPlaying: true, audioSourceType: 'mic' });

      stream.getAudioTracks()[0].onended = () => {
        set({ isPlaying: false, source: null });
      };
    } catch (error) {
      console.error("Error capturing mic audio:", error);
      throw error;
    }
  },

  stopAudio: () => {
    const { source, audioSourceType } = get();
    if (source) {
      if (audioSourceType === 'file') {
        source.stop();
        source.disconnect();
      } else if (audioSourceType === 'system' || audioSourceType === 'mic') {
        // MediaStreamSource doesn't have stop(), we just disconnect
        source.disconnect();
        if (source.mediaStream) {
          source.mediaStream.getTracks().forEach(track => track.stop());
        }
      }
      set({ source: null, isPlaying: false, audioSourceType: null });
    }
  },
  
  // Utility to get frequency data inside the R3F loop without React re-renders
  getFrequencies: () => {
    const { analyser, dataArray, isPlaying } = get();
    if (!analyser || !dataArray || !isPlaying) return { low: 0, mid: 0, high: 0, full: null };
    
    analyser.getByteFrequencyData(dataArray);
    
    let low = 0, mid = 0, high = 0;
    
    // Group frequencies
    for (let i = 0; i < 256; i++) {
      const val = dataArray[i] / 255.0; // Normalize 0-1
      if (i < 10) low += val;          // Sub/Bass (0-10)
      else if (i < 120) mid += val;    // Mids (10-120)
      else high += val;                // Highs (120-256)
    }
    
    return {
      low: low / 10,
      mid: mid / 110,
      high: high / 136,
      full: dataArray
    };
  }
}));
