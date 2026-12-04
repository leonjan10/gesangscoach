/**
 * Instrument synthesis with the Web Audio API – no samples, no network, works offline.
 * - "piano": additive partials with slightly stretched overtones and exponential decay
 * - "soft": sine + octave, gentle attack – easier to match for beginners
 * - "synth": filtered sawtooth pad, sustained (good for holding notes)
 */
import { engine } from './engine';
import { midiToFreq } from './music';

export type Instrument = 'piano' | 'soft' | 'synth';

let defaultInstrument: Instrument = 'piano';
let masterVolume = 0.8;

export function setDefaultInstrument(i: Instrument) {
  defaultInstrument = i;
}
export function setMasterVolume(v: number) {
  masterVolume = v;
}

let master: GainNode | null = null;
function out(): GainNode {
  const ctx = engine.getContext();
  if (!master || master.context !== ctx) {
    master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12;
    master.connect(comp).connect(ctx.destination);
  }
  master.gain.value = masterVolume;
  return master;
}

const active = new Set<AudioScheduledSourceNode>();

export function stopAll() {
  active.forEach((n) => {
    try {
      n.stop();
    } catch {
      /* noop */
    }
  });
  active.clear();
}

function track(n: AudioScheduledSourceNode) {
  active.add(n);
  n.onended = () => active.delete(n);
}

/** Schedule one note. `when` is AudioContext time (seconds). */
export function playNote(
  midi: number,
  when = 0,
  duration = 0.8,
  instrument: Instrument = defaultInstrument,
  velocity = 0.8,
) {
  const ctx = engine.getContext();
  const t = Math.max(when, ctx.currentTime + 0.01);
  const f = midiToFreq(midi);
  engine.followNote(f, t, duration); // no-op outside ?testsignal=follow
  const g = ctx.createGain();
  g.connect(out());

  if (instrument === 'piano') {
    const partials = [1, 0.5, 0.32, 0.18, 0.12, 0.06, 0.04];
    const decay = Math.max(0.6, 2.8 - (midi - 48) * 0.03);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(velocity * 0.35, t + 0.005);
    g.gain.exponentialRampToValueAtTime(velocity * 0.12, t + 0.25);
    g.gain.exponentialRampToValueAtTime(0.0008, t + Math.max(duration, 0.3) + decay * 0.6);
    const end = t + Math.max(duration, 0.3) + decay * 0.6 + 0.05;
    partials.forEach((a, i) => {
      const o = ctx.createOscillator();
      const n = i + 1;
      o.frequency.value = f * n * (1 + 0.0004 * n * n); // slight inharmonicity
      const pg = ctx.createGain();
      pg.gain.setValueAtTime(a, t);
      pg.gain.exponentialRampToValueAtTime(Math.max(0.0001, a * 0.2), t + 0.4 + 1 / n);
      o.connect(pg).connect(g);
      o.start(t);
      o.stop(end);
      track(o);
    });
  } else if (instrument === 'soft') {
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(velocity * 0.3, t + 0.06);
    g.gain.setValueAtTime(velocity * 0.3, t + duration);
    g.gain.linearRampToValueAtTime(0, t + duration + 0.15);
    [1, 2].forEach((n, i) => {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f * n;
      const pg = ctx.createGain();
      pg.gain.value = i === 0 ? 1 : 0.15;
      o.connect(pg).connect(g);
      o.start(t);
      o.stop(t + duration + 0.2);
      track(o);
    });
  } else {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = f;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = Math.min(4000, f * 4);
    lp.Q.value = 0.5;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(velocity * 0.14, t + 0.08);
    g.gain.setValueAtTime(velocity * 0.14, t + duration);
    g.gain.linearRampToValueAtTime(0, t + duration + 0.2);
    o.connect(lp).connect(g);
    o.start(t);
    o.stop(t + duration + 0.25);
    track(o);
  }
}

/** Short metronome click. accent = first beat. */
export function click(when: number, accent = false) {
  const ctx = engine.getContext();
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  // above the pitch detector's range, so clicks are never mistaken for singing
  o.frequency.value = accent ? 2600 : 2000;
  g.gain.setValueAtTime(0.0001, when);
  g.gain.exponentialRampToValueAtTime(0.4, when + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, when + 0.05);
  o.connect(g).connect(out());
  o.start(when);
  o.stop(when + 0.06);
  track(o);
}

export interface SeqNote {
  midi: number | null; // null = rest
  beats: number;
}

/**
 * Play a sequence. Returns timing info so callers can align the target line
 * with the audio: `startAt` is AudioContext time of the first note.
 */
export function playSequence(
  notes: SeqNote[],
  bpm: number,
  opts: { instrument?: Instrument; countIn?: number; legato?: boolean; startDelay?: number } = {},
) {
  const ctx = engine.getContext();
  const beat = 60 / bpm;
  let t = ctx.currentTime + (opts.startDelay ?? 0.15);
  const countIn = opts.countIn ?? 0;
  for (let i = 0; i < countIn; i++) click(t + i * beat, i === 0);
  t += countIn * beat;
  const startAt = t;
  for (const n of notes) {
    const dur = n.beats * beat;
    if (n.midi !== null) playNote(n.midi, t, opts.legato ? dur : dur * 0.9, opts.instrument);
    t += dur;
  }
  return { startAt, endAt: t, beatSec: beat };
}

/** Play a chord (array of midi). */
export function playChord(midis: number[], when = 0, duration = 1.2, instrument: Instrument = defaultInstrument) {
  midis.forEach((m) => playNote(m, when, duration, instrument, 0.5));
}

/** Seconds from now until AudioContext time `t`. */
export function secondsUntil(t: number) {
  return Math.max(0, t - engine.getContext().currentTime);
}
