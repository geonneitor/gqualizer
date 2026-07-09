// AudioEngine.js - Singleton DSP Engine for GQUALIZE v2
// v2 ports the AudioContextManager enhancements: AudioWorklet limiter (lookahead),
// MS stereo widener, harmonic exciter, convolver room, tube warmth, parallel
// sub-bass drive, A/B mix, headroom + parameter ramping. API kept backwards
// compatible with v1 tabs (Spectra/Alchemy/Tuner).
import { useAudioStore } from '../store/useAudioStore';
// Import the public file URL directly through Vite
import limiterUrl from '/limiter-processor.js?url';

const RAMP_TIME     = 0.05;   // 50ms — fast enough for live knob drags
const HEADROOM      = 0.98;   // 2% safety margin to maximize volume
const IR_DURATION   = 0.8;    // Room impulse response decay (seconds)
const IR_DECAY      = 2.5;

// Module-level cache: the worklet module only needs to be added once per
// AudioContext. React StrictMode mounts components twice, so we must dedupe
// the addModule() promise to avoid "name not defined" InvalidStateErrors when
// the same engine instance retries after a partial failure.
const workletPromises = new WeakMap();
function loadLimiterWorklet(audioContext) {
  let p = workletPromises.get(audioContext);
  if (p) return p;
  p = audioContext.audioWorklet.addModule(limiterUrl);
  workletPromises.set(audioContext, p);
  return p;
}

class AudioEngine {
  constructor() {
    this.audioContext = null;
    this.audioBuffer = null;
    this.sourceNode = null;
    this.pausedAt = 0;
    this.playbackStartTime = 0;
    this.eqFilters = [];
    this.analyser = null;

    // Master
    this.gainNode = null;
    this.preAmpGain = null;
    this.masterGain = null;

    // Mastering chain
    this.warmthNode = null;
    this.widenerInput = null;
    this.widenerOutput = null;
    this.widthNode = null;
    this.subDriveInput = null;
    this.subDriveOutput = null;
    this.subDriveMix = null;
    this.punchNode = null;
    this.exciterInput = null;
    this.exciterOutput = null;
    this.exciterMix = null;
    this.panner = null;
    this.convolver = null;
    this.convolverMix = null;
    this.limiterNode = null;
    this.useWorkletFallback = true;
    this.limiterStats = { activationCount: 0, maxGainReduction: 0, clipsPrevented: 0, currentGainReduction: 1.0 };
    this._statsInterval = null;

    // Synth source (legacy preview)
    this.synthActive = false;
    this.synthNodes = [];
    this.isInitialized = false;

    // A/B
    this.bypassGain = null;
    this.processedGain = null;

    // Telemetry
    this.frequencyBinCount = 128;
    this.freqData = new Uint8Array(0);
    this.timeData = new Uint8Array(0);
  }

