/**
 * Recording via MediaRecorder on the shared mic stream (Android Chrome: webm/opus).
 * Also collects the pitch track while recording so every recording gets
 * measurable values (range, stability, intonation) without re-analysis.
 */
import { engine, type PitchFrame } from './engine';
import { median, stdDev, mean, freqToMidi } from './music';
import { detectPitch, DEFAULT_PITCH_OPTIONS } from './pitch';
import type { PitchSummary } from '../data/types';

export class VoiceRecorder {
  private rec: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private unsub: (() => void) | null = null;
  private track: (number | null)[] = [];
  private lastSampleT = -Infinity;
  private startedAt = 0;
  mimeType = '';

  static isSupported() {
    return typeof MediaRecorder !== 'undefined';
  }

  /** Mic must already be acquired via engine.acquire(). */
  start() {
    const stream = engine.getStream();
    if (!stream) throw new Error('Kein Mikrofon-Stream aktiv.');
    const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
    this.mimeType = candidates.find((c) => MediaRecorder.isTypeSupported?.(c)) ?? '';
    this.rec = new MediaRecorder(stream, this.mimeType ? { mimeType: this.mimeType } : undefined);
    this.chunks = [];
    this.track = [];
    this.lastSampleT = -Infinity;
    this.rec.ondataavailable = (e) => e.data.size && this.chunks.push(e.data);
    this.rec.start(500);
    this.startedAt = performance.now();
    this.unsub = engine.onFrame((f: PitchFrame) => {
      if (f.t - this.lastSampleT >= 50) {
        this.track.push(f.midi === null ? null : Math.round(f.midi * 100) / 100);
        this.lastSampleT = f.t;
      }
    });
  }

  get recording() {
    return this.rec?.state === 'recording';
  }

  async stop(): Promise<{ blob: Blob; durationSec: number; pitchTrack: (number | null)[]; mimeType: string }> {
    const rec = this.rec;
    this.unsub?.();
    this.unsub = null;
    if (!rec) throw new Error('Keine Aufnahme aktiv.');
    const done = new Promise<void>((res) => (rec.onstop = () => res()));
    if (rec.state !== 'inactive') rec.stop();
    await done;
    const blob = new Blob(this.chunks, { type: rec.mimeType || this.mimeType || 'audio/webm' });
    this.rec = null;
    return {
      blob,
      durationSec: (performance.now() - this.startedAt) / 1000,
      pitchTrack: this.track,
      mimeType: blob.type,
    };
  }

  cancel() {
    this.unsub?.();
    if (this.rec && this.rec.state !== 'inactive') this.rec.stop();
    this.rec = null;
  }
}

/** Measurable summary of a pitch track (MIDI values, null = unvoiced). */
export function summarizeTrack(track: (number | null)[]): PitchSummary {
  const voiced = track.filter((m): m is number => m !== null);
  if (voiced.length < 5) {
    return { voicedRatio: track.length ? voiced.length / track.length : 0, lowest: null, highest: null, medianMidi: null, meanCentsToNearest: null, stabilityCents: null };
  }
  const sorted = [...voiced].sort((a, b) => a - b);
  // robust extremes: 3rd / 97th percentile so single glitches don't count as range
  const lo = sorted[Math.floor(sorted.length * 0.03)];
  const hi = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.97))];
  // "stable segments": runs where consecutive values differ < 0.5 semitone
  const segments: number[][] = [];
  let cur: number[] = [];
  for (const m of track) {
    if (m !== null && cur.length && Math.abs(m - cur[cur.length - 1]) < 0.5) cur.push(m);
    else {
      if (cur.length >= 6) segments.push(cur);
      cur = m !== null ? [m] : [];
    }
  }
  if (cur.length >= 6) segments.push(cur);
  const centsNearest = segments.map((s) => {
    const md = median(s);
    return Math.abs(md - Math.round(md)) * 100;
  });
  const stab = segments.map((s) => stdDev(s) * 100);
  return {
    voicedRatio: voiced.length / track.length,
    lowest: Math.round(lo * 10) / 10,
    highest: Math.round(hi * 10) / 10,
    medianMidi: median(voiced),
    meanCentsToNearest: centsNearest.length ? mean(centsNearest) : null,
    stabilityCents: stab.length ? mean(stab) : null,
  };
}

/** Decode any browser-playable audio blob and encode it as 16-bit PCM WAV. */
export async function blobToWav(blob: Blob): Promise<Blob> {
  const ctx = engine.getContext();
  const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
  return encodeWav(buf.getChannelData(0), buf.sampleRate);
}

export function encodeWav(samples: Float32Array, sampleRate: number): Blob {
  const bytes = 44 + samples.length * 2;
  const view = new DataView(new ArrayBuffer(bytes));
  const w = (o: number, s: string) => [...s].forEach((c, i) => view.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF');
  view.setUint32(4, bytes - 8, true);
  w(8, 'WAVE');
  w(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  w(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([view], { type: 'audio/wav' });
}

/**
 * Offline pitch analysis of an audio file (only meaningful for monophonic
 * material, e.g. a cappella / isolated vocals or your own recording).
 */
export async function analyzeFilePitch(
  blob: Blob,
  startSec = 0,
  endSec?: number,
  onProgress?: (p: number) => void,
): Promise<{ track: (number | null)[]; hop: number; voicedRatio: number }> {
  const ctx = engine.getContext();
  const audio = await ctx.decodeAudioData(await blob.arrayBuffer());
  const data = audio.getChannelData(0);
  const sr = audio.sampleRate;
  const hop = 0.05;
  const win = 2048;
  const s0 = Math.floor(startSec * sr);
  const s1 = Math.min(data.length - win, Math.floor((endSec ?? audio.duration) * sr));
  const track: (number | null)[] = [];
  const frame = new Float32Array(win);
  const total = Math.max(1, s1 - s0);
  for (let i = s0; i < s1; i += Math.floor(hop * sr)) {
    frame.set(data.subarray(i, i + win));
    const r = detectPitch(frame, sr, { ...DEFAULT_PITCH_OPTIONS, minClarity: 0.85 });
    track.push(r.freq ? Math.round(freqToMidi(r.freq) * 100) / 100 : null);
    if (track.length % 200 === 0) {
      onProgress?.((i - s0) / total);
      await new Promise((r2) => setTimeout(r2, 0)); // keep UI responsive
    }
  }
  const voiced = track.filter((t) => t !== null).length;
  return { track, hop, voicedRatio: track.length ? voiced / track.length : 0 };
}
