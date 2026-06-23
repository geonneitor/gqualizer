/**
 * limiter-processor.js
 * 
 * AudioWorklet Processor para limitador inteligente con lookahead.
 * 
 * Flujo:
 * 1. Buffer de entrada se almacena en circular buffer
 * 2. Detectamos pico máximo en lookahead window (11.6ms adelante)
 * 3. Calculamos gain reduction: gain = threshold / max
 * 4. Aplicamos suavemente con attack/release exponenciales
 * 5. Multiplicamos samples por el gain calculado
 * 
 * Parámetros:
 * - threshold: -20 a 0 dB (convertido a linear)
 * - attackMs: 1-50 ms (qué tan rápido responde)
 * - releaseMs: 50-1000 ms (qué tan lento se recupera)
 * 
 * Ventajas sobre DynamicsCompressor:
 * - Lookahead evita clipping sin distorsión
 * - Control fino sobre attack/release
 * - Baja latencia (128 muestras = 2.9ms @ 44.1kHz)
 * - CPU eficiente (simple math, sin convolución)
 */

class LimiterProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.threshold       = -1;
    this.thresholdLinear = Math.pow(10, -1 / 20);
    this.attackMs        = 5;
    this.releaseMs       = 300;
    this.updateCoefficients();

    // Lookahead (detección de picos futuros) y Delay Line (retraso del audio)
    // 512 samples = ~11.6ms de lookahead @ 44.1kHz
    this.delaySamples   = 512;
    this.lookaheadBuf   = new Float32Array(this.delaySamples);
    this.lookaheadWrite = 0;
    this.runningMax     = 0;
    
    // Buffer circular para el audio real (soporta estéreo: ch0 y ch1 consecutivos)
    this.delayBuf       = new Float32Array(this.delaySamples * 2); 
    this.delayWriteIdx  = 0;

    this.currentGainReduction = 1.0;
    this.stats = { activationCount: 0, maxGainReduction: 0, clipsPrevented: 0 };
    this.port.onmessage = (e) => this._handleMessage(e.data);
  }

  updateCoefficients() {
    const sr = typeof sampleRate !== 'undefined' ? sampleRate : 44100;
    const sampleTime = 1 / sr;
    const twoPi = 2 * Math.PI;

    this.attackCoeff = 1 - Math.exp(-twoPi * sampleTime / (this.attackMs / 1000));
    this.releaseCoeff = 1 - Math.exp(-twoPi * sampleTime / (this.releaseMs / 1000));

    this.attackCoeff = Math.max(0, Math.min(1, this.attackCoeff));
    this.releaseCoeff = Math.max(0, Math.min(1, this.releaseCoeff));
  }

  process(inputs, outputs, parameters) {
    const input  = inputs[0];
    const output = outputs[0];
    if (!input?.[0] || !output?.[0]) return true;

    const numCh    = Math.min(input.length, output.length);
    const blockSize = input[0].length;

    for (let i = 0; i < blockSize; i++) {
      // 1. Detección de picos multi-canal de la señal entrante
      let peak = 0;
      for (let ch = 0; ch < numCh; ch++) {
        peak = Math.max(peak, Math.abs(input[ch][i]));
      }

      // 2. Sliding Window Max (Optimizado)
      const oldPeak = this.lookaheadBuf[this.lookaheadWrite];
      this.lookaheadBuf[this.lookaheadWrite] = peak;
      
      if (peak >= this.runningMax) {
        this.runningMax = peak; // Nuevo máximo encontrado
      } else if (oldPeak >= this.runningMax) {
        // El máximo anterior salió de la ventana, necesitamos reescanear el buffer
        this.runningMax = 0;
        for (let j = 0; j < this.delaySamples; j++) {
          if (this.lookaheadBuf[j] > this.runningMax) {
            this.runningMax = this.lookaheadBuf[j];
          }
        }
      }
      this.lookaheadWrite = (this.lookaheadWrite + 1) % this.delaySamples;

      // 3. Calcular Gain Reduction basado en el runningMax futuro
      const targetGain = this.runningMax > this.thresholdLinear
        ? this.thresholdLinear / Math.max(this.runningMax, 0.0001)
        : 1.0;

      // Aplicar ataque y release exponenciales
      this.currentGainReduction = targetGain < this.currentGainReduction
        ? this.attackCoeff  * targetGain + (1 - this.attackCoeff)  * this.currentGainReduction
        : this.releaseCoeff * targetGain + (1 - this.releaseCoeff) * this.currentGainReduction;

      const gain = Math.max(0.0001, this.currentGainReduction);

      // 4. Leer del Delay Line, aplicar Gain Reduction y guardar el sample actual
      const readIdx = this.delayWriteIdx;
      for (let ch = 0; ch < numCh; ch++) {
        // ch=0 usa offset 0, ch=1 usa offset 512
        const delayOffset = ch * this.delaySamples;
        
        // La salida es el sample retrasado multiplicado por el gain calculado hoy
        output[ch][i] = this.delayBuf[delayOffset + readIdx] * gain;
        
        // Guardar el sample entrante en la cola de retraso para el futuro
        this.delayBuf[delayOffset + this.delayWriteIdx] = input[ch][i];
      }

      this.delayWriteIdx = (this.delayWriteIdx + 1) % this.delaySamples;
    }
    return true;
  }

  /**
   * Procesar mensajes del main thread
   * (Parámetros: threshold, attack, release)
   */
  _handleMessage(data) {
    if (data.type === 'SET_THRESHOLD') {
      this.threshold = data.value; // dB
      this.thresholdLinear = Math.pow(10, this.threshold / 20);
    }

    if (data.type === 'SET_ATTACK') {
      this.attackMs = data.value; // ms
      this.updateCoefficients();
    }

    if (data.type === 'SET_RELEASE') {
      this.releaseMs = data.value; // ms
      this.updateCoefficients();
    }

    if (data.type === 'GET_STATS') {
      // Enviar estadísticas al main thread
      this.port.postMessage({
        type: 'STATS',
        stats: {
          ...this.stats,
          currentGainReduction: this.currentGainReduction
        }
      });
    }

    if (data.type === 'RESET_STATS') {
      this.stats = {
        activationCount: 0,
        maxGainReduction: 0,
        clipsPrevented: 0
      };
    }
  }
}

// Registrar processor
registerProcessor('limiter-processor', LimiterProcessor);
