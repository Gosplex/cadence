/**
 * feature-processor.js — AudioWorkletProcessor
 *
 * Runs on the audio thread. Buffers the incoming stream into 2048-sample
 * frames at a 512-sample hop and emits one feature vector per frame.
 *
 * This file is plain JS on purpose: AudioWorklet modules are loaded by URL
 * into a separate global scope and cannot participate in the app's module
 * graph. It has no imports and no dependencies.
 *
 * Feature vector layout (6 float32 per frame, sent flat and transferred):
 *   [0] tMs        frame start time in milliseconds since the last reset
 *   [1] dbfs       20*log10(rms)
 *   [2] zcr        zero-crossing rate, 0..1
 *   [3] f0         fundamental frequency in Hz, 0 if unvoiced
 *   [4] f0conf     0..1 pitch confidence (1 - normalised YIN difference)
 *   [5] centroid   spectral centroid in Hz
 */

const FRAME_SIZE = 2048;
const HOP_SIZE = 512;
const BATCH_FRAMES = 5; // limits postMessage overhead to ~19/sec at 48 kHz
const FEATURES_PER_FRAME = 6;

const F0_MIN_HZ = 70;
const F0_MAX_HZ = 350;
const YIN_THRESHOLD = 0.15;

class FeatureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();

    this.active = false;

    // Ring buffer holding the most recent FRAME_SIZE samples.
    this.ring = new Float32Array(FRAME_SIZE);
    this.ringWrite = 0;
    this.ringFilled = 0;

    // Contiguous copy of the current analysis frame.
    this.frame = new Float32Array(FRAME_SIZE);

    this.samplesSinceFrame = 0;
    this.totalSamples = 0;

    // Outgoing batch.
    this.batch = new Float32Array(BATCH_FRAMES * FEATURES_PER_FRAME);
    this.batchCount = 0;

    // Analysis scratch.
    this.hann = makeHannWindow(FRAME_SIZE);
    this.fft = new RealFft(FRAME_SIZE);
    this.centroidCache = 0;
    this.frameIndex = 0;

    this.decimation = Math.max(1, Math.min(4, Math.round(sampleRate / 12000)));
    this.decimated = new Float32Array(Math.floor(FRAME_SIZE / this.decimation));
    this.yinBuffer = new Float32Array(
      Math.ceil(sampleRate / this.decimation / F0_MIN_HZ) + 2,
    );

    this.port.onmessage = (event) => {
      const msg = event.data;
      if (msg.type === 'active') {
        this.active = Boolean(msg.value);
      } else if (msg.type === 'reset') {
        this.ring.fill(0);
        this.ringWrite = 0;
        this.ringFilled = 0;
        this.samplesSinceFrame = 0;
        this.totalSamples = 0;
        this.batchCount = 0;
        this.frameIndex = 0;
        this.centroidCache = 0;
      }
    };
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0) return true;
    const channel = input[0];
    if (!channel) return true;

    if (!this.active) {
      // Still advance the clock so the graph stays alive, but do no work.
      return true;
    }

    for (let i = 0; i < channel.length; i += 1) {
      this.ring[this.ringWrite] = channel[i];
      this.ringWrite = (this.ringWrite + 1) % FRAME_SIZE;
      if (this.ringFilled < FRAME_SIZE) this.ringFilled += 1;
      this.samplesSinceFrame += 1;
      this.totalSamples += 1;

      if (this.samplesSinceFrame >= HOP_SIZE && this.ringFilled >= FRAME_SIZE) {
        this.samplesSinceFrame = 0;
        this.emitFrame();
      }
    }

    return true;
  }

  /** Copy the ring into a contiguous frame, analyse it, and queue the result. */
  emitFrame() {
    const { ring, frame } = this;
    const start = this.ringWrite; // oldest sample
    for (let i = 0; i < FRAME_SIZE; i += 1) {
      frame[i] = ring[(start + i) % FRAME_SIZE];
    }

    const tMs = ((this.totalSamples - FRAME_SIZE) / sampleRate) * 1000;

    // --- RMS / dBFS -------------------------------------------------
    let sumSquares = 0;
    for (let i = 0; i < FRAME_SIZE; i += 1) sumSquares += frame[i] * frame[i];
    const rms = Math.sqrt(sumSquares / FRAME_SIZE);
    const dbfs = 20 * Math.log10(Math.max(rms, 1e-10));

    // --- Zero-crossing rate -----------------------------------------
    let crossings = 0;
    for (let i = 1; i < FRAME_SIZE; i += 1) {
      if (frame[i] >= 0 !== frame[i - 1] >= 0) crossings += 1;
    }
    const zcr = crossings / FRAME_SIZE;

    // --- Pitch -------------------------------------------------------
    const pitch = this.estimatePitch();

    // --- Spectral centroid (every other frame; carried forward) ------
    if (this.frameIndex % 2 === 0) {
      this.centroidCache = this.spectralCentroid();
    }
    this.frameIndex += 1;

    const o = this.batchCount * FEATURES_PER_FRAME;
    this.batch[o + 0] = tMs;
    this.batch[o + 1] = dbfs;
    this.batch[o + 2] = zcr;
    this.batch[o + 3] = pitch.hz;
    this.batch[o + 4] = pitch.confidence;
    this.batch[o + 5] = this.centroidCache;
    this.batchCount += 1;

    if (this.batchCount === BATCH_FRAMES) this.flush();
  }

  flush() {
    if (this.batchCount === 0) return;
    const payload = this.batch.slice(0, this.batchCount * FEATURES_PER_FRAME);
    this.batchCount = 0;
    this.port.postMessage({ type: 'frames', data: payload }, [payload.buffer]);
  }

  /**
   * YIN pitch detection on a decimated copy of the frame.
   *
   * Decimating to ~12 kHz cuts the difference-function cost by 16x and costs
   * nothing useful: the search range tops out at 350 Hz. A box filter is used
   * as the anti-alias stage — crude, but its nulls sit well above the band of
   * interest. Parabolic interpolation recovers sub-sample lag resolution.
   */
  estimatePitch() {
    const D = this.decimation;
    const dec = this.decimated;
    const decLen = dec.length;
    const frame = this.frame;

    for (let i = 0; i < decLen; i += 1) {
      let sum = 0;
      const base = i * D;
      for (let k = 0; k < D; k += 1) sum += frame[base + k];
      dec[i] = sum / D;
    }

    const fsDec = sampleRate / D;
    const tauMin = Math.max(2, Math.floor(fsDec / F0_MAX_HZ));
    const tauMax = Math.min(decLen - 8, Math.ceil(fsDec / F0_MIN_HZ));
    if (tauMax <= tauMin) return { hz: 0, confidence: 0 };

    const W = decLen - tauMax;
    if (W < 32) return { hz: 0, confidence: 0 };

    const yin = this.yinBuffer;

    // Difference function.
    for (let tau = tauMin; tau <= tauMax; tau += 1) {
      let sum = 0;
      for (let i = 0; i < W; i += 1) {
        const delta = dec[i] - dec[i + tau];
        sum += delta * delta;
      }
      yin[tau] = sum;
    }

    // Cumulative mean normalised difference.
    let running = 0;
    for (let tau = tauMin; tau <= tauMax; tau += 1) {
      running += yin[tau];
      yin[tau] = running === 0 ? 1 : (yin[tau] * (tau - tauMin + 1)) / running;
    }

    // First dip below the absolute threshold, else the global minimum.
    let best = -1;
    for (let tau = tauMin + 1; tau < tauMax; tau += 1) {
      if (yin[tau] < YIN_THRESHOLD && yin[tau] <= yin[tau + 1]) {
        best = tau;
        break;
      }
    }
    if (best === -1) {
      let min = Infinity;
      for (let tau = tauMin; tau <= tauMax; tau += 1) {
        if (yin[tau] < min) {
          min = yin[tau];
          best = tau;
        }
      }
    }
    if (best <= tauMin || best >= tauMax) return { hz: 0, confidence: 0 };

    const confidence = Math.max(0, Math.min(1, 1 - yin[best]));
    // Spec: reject frames whose normalised peak sits below 0.3.
    if (confidence < 0.3) return { hz: 0, confidence };

    // Parabolic interpolation around the minimum.
    const y0 = yin[best - 1];
    const y1 = yin[best];
    const y2 = yin[best + 1];
    const denom = y0 + y2 - 2 * y1;
    const shift = denom === 0 ? 0 : (0.5 * (y0 - y2)) / denom;
    const tauRefined = best + Math.max(-1, Math.min(1, shift));

    const hz = fsDec / tauRefined;
    if (hz < F0_MIN_HZ || hz > F0_MAX_HZ) return { hz: 0, confidence };
    return { hz, confidence };
  }

  /** Hann-windowed magnitude spectrum centroid, in Hz. */
  spectralCentroid() {
    const mags = this.fft.magnitudes(this.frame, this.hann);
    const binHz = sampleRate / FRAME_SIZE;
    let weighted = 0;
    let total = 0;
    for (let k = 1; k < mags.length; k += 1) {
      weighted += k * binHz * mags[k];
      total += mags[k];
    }
    return total > 1e-12 ? weighted / total : 0;
  }
}