  async initialize() {
    if (this.isInitialized) return;

    // Top-level guard: if any step of the setup throws, reset everything so
    // the next initialize() starts from a clean slate. Otherwise partial state
    // (a half-built node graph from a previous attempt) leaks into the new
    // audio context and produces "different audio context" connect errors.
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    const freshContext = new AudioContextClass({ latencyHint: 'interactive' });

    // Temporarily route every this.xxx assignment to freshContext so that if
    // we abort, the old instance is untouched. We swap back to this on success.
    const previous = {
      audioContext: this.audioContext,
      analyser: this.analyser,
      eqFilters: this.eqFilters,
      preAmpGain: this.preAmpGain,
      warmthNode: this.warmthNode,
      enhancerInput: this.enhancerInput,
      enhancerOutput: this.enhancerOutput,
      exciterHPF: this.exciterHPF,
      exciter: this.exciter,
      exciterMix: this.exciterMix,
      panner: this.panner,
      convolver: this.convolver,
      convolverMix: this.convolverMix,
      limiterNode: this.limiterNode,
      widenerInput: this.widenerInput,
      widenerOutput: this.widenerOutput,
      widthNode: this.widthNode,
      subDriveInput: this.subDriveInput,
      subDriveOutput: this.subDriveOutput,
      subDriveMix: this.subDriveMix,
      punchNode: this.punchNode,
      masterGain: this.masterGain,
      bypassGain: this.bypassGain,
      processedGain: this.processedGain,
      audioBuffer: this.audioBuffer,
      sourceNode: this.sourceNode,
      isInitialized: this.isInitialized,
    };

    try {
      this.audioContext = freshContext;

      // Analyser
      this.analyser = this.audioContext.createAnalyser();
      this.analyser.fftSize = 2048; // 1024 bins → ~21.5 Hz/bin @ 44100 Hz (was 256 → 128 bins, demasiado bajo para resolver sub-bajos)
      this.analyser.smoothingTimeConstant = 0.7;
      this.frequencyBinCount = this.analyser.frequencyBinCount;
      this.freqData = new Uint8Array(this.frequencyBinCount);
      this.timeData = new Uint8Array(this.frequencyBinCount);

      // 10-band EQ
      this.eqFilters = [];
      // Frecuencias originales quirúrgicas (no monotónicas) para máxima precisión
      const frequencies = [60, 150, 400, 1000, 2500, 6500, 12000, 16000, 8000, 3500];
      const qValues     = [0.7, 0.7, 0.7, 0.7, 0.7, 0.7, 0.7, 0.7, 1.0, 1.0];
      let prevFilter = null;
      frequencies.forEach((freq, idx) => {
        const filter = this.audioContext.createBiquadFilter();
        filter.type = 'peaking';
        filter.frequency.value = freq;
        filter.Q.value = qValues[idx];
        filter.gain.value = 0.0;
        this.eqFilters.push(filter);
        if (prevFilter) prevFilter.connect(filter);
        prevFilter = filter;
      });

      // Pre-amp (before any dynamic processing)
      this.preAmpGain = this.audioContext.createGain();
      this.preAmpGain.gain.value = 1.0;

      // Tube Warmth
      this.warmthNode = this.audioContext.createWaveShaper();
      this.warmthNode.curve = this._getTubeCurve(0);
      this.warmthNode.oversample = '4x';

      // Enhancer: harmonic exciter + HRTF panner + convolver room (parallel)
      this._createEnhancer();

      // Limiter (AudioWorklet with DynamicsCompressor fallback)
      await this._createLimiter();

      // MS stereo widener
      this._createWidener();

      // Sub-bass parallel drive
      this._createSubDrive();

      // Punch (transient gain)
      this.punchNode = this.audioContext.createGain();
      this.punchNode.gain.value = 1.0;

      // Master gain with headroom
      this.masterGain = this.audioContext.createGain();
      this.masterGain.gain.value = HEADROOM;

      // A/B mix
      this.bypassGain = this.audioContext.createGain();
      this.processedGain = this.audioContext.createGain();
      this.setABRatio(1.0);

      // Cadena EQ principal (esto conecta el analizador al inicio de la cadena)
      this.analyser.connect(this.eqFilters[0]);
      const lastEq = this.eqFilters[this.eqFilters.length - 1];
      lastEq.connect(this.enhancerInput);

      // Conectar cadena "creative" en SERIE antes del limiter.
      // Así el audio no se duplica (antes sumaba paralelo = +6dB extra) y el limiter
      // protege todo el procesamiento armónico y estéreo.
      this.enhancerOutput.connect(this.widenerInput);
      this.widenerOutput.connect(this.subDriveInput);
      this.subDriveOutput.connect(this.punchNode);
      this.punchNode.connect(this.warmthNode);
      
      // Warmth entra al pre-amp, y luego al limiter
      this.warmthNode.connect(this.preAmpGain);
      this.preAmpGain.connect(this.limiterNode);
      this.limiterNode.connect(this.masterGain);

      // A/B taps
      this.analyser.connect(this.bypassGain);
      this.masterGain.connect(this.processedGain);
      this.bypassGain.connect(this.audioContext.destination);
      this.processedGain.connect(this.audioContext.destination);

      // (No HTML5 Audio Element; we will use AudioBufferSourceNode in play())

      this.isInitialized = true;
      this.startTelemetryLoop();
    } catch (err) {
      // Roll back every mutated field so the next initialize() builds from
      // a clean slate. Close the half-built context to release its resources.
      Object.assign(this, previous);
      this.isInitialized = false;
      try { await freshContext.close(); } catch (closeErr) { /* ignore */ }
      console.error('AudioEngine: initialize() failed, rolled back to clean state', err);
      throw err;
    }
  }

