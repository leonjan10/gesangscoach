/**
 * Pitch detection based on the YIN algorithm (de Cheveigné & Kawahara, 2002).
 *
 * Why YIN: it is robust against the typical "octave too low" error of plain
 * autocorrelation, cheap enough to run ~40x per second in JavaScript on a
 * phone, needs no model download and works fully offline.
 *
 * Steps per frame:
 *  1. Volume gate (RMS) – silence/noise is never reported as a pitch.
 *  2. Difference function d(tau) and cumulative mean normalised difference.
 *  3. Absolute threshold: first dip below `threshold`, refined to its local minimum.
 *  4. Parabolic interpolation for sub-sample precision.
 *  5. "clarity" = 1 - cmnd(tau). Low clarity => unreliable => no pitch reported.
 */

export interface PitchResult {
  /** Fundamental frequency in Hz, or null if no reliable pitch. */
  freq: number | null;
  /** 0..1, how periodic the frame is (1 = perfectly periodic). */
  clarity: number;
  /** Root mean square amplitude of the frame (0..1). */
  rms: number;
}

export interface PitchOptions {
  minFreq: number;
  maxFreq: number;
  threshold: number;
  minRms: number;
  minClarity: number;
}

export const DEFAULT_PITCH_OPTIONS: PitchOptions = {
  minFreq: 60, // ~B1, below every realistic singing voice
  maxFreq: 1100, // ~C#6, above that phone mics + YIN get unreliable for voice
  threshold: 0.15,
  minRms: 0.008,
  minClarity: 0.8,
};

export function rmsOf(buf: Float32Array): number {
  let s = 0;
  for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
  return Math.sqrt(s / buf.length);
}

/** Scratch buffer reused between calls to avoid GC pressure on mobile. */
let scratch = new Float32Array(0);

export function detectPitch(
  buf: Float32Array,
  sampleRate: number,
  opts: PitchOptions = DEFAULT_PITCH_OPTIONS,
): PitchResult {
  const rms = rmsOf(buf);
  if (rms < opts.minRms) return { freq: null, clarity: 0, rms };

  const tauMin = Math.max(2, Math.floor(sampleRate / opts.maxFreq));
  const tauMax = Math.min(Math.floor(sampleRate / opts.minFreq), Math.floor(buf.length / 2));
  const W = buf.length - tauMax;
  if (W <= 0 || tauMax <= tauMin) return { freq: null, clarity: 0, rms };

  if (scratch.length < tauMax + 1) scratch = new Float32Array(tauMax + 1);
  const d = scratch;

  // Difference function
  d[0] = 0;
  for (let tau = 1; tau <= tauMax; tau++) {
    let sum = 0;
    for (let i = 0; i < W; i++) {
      const delta = buf[i] - buf[i + tau];
      sum += delta * delta;
    }
    d[tau] = sum;
  }

  // Cumulative mean normalised difference
  let running = 0;
  d[0] = 1;
  for (let tau = 1; tau <= tauMax; tau++) {
    running += d[tau];
    d[tau] = running === 0 ? 1 : (d[tau] * tau) / running;
  }

  // Absolute threshold
  let tauEst = -1;
  for (let tau = tauMin; tau <= tauMax; tau++) {
    if (d[tau] < opts.threshold) {
      while (tau + 1 <= tauMax && d[tau + 1] < d[tau]) tau++;
      tauEst = tau;
      break;
    }
  }
  // Fallback: global minimum (only accepted if clarity is still high enough)
  if (tauEst === -1) {
    let best = Infinity;
    for (let tau = tauMin; tau <= tauMax; tau++) {
      if (d[tau] < best) {
        best = d[tau];
        tauEst = tau;
      }
    }
  }
  const clarity = Math.max(0, 1 - d[tauEst]);
  if (clarity < opts.minClarity) return { freq: null, clarity, rms };

  // Parabolic interpolation
  let betterTau = tauEst;
  if (tauEst > 1 && tauEst < tauMax) {
    const s0 = d[tauEst - 1];
    const s1 = d[tauEst];
    const s2 = d[tauEst + 1];
    const denom = 2 * (2 * s1 - s2 - s0);
    if (denom !== 0) betterTau = tauEst + (s2 - s0) / denom;
  }
  const freq = sampleRate / betterTau;
  if (freq < opts.minFreq || freq > opts.maxFreq) return { freq: null, clarity, rms };
  return { freq, clarity, rms };
}

/**
 * Post-processing for a live stream of frames:
 * - requires `confirmFrames` consecutive voiced frames before reporting (kills blips)
 * - median filter over the last voiced values (kills single octave jumps)
 * - holds nothing: as soon as frames are unvoiced, output is null.
 */
export class PitchSmoother {
  private history: number[] = [];
  private voicedRun = 0;
  private octaveSuspect = 0;
  constructor(
    private size = 5,
    private confirmFrames = 2,
  ) {}

  reset() {
    this.history = [];
    this.voicedRun = 0;
  }

  /** midi in, smoothed midi (or null) out */
  push(midi: number | null): number | null {
    if (midi === null) {
      this.voicedRun = 0;
      // keep a little history so a 1-frame dropout does not restart everything
      if (this.history.length > 2) this.history = this.history.slice(-2);
      return null;
    }
    const last = this.history[this.history.length - 1];
    // Short octave errors: if the value jumps ~12 semitones away from a stable
    // last value, fold it back for up to 2 frames. If the jump persists, it is
    // real (e.g. an octave interval) and gets accepted.
    if (last !== undefined && this.voicedRun >= 3) {
      const diff = midi - last;
      if (Math.abs(Math.abs(diff) - 12) < 0.6) {
        this.octaveSuspect++;
        if (this.octaveSuspect <= 2) midi = midi - Math.sign(diff) * 12;
        else {
          this.history = [];
          this.octaveSuspect = 0;
        }
      } else this.octaveSuspect = 0;
    }
    this.voicedRun++;
    this.history.push(midi);
    if (this.history.length > this.size) this.history.shift();
    if (this.voicedRun < this.confirmFrames) return null;
    const sorted = [...this.history].sort((a, b) => a - b);
    return sorted[sorted.length >> 1];
  }
}

/** dBFS of an RMS value, floored at -100. */
export function rmsToDb(rms: number): number {
  return rms > 0 ? Math.max(-100, 20 * Math.log10(rms)) : -100;
}