/* -------------------------------------------------------------------- */
/* Minimal radix-2 FFT                                                    */
/* -------------------------------------------------------------------- */

function makeHannWindow(n) {
  const w = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    w[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (n - 1)));
  }
  return w;
}

class RealFft {
  constructor(n) {
    this.n = n;
    this.re = new Float32Array(n);
    this.im = new Float32Array(n);
    this.mag = new Float32Array(n / 2);

    this.reverse = new Uint32Array(n);
    const bits = Math.log2(n) | 0;
    for (let i = 0; i < n; i += 1) {
      let r = 0;
      for (let b = 0; b < bits; b += 1) r |= ((i >> b) & 1) << (bits - 1 - b);
      this.reverse[i] = r;
    }

    this.cos = new Float32Array(n / 2);
    this.sin = new Float32Array(n / 2);
    for (let i = 0; i < n / 2; i += 1) {
      this.cos[i] = Math.cos((-2 * Math.PI * i) / n);
      this.sin[i] = Math.sin((-2 * Math.PI * i) / n);
    }
  }

  magnitudes(input, window) {
    const { n, re, im, reverse, cos, sin, mag } = this;

    for (let i = 0; i < n; i += 1) {
      re[reverse[i]] = input[i] * window[i];
      im[i] = 0;
    }

    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1;
      const step = n / size;
      for (let i = 0; i < n; i += size) {
        for (let j = 0; j < half; j += 1) {
          const twiddle = j * step;
          const c = cos[twiddle];
          const s = sin[twiddle];
          const a = i + j;
          const b = a + half;
          const tre = re[b] * c - im[b] * s;
          const tim = re[b] * s + im[b] * c;
          re[b] = re[a] - tre;
          im[b] = im[a] - tim;
          re[a] += tre;
          im[a] += tim;
        }
      }
    }

    for (let k = 0; k < n / 2; k += 1) {
      mag[k] = Math.sqrt(re[k] * re[k] + im[k] * im[k]);
    }
    return mag;
  }
}

registerProcessor('feature-processor', FeatureProcessor);