  // ── Curves & IRs ───────────────────────────────────────────────────────

  _getTubeCurve(amount) {
    const n = 4096;
    const curve = new Float32Array(n);
    const k = amount * 1.5;
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = k === 0 ? x : (1 + k) * x / (1 + k * Math.abs(x));
    }
    return curve;
  }

  _getSoftSaturationCurve() {
    const n = 4096;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = (Math.PI / 2) * Math.atan(x);
    }
    return curve;
  }

  _createStudioIR(duration, decay) {
    const sampleRate = this.audioContext.sampleRate;
    const length = sampleRate * duration;
    const buffer = this.audioContext.createBuffer(2, length, sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
      }
    }
    return buffer;
  }

  // ── Enhancer (parallel: exciter + panner + room) ───────────────────────

  _createEnhancer() {
    this.enhancerInput = this.audioContext.createGain();
    this.enhancerOutput = this.audioContext.createGain();

    // Exciter path
    this.exciterHPF = this.audioContext.createBiquadFilter();
    this.exciterHPF.type = 'highpass';
    this.exciterHPF.frequency.value = 3000;

    this.exciter = this.audioContext.createWaveShaper();
    this.exciter.curve = this._getSoftSaturationCurve();
    this.exciter.oversample = '4x';

    this.exciterMix = this.audioContext.createGain();
    this.exciterMix.gain.value = 0.0;

    // HRTF panner
    this.panner = this.audioContext.createPanner();
    this.panner.panningModel = 'HRTF';
    this.panner.distanceModel = 'inverse';
    this.panner.refDistance = 1;
    this.panner.maxDistance = 10000;
    this.panner.rolloffFactor = 1;
    this.panner.positionX.value = 0;
    this.panner.positionY.value = 0;
    this.panner.positionZ.value = -1;

    // Convolver room
    this.convolver = this.audioContext.createConvolver();
    this.convolver.buffer = this._createStudioIR(IR_DURATION, IR_DECAY);

    this.convolverMix = this.audioContext.createGain();
    this.convolverMix.gain.value = 0.05;

    // Routing: dry through panner; exciter + room mix back in parallel
    this.enhancerInput.connect(this.panner);
    this.panner.connect(this.enhancerOutput);

    this.enhancerInput.connect(this.exciterHPF);
    this.exciterHPF.connect(this.exciter);
    this.exciter.connect(this.exciterMix);
    this.exciterMix.connect(this.enhancerOutput);

    this.panner.connect(this.convolver);
    this.convolver.connect(this.convolverMix);
    this.convolverMix.connect(this.enhancerOutput);
  }

  // ── MS Stereo Widener ──────────────────────────────────────────────────

  _createWidener() {
    this.widenerInput = this.audioContext.createGain();
    this.widenerOutput = this.audioContext.createGain();

    const splitter = this.audioContext.createChannelSplitter(2);
    const merger = this.audioContext.createChannelMerger(2);

    const midGain = this.audioContext.createGain();
    midGain.gain.value = 0.5;

    const sideGain = this.audioContext.createGain();
    sideGain.gain.value = 0.5;

    const inverter = this.audioContext.createGain();
    inverter.gain.value = -1;

    this.widthNode = this.audioContext.createGain();
    this.widthNode.gain.value = 1.0;

    const sideInverter = this.audioContext.createGain();
    sideInverter.gain.value = -1;

    this.widenerInput.connect(splitter);
    splitter.connect(midGain, 0);
    splitter.connect(midGain, 1);
    splitter.connect(sideGain, 0);
    splitter.connect(inverter, 1);
    inverter.connect(sideGain);
    sideGain.connect(this.widthNode);
    this.widthNode.connect(sideInverter);

    midGain.connect(merger, 0, 0);
    this.widthNode.connect(merger, 0, 0);
    midGain.connect(merger, 0, 1);
    sideInverter.connect(merger, 0, 1);
    merger.connect(this.widenerOutput);
  }

  // ── Sub-bass parallel drive ────────────────────────────────────────────

  _createSubDrive() {
    this.subDriveInput = this.audioContext.createGain();
    this.subDriveOutput = this.audioContext.createGain();

    const lpf = this.audioContext.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.value = 100;

    const saturator = this.audioContext.createWaveShaper();
    saturator.curve = this._getTubeCurve(0.5);
    saturator.oversample = '4x';

    this.subDriveMix = this.audioContext.createGain();
    this.subDriveMix.gain.value = 0;

    this.subDriveInput.connect(this.subDriveOutput);
    this.subDriveInput.connect(lpf);
    lpf.connect(saturator);
    saturator.connect(this.subDriveMix);
    this.subDriveMix.connect(this.subDriveOutput);
  }

  // ── Limiter (AudioWorklet with DynamicsCompressor fallback) ────────────

  async _createLimiter() {
    // Try the AudioWorklet first. We use a module-level cache so multiple
    // initialize() calls (StrictMode, retries) reuse the same addModule()
    // promise instead of racing.
    try {
      await loadLimiterWorklet(this.audioContext);
      const worklet = new AudioWorkletNode(this.audioContext, 'limiter-processor', {
        numberOfInputs: 1, numberOfOutputs: 1,
        channelCount: 2, channelCountMode: 'max', channelInterpretation: 'speakers',
      });

      worklet.port.onmessage = (e) => {
        if (e.data?.type === 'STATS') this.limiterStats = e.data.stats;
      };

      worklet.setThreshold = (db) => worklet.port.postMessage({ type: 'SET_THRESHOLD', value: db });
      worklet.setAttack    = (ms)  => worklet.port.postMessage({ type: 'SET_ATTACK', value: ms });
      worklet.setRelease   = (ms)  => worklet.port.postMessage({ type: 'SET_RELEASE', value: ms });

      worklet.setThreshold(-1);
      this.useWorkletFallback = false;
      this.limiterNode = worklet;
      this._startStatsPolling();
    } catch (err) {
      console.warn('AudioWorklet unavailable, falling back to DynamicsCompressor', err);
      this.useWorkletFallback = true;
      const c = this.audioContext.createDynamicsCompressor();
      c.threshold.value = -20;
      c.knee.value = 0;
      c.ratio.value = 2;
      c.attack.value = 0.003;
      c.release.value = 0.1;
      this.limiterNode = c;
    }
  }

  _startStatsPolling() {
    if (this._statsInterval) return;
    this._statsInterval = setInterval(() => {
      if (this.useWorkletFallback) return;
      this.limiterNode.port.postMessage({ type: 'GET_STATS' });
    }, 500);
  }

  // ── Public API ────────────────────────────────────────────────────────

  async loadFile(file) {
    if (useAudioStore) useAudioStore.getState().setPlaying(false);
    this.pause();
    this.pausedAt = 0;

    try {
      await this.initialize();
    } catch (err) {
      console.error('AudioEngine: initialize() failed', err);
      return;
    }
    this.resume();
    this.stopSynth();

    try {
      const arrayBuffer = await file.arrayBuffer();
      const audioBuffer = await new Promise((resolve, reject) => {
        this.audioContext.decodeAudioData(
          arrayBuffer,
          (buffer) => resolve(buffer),
          (err)    => reject(err)
        );
      });
      
      this.audioBuffer = audioBuffer;
      if (this.sourceNode) {
        try { this.sourceNode.disconnect(); } catch (e) {}
        this.sourceNode = null;
      }
    } catch (error) {
      console.error('❌ Failed to load file:', error);
      throw new Error('No se pudo decodificar el archivo de audio. Intenta con un MP3 o WAV.');
    }
  }

  getDuration() { return this.audioBuffer ? this.audioBuffer.duration : 0; }
  
  getCurrentTime() { 
    if (useAudioStore && useAudioStore.getState().isPlaying) {
      return this.audioContext ? this.audioContext.currentTime - this.playbackStartTime : 0;
    }
    return this.pausedAt || 0;
  }

  resume() {
    if (this.audioContext && this.audioContext.state === 'suspended') {
      this.audioContext.resume();
    }
  }

  play() {
    this.resume();
    if (!this.audioBuffer) {
      console.warn('AudioEngine: No track loaded. Load a file before playing.');
      return;
    }
    
    if (this.sourceNode) {
        this.sourceNode.onended = null;
        try { this.sourceNode.disconnect(); } catch (e) {}
    }
    
    this.sourceNode = this.audioContext.createBufferSource();
    this.sourceNode.buffer = this.audioBuffer;
    this.sourceNode.loop = false;
    
    this.sourceNode.connect(this.analyser);
    
    this.sourceNode.onended = () => {
        if (useAudioStore) useAudioStore.getState().setPlaying(false);
        this.pausedAt = 0;
    };

    const offset = this.pausedAt || 0;
    this.sourceNode.start(0, offset);
    this.playbackStartTime = this.audioContext.currentTime - offset;
    
    if (useAudioStore) {
        const store = useAudioStore.getState();
        store.setPlaying(true);
        // Sincronizar volumen y estado de Alchemy para la nueva pista
        this.setMasterVolume(store.volume);
        this.applyMastering(store.mastering);
    }
  }

  seek(time) {
    if (!this.audioBuffer) return;
    const isCurrentlyPlaying = useAudioStore ? useAudioStore.getState().isPlaying : false;
    
    // Stop current playback
    if (this.sourceNode) {
        this.sourceNode.onended = null;
        try { this.sourceNode.stop(); } catch (e) {}
    }
    
    // Clamp time
    this.pausedAt = Math.max(0, Math.min(time, this.getDuration()));
    
    // If it was playing, restart from new position
    if (isCurrentlyPlaying) {
      this.play();
    }
  }

  pause() {
    if (this.synthActive) {
      this.stopSynth();
    } else {
        if (this.sourceNode) {
            try { 
                this.sourceNode.onended = null;
                this.sourceNode.stop();
                this.pausedAt = this.audioContext.currentTime - this.playbackStartTime;
            } catch (e) {}
        }
    }
    if (useAudioStore) useAudioStore.getState().setPlaying(false);
  }

  setMasterVolume(value) {
    if (this.masterGain) {
      const now = this.audioContext.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      // Apply headroom at the output
      this.masterGain.gain.linearRampToValueAtTime(value * HEADROOM, now + RAMP_TIME);
    }
  }

  setPreAmpGain(db) {
    this.preAmpGain.gain.value = Math.pow(10, db / 20);
  }

  setEQGain(index, db) {
    if (this.eqFilters[index]) {
      const now = this.audioContext.currentTime;
      this.eqFilters[index].gain.cancelScheduledValues(now);
      this.eqFilters[index].gain.linearRampToValueAtTime(db, now + RAMP_TIME);
    }
  }

  applyMastering(params) {
    this.resume();
    if (!this.isInitialized) return;
    const now = this.audioContext.currentTime;
    
    // Removemos safeguards agresivos para devolver control total al usuario.

    // 1. Tube warmth (waveshaper amount 0..8)
    if (this.warmthNode) {
      const k = params.warmth * 8; // Max warmth
      this.warmthNode.curve = this._getTubeCurve(k);
    }

    // 2. MS Widener (width 0.5..2.0)
    if (this.widthNode) {
      const w = 0.5 + (params.width || 0.0) * 1.5; // Max width up to 2.0
      this.widthNode.gain.cancelScheduledValues(now);
      this.widthNode.gain.linearRampToValueAtTime(w, now + RAMP_TIME);
    }

    // 3. Air = high shelf (12kHz) + exciter drive in parallel
    if (this.exciterMix) {
      const air = params.air || 0;
      this.exciterMix.gain.cancelScheduledValues(now);
      this.exciterMix.gain.linearRampToValueAtTime(air * 0.5, now + RAMP_TIME); // Full exciter limit 0.5
    }

    // 4. Punch (transient boost)
    if (this.punchNode) {
      const g = 1.0 + (params.punch || 0) * 0.25;
      this.punchNode.gain.cancelScheduledValues(now);
      this.punchNode.gain.linearRampToValueAtTime(g, now + RAMP_TIME);
    }

    // 5. Space = convolver room wet level
    if (this.convolverMix) {
      const wet = (params.space || 0) * 0.3;
      this.convolverMix.gain.cancelScheduledValues(now);
      this.convolverMix.gain.linearRampToValueAtTime(wet, now + RAMP_TIME);
    }

    // 6. Sub Drive (parallel lowpass + saturation)
    if (this.subDriveMix) {
      const wet = (params.subDrive || 0) * 0.4;
      this.subDriveMix.gain.cancelScheduledValues(now);
      this.subDriveMix.gain.linearRampToValueAtTime(wet, now + RAMP_TIME);
    }
  }

  // ── Granular Controls Restored ──
  
  setStereoWidth(value) {
    if (!this.widthNode) return;
    const now = this.audioContext.currentTime;
    this.widthNode.gain.cancelScheduledValues(now);
    this.widthNode.gain.linearRampToValueAtTime(0.5 + value * 1.5, now + RAMP_TIME);
  }

  setWarmth(amount) {
    if (!this.warmthNode) return;
    this.warmthNode.curve = this._getTubeCurve(amount * 8);
  }

  setExciterAmount(amount) {
    if (!this.exciterMix) return;
    this.exciterMix.gain.setTargetAtTime(amount * 0.5, this.audioContext.currentTime, 0.1);
  }

  setRoomAmount(amount) {
    if (!this.convolverMix) return;
    this.convolverMix.gain.setTargetAtTime(amount * 0.3, this.audioContext.currentTime, 0.1);
  }

  setSubDrive(amount) {
    if (!this.subDriveMix) return;
    const now = this.audioContext.currentTime;
    this.subDriveMix.gain.cancelScheduledValues(now);
    this.subDriveMix.gain.linearRampToValueAtTime(amount * 0.4, now + RAMP_TIME);
  }

  setPunch(amount) {
    if (!this.punchNode) return;
    const now = this.audioContext.currentTime;
    this.punchNode.gain.cancelScheduledValues(now);
    this.punchNode.gain.linearRampToValueAtTime(1.0 + (amount * 0.25), now + RAMP_TIME);
  }

  setSpatialPosition(x, y, z) {
    if (!this.panner) return;
    const t = this.audioContext.currentTime;
    this.panner.positionX.setTargetAtTime(x, t, 0.1);
    this.panner.positionY.setTargetAtTime(y, t, 0.1);
    this.panner.positionZ.setTargetAtTime(z, t, 0.1);
  }

  setABRatio(ratio) {
    if (!this.bypassGain || !this.processedGain) return;
    const now = this.audioContext.currentTime;
    const r = Math.max(0, Math.min(1, ratio));
    this.bypassGain.gain.setTargetAtTime(1 - r, now, 0.05);
    this.processedGain.gain.setTargetAtTime(r, now, 0.05);
  }

  getAnalyserData() {
    if (!this.isInitialized || !this.analyser) {
      return { freq: new Uint8Array(0), time: new Uint8Array(0) };
    }
    this.analyser.getByteFrequencyData(this.freqData);
    this.analyser.getByteTimeDomainData(this.timeData);
    return { freq: this.freqData, time: this.timeData };
  }

  getDiagnostics() {
    return {
      isInitialized: this.isInitialized,
      usesAudioWorklet: !this.useWorkletFallback,
      limiterStats: this.limiterStats,
      sampleRate: this.audioContext?.sampleRate,
      contextState: this.audioContext?.state,
    };
  }

  // ── Legacy synth (used for preview before any file is loaded) ────────

  startSynth() {
    if (this.synthActive) return;
    this.resume();

    const osc1 = this.audioContext.createOscillator();
    const osc2 = this.audioContext.createOscillator();
    const filter = this.audioContext.createBiquadFilter();
    const gain = this.audioContext.createGain();

    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(65.41, this.audioContext.currentTime);

    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(130.81, this.audioContext.currentTime);
    osc2.detune.setValueAtTime(8, this.audioContext.currentTime);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(250, this.audioContext.currentTime);
    gain.gain.setValueAtTime(0.35, this.audioContext.currentTime);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.analyser);

    osc1.start();
    osc2.start();

    this.synthNodes = [osc1, osc2, filter, gain];
    this.synthActive = true;
  }

  stopSynth() {
    if (!this.synthActive) return;
    this.synthNodes.forEach(n => { try { n.stop(); } catch (e) {} });
    this.synthNodes = [];
    this.synthActive = false;
  }

  // ── Telemetry loop: updates DNA, --music-energy CSS var, global temp ──

  startTelemetryLoop() {
    let lastZustandUpdate = 0;

    const update = () => {
      if (!this.isInitialized || !useAudioStore) {
        setTimeout(update, 1000);
        return;
      }

      const store = useAudioStore.getState();
      if (store.isPlaying) {
        this.analyser.getByteFrequencyData(this.freqData);
        // Rangos recalculados para 1024 bins (fftSize=2048, ~21.5 Hz/bin @ 44100 Hz)
        // sub:      bins 1-4    → ~21-86 Hz
        // mud:      bins 5-23   → ~107-495 Hz
        // presence: bins 47-185 → ~1.0-3.9 kHz
        // air:      bins 372-743 → ~8.0-16.0 kHz
        let subSum = 0, mudSum = 0, presSum = 0, airSum = 0;
        for (let i = 1;   i < 5;   i++) subSum  += this.freqData[i];
        for (let i = 5;   i < 24;  i++) mudSum  += this.freqData[i];
        for (let i = 47;  i < 186; i++) presSum += this.freqData[i];
        for (let i = 372; i < 744; i++) airSum  += this.freqData[i];

        const sub      = Math.min(1.0, subSum  / (4   * 255) + 0.05);
        const mud      = Math.min(1.0, mudSum  / (19  * 255) + 0.02);
        const presence = Math.min(1.0, presSum / (139 * 255) + 0.1);
        const air      = Math.min(1.0, airSum  / (372 * 255) + 0.05);

        const musicEnergy  = (subSum / 4 + airSum / 372) / 510;
        const bassEnergy   = subSum  / (4   * 255);
        const strikeEnergy = airSum  / (372 * 255);

        document.documentElement.style.setProperty('--music-energy', String(musicEnergy));
        document.documentElement.style.setProperty('--bass-energy', String(bassEnergy));
        document.documentElement.style.setProperty('--strike-energy', String(strikeEnergy));

        const targetHeat = Math.min(1.0, store.globalTemperature + (1 / 24000));
        
        const now = performance.now();
        if (now - lastZustandUpdate > 200) {
          store.setMasteringDNA({ sub, mud, presence, air });
          store.setGlobalTemperature(targetHeat);
          lastZustandUpdate = now;
        }

        document.documentElement.style.setProperty('--global-temp', String(targetHeat));
      } else {
        document.documentElement.style.setProperty('--music-energy', '0');
        document.documentElement.style.setProperty('--bass-energy', '0');
        document.documentElement.style.setProperty('--strike-energy', '0');
        
        const cooldownHeat = Math.max(0.0, store.globalTemperature - (1 / 12000));
        
        const now = performance.now();
        if (now - lastZustandUpdate > 200) {
          store.setGlobalTemperature(cooldownHeat);
          lastZustandUpdate = now;
        }

        document.documentElement.style.setProperty('--global-temp', String(cooldownHeat));
      }

      setTimeout(update, 50); // 20fps — era 1fps (1000ms), DNA bars y CSS vars ahora responden en tiempo real
    };

    update();
  }
}

let audioEngineInstance = null;

export function getAudioEngineInstance() {
  if (!audioEngineInstance) {
    audioEngineInstance = new AudioEngine();
  }
  return audioEngineInstance;
}
