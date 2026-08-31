/**
 * Microphone capture and the audio graph.
 *
 *   MediaStreamSource -> GainNode(1.0) -> AudioWorkletNode('feature-processor')
 *                                      -> AnalyserNode  (visualisation only)
 *
 * The AnalyserNode and the worklet are deliberately separate branches. The
 * render loop reads the analyser at whatever rate the display allows; the
 * worklet keeps producing feature frames on the audio thread regardless. A
 * slow frame in the UI can never drop a measurement.
 */

import type { Frame } from '../types';
import { noiseFloorFrom, silenceThresholdFrom } from './analysis';

const WORKLET_PATH = 'worklets/feature-processor.js';
const FEATURES_PER_FRAME = 6;

export type EngineStatus =
  | 'idle'
  | 'requesting'
  | 'ready'
  | 'calibrating'
  | 'recording'
  | 'denied'
  | 'unsupported'
  | 'error';

export class MicrophoneError extends Error {
  readonly status: EngineStatus;
  constructor(status: EngineStatus, message: string) {
    super(message);
    this.name = 'MicrophoneError';
    this.status = status;
  }
}

export type CalibrationResult = {
  noiseFloorDb: number;
  silenceThreshold: number;
  sampleRate: number;
};

export class AudioEngine {
  private context: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private worklet: AudioWorkletNode | null = null;
  private analyser: AnalyserNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private gain: GainNode | null = null;

  private collecting = false;
  private collected: Frame[] = [];

  /** Called for every batch of frames while active. Live meters use this. */
  onFrames: ((frames: Frame[]) => void) | null = null;

  get sampleRate(): number {
    return this.context?.sampleRate ?? 48000;
  }

  get isReady(): boolean {
    return this.worklet !== null;
  }

  /**
   * Acquire the microphone and build the graph.
   *
   * Must be called from a user gesture: iOS refuses to resume an AudioContext
   * otherwise, and the whole app silently records nothing.
   */
  async init(): Promise<void> {
    if (this.worklet) {
      await this.context?.resume();
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      throw new MicrophoneError(
        'unsupported',
        'This browser does not expose microphone access. Try Chrome, Edge, Firefox or Safari.',
      );
    }
    if (typeof AudioWorkletNode === 'undefined') {
      throw new MicrophoneError(
        'unsupported',
        'This browser does not support AudioWorklet, which Cadence needs to measure speech.',
      );
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          // All three must stay off. Automatic gain control normalises exactly
          // the amplitude dynamics that onset sharpness and breath-group energy
          // are measuring, and noise suppression gates quiet speech, which moves
          // pause boundaries. This is a correctness requirement.
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          channelCount: 1,
        },
        video: false,
      });
    } catch (error) {
      const name = (error as DOMException)?.name;
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        throw new MicrophoneError(
          'denied',
          'Microphone access was blocked. Allow it in your browser’s site settings, then try again.',
        );
      }
      if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        throw new MicrophoneError('error', 'No microphone was found on this device.');
      }
      throw new MicrophoneError('error', 'The microphone could not be opened.');
    }

    const context = new AudioContext();
    await context.resume();

    const workletUrl = new URL(WORKLET_PATH, document.baseURI).href;
    try {
      await context.audioWorklet.addModule(workletUrl);
    } catch {
      stream.getTracks().forEach((t) => t.stop());
      await context.close();
      throw new MicrophoneError('error', 'The audio processor failed to load. Reload the page and try again.');
    }

    const source = context.createMediaStreamSource(stream);
    const gain = context.createGain();
    gain.gain.value = 1.0;

    const worklet = new AudioWorkletNode(context, 'feature-processor', {
      numberOfInputs: 1,
      numberOfOutputs: 0,
      channelCount: 1,
    });

    const analyser = context.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.05;

    source.connect(gain);
    gain.connect(worklet);
    gain.connect(analyser);

    worklet.port.onmessage = (event: MessageEvent) => {
      const message = event.data as { type: string; data: Float32Array };
      if (message.type !== 'frames') return;
      const frames = decodeFrames(message.data);
      if (this.collecting) this.collected.push(...frames);
      this.onFrames?.(frames);
    };

    this.context = context;
    this.stream = stream;
    this.source = source;
    this.gain = gain;
    this.worklet = worklet;
    this.analyser = analyser;
  }

  getAnalyser(): AnalyserNode | null {
    return this.analyser;
  }

  /**
   * Measure the room before recording anything.
   *
   * A hardcoded silence threshold is the single most reliable way to build
   * something that works on the developer's laptop and fails on everybody
   * else's. Rooms and microphones differ by more than 20 dB.
   */
  async calibrate(durationMs = 1000): Promise<CalibrationResult> {
    if (!this.worklet) throw new MicrophoneError('error', 'The microphone is not open.');

    this.collected = [];
    this.collecting = true;
    this.worklet.port.postMessage({ type: 'reset' });
    this.worklet.port.postMessage({ type: 'active', value: true });

    await delay(durationMs);

    this.collecting = false;
    this.worklet.port.postMessage({ type: 'active', value: false });

    const frames = this.collected;
    this.collected = [];

    return {
      noiseFloorDb: noiseFloorFrom(frames),
      silenceThreshold: silenceThresholdFrom(frames),
      sampleRate: this.sampleRate,
    };
  }

  start(): void {
    if (!this.worklet) throw new MicrophoneError('error', 'The microphone is not open.');
    this.collected = [];
    this.collecting = true;
    this.worklet.port.postMessage({ type: 'reset' });
    this.worklet.port.postMessage({ type: 'active', value: true });
  }

  stop(): Frame[] {
    this.collecting = false;
    this.worklet?.port.postMessage({ type: 'active', value: false });
    const frames = this.collected;
    this.collected = [];
    return frames;
  }

  async dispose(): Promise<void> {
    this.collecting = false;
    this.onFrames = null;
    try {
      this.worklet?.port.postMessage({ type: 'active', value: false });
      this.worklet?.disconnect();
      this.analyser?.disconnect();
      this.gain?.disconnect();
      this.source?.disconnect();
      this.stream?.getTracks().forEach((track) => track.stop());
      await this.context?.close();
    } catch {
      // Teardown is best-effort; a failure here must not block the UI.
    }
    this.context = null;
    this.stream = null;
    this.worklet = null;
    this.analyser = null;
    this.gain = null;
    this.source = null;
  }
}

function decodeFrames(data: Float32Array): Frame[] {
  const count = data.length / FEATURES_PER_FRAME;
  const frames: Frame[] = new Array(count);
  for (let i = 0; i < count; i += 1) {
    const o = i * FEATURES_PER_FRAME;
    frames[i] = {
      tMs: data[o],
      dbfs: data[o + 1],
      zcr: data[o + 2],
      f0: data[o + 3],
      f0Confidence: data[o + 4],
      centroid: data[o + 5],
    };
  }
  return frames;
}

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
