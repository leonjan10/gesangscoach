import { describe, expect, it } from 'vitest';
import { detectOnsets, scoreGlide, scoreMelody, scoreRhythm, scoreSustain, stableExtremes, type Frame, type TargetNote } from './scoring';

function framesFor(notes: { midi: number | null; dur: number }[], opts: { offset?: number; detune?: number; jitter?: number } = {}) {
  const frames: Frame[] = [];
  let t = 0;
  const off = opts.offset ?? 0;
  for (let i = 0; i < Math.round(off / 0.025); i++) frames.push({ t: i * 0.025, midi: null, db: -80 });
  t = off;
  for (const n of notes) {
    const end = t + n.dur;
    for (; t < end; t += 0.025) {
      const j = opts.jitter ? Math.sin(t * 37) * opts.jitter : 0;
      frames.push({ t, midi: n.midi === null ? null : n.midi + (opts.detune ?? 0) + j, db: n.midi === null ? -80 : -20 });
    }
  }
  return frames;
}

const targets: TargetNote[] = [
  { midi: 60, start: 0, end: 1 },
  { midi: 62, start: 1, end: 2 },
  { midi: 64, start: 2, end: 3 },
];

describe('scoreMelody', () => {
  it('gives a high score for exact singing', () => {
    const r = scoreMelody(framesFor([{ midi: 60, dur: 1 }, { midi: 62, dur: 1 }, { midi: 64, dur: 1 }]), targets);
    expect(r.score).toBeGreaterThan(90);
    expect(r.notes.every((n) => n.verdict === 'getroffen')).toBe(true);
  });

  it('compensates a reaction delay', () => {
    const r = scoreMelody(framesFor([{ midi: 60, dur: 1 }, { midi: 62, dur: 1 }, { midi: 64, dur: 1 }], { offset: 0.3 }), targets);
    expect(r.score).toBeGreaterThan(85);
    expect(r.offset).toBeCloseTo(0.3, 1);
  });

  it('detects sharp singing', () => {
    const r = scoreMelody(framesFor([{ midi: 60, dur: 1 }, { midi: 62, dur: 1 }, { midi: 64, dur: 1 }], { detune: 0.5 }), targets);
    expect(r.notes.every((n) => n.verdict === 'zu hoch')).toBe(true);
    expect(r.score).toBeLessThan(70);
  });

  it('detects flat singing', () => {
    const r = scoreMelody(framesFor([{ midi: 60, dur: 1 }, { midi: 62, dur: 1 }, { midi: 64, dur: 1 }], { detune: -0.6 }), targets);
    expect(r.notes[0].verdict).toBe('zu tief');
  });

  it('recognises octave displacement', () => {
    const r = scoreMelody(framesFor([{ midi: 48, dur: 1 }, { midi: 50, dur: 1 }, { midi: 52, dur: 1 }]), targets);
    expect(r.notes[0].verdict).toBe('Oktave verschoben');
  });

  it('flags missing notes', () => {
    const r = scoreMelody(framesFor([{ midi: null, dur: 3 }]), targets);
    expect(r.score).toBe(0);
    expect(r.notes[0].verdict).toBe('nicht gesungen');
  });

  it('flags unstable notes', () => {
    const r = scoreMelody(framesFor([{ midi: 60, dur: 1 }, { midi: 62, dur: 1 }, { midi: 64, dur: 1 }], { jitter: 0.6 }), targets);
    expect(r.stability).toBeLessThan(50);
  });
});

describe('scoreSustain', () => {
  it('measures duration and steadiness', () => {
    const r = scoreSustain(framesFor([{ midi: 57, dur: 8 }]), 57);
    expect(r.duration).toBeGreaterThan(7.8);
    expect(r.stabilityCents!).toBeLessThan(1);
  });
  it('tolerates very short gaps', () => {
    const f = framesFor([{ midi: 57, dur: 3 }, { midi: null, dur: 0.1 }, { midi: 57, dur: 3 }]);
    expect(scoreSustain(f, 57).duration).toBeGreaterThan(5.9);
  });
});

describe('scoreGlide', () => {
  it('measures span and detects breaks', () => {
    const frames: Frame[] = [];
    for (let i = 0; i < 200; i++) {
      let m = 48 + i * 0.12;
      if (i > 100) m += 3; // register "crack"
      frames.push({ t: i * 0.025, midi: m, db: -20 });
    }
    const r = scoreGlide(frames);
    expect(r.span).toBeGreaterThan(25);
    expect(r.breaks.length).toBe(1);
    expect(r.smoothness).toBeLessThan(100);
  });
});

describe('stableExtremes', () => {
  it('ignores short glitches and finds held extremes', () => {
    const f = framesFor([{ midi: 50, dur: 0.5 }, { midi: 40, dur: 0.05 }, { midi: 52, dur: 0.6 }, { midi: 70, dur: 0.1 }, { midi: 64, dur: 0.4 }]);
    const r = stableExtremes(f);
    expect(r.low).toBeCloseTo(50, 0);
    expect(r.high).toBeCloseTo(64, 0);
  });
  it('handles a slow glide (counts the plateau, not the passing tones)', () => {
    const frames: Frame[] = [];
    for (let i = 0; i < 80; i++) frames.push({ t: i * 0.025, midi: 55 - i * 0.1, db: -20 });
    for (let i = 80; i < 120; i++) frames.push({ t: i * 0.025, midi: 47, db: -20 });
    expect(stableExtremes(frames).low).toBeCloseTo(47, 0);
  });
});

describe('rhythm', () => {
  it('detects onsets and scores timing', () => {
    const frames: Frame[] = [];
    const beats = [0.5, 1.0, 1.5, 2.0];
    for (let t = 0; t < 2.5; t += 0.01) {
      const on = beats.some((b) => t >= b + 0.05 && t < b + 0.25);
      frames.push({ t, midi: on ? 60 : null, db: on ? -15 : -70 });
    }
    const onsets = detectOnsets(frames);
    expect(onsets.length).toBe(4);
    const r = scoreRhythm(onsets, beats);
    expect(r.hits).toBe(4);
    expect(r.score).toBeGreaterThan(80);
  });
});
