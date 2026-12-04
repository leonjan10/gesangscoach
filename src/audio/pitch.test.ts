import { describe, expect, it } from 'vitest';
import { detectPitch, PitchSmoother } from './pitch';
import { centsOff, freqToMidi, midiToFreq, midiToName, nameToMidi } from './music';

const SR = 48000;
const N = 2048;

function voiceLike(freq: number, opts: { harmonics?: number[]; noise?: number; amp?: number } = {}) {
  const harmonics = opts.harmonics ?? [1, 0.6, 0.4, 0.25, 0.15];
  const amp = opts.amp ?? 0.3;
  const buf = new Float32Array(N);
  let seed = 1;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647 - 0.5;
  };
  for (let i = 0; i < N; i++) {
    let v = 0;
    harmonics.forEach((a, h) => (v += a * Math.sin((2 * Math.PI * freq * (h + 1) * i) / SR)));
    buf[i] = amp * (v / harmonics.length) + (opts.noise ?? 0) * rnd();
  }
  return buf;
}

describe('music helpers', () => {
  it('converts midi and frequency', () => {
    expect(midiToFreq(69)).toBeCloseTo(440);
    expect(freqToMidi(261.6256)).toBeCloseTo(60, 3);
    expect(centsOff(445, 69)).toBeCloseTo(19.56, 1);
  });
  it('names notes (German H)', () => {
    expect(midiToName(60)).toBe('C4');
    expect(midiToName(71)).toBe('H4');
    expect(nameToMidi('A4')).toBe(69);
    expect(nameToMidi('Bb3')).toBe(58);
    expect(nameToMidi('H3')).toBe(59);
  });
});

describe('YIN pitch detection', () => {
  for (const f of [82.41, 110, 146.83, 220, 329.63, 440, 659.25, 880]) {
    it(`detects ${f} Hz within 5 cents`, () => {
      const r = detectPitch(voiceLike(f), SR);
      expect(r.freq).not.toBeNull();
      expect(Math.abs(1200 * Math.log2(r.freq! / f))).toBeLessThan(5);
    });
  }

  it('is not fooled by a weak fundamental (missing-fundamental-ish voice)', () => {
    const r = detectPitch(voiceLike(196, { harmonics: [0.2, 1, 0.7, 0.4] }), SR);
    expect(r.freq).not.toBeNull();
    expect(Math.abs(1200 * Math.log2(r.freq! / 196))).toBeLessThan(10);
  });

  it('works with moderate background noise', () => {
    const r = detectPitch(voiceLike(246.94, { noise: 0.05 }), SR);
    expect(r.freq).not.toBeNull();
    expect(Math.abs(1200 * Math.log2(r.freq! / 246.94))).toBeLessThan(10);
  });

  it('reports no pitch for silence', () => {
    expect(detectPitch(new Float32Array(N), SR).freq).toBeNull();
  });

  it('reports no pitch for pure noise', () => {
    const buf = voiceLike(200, { harmonics: [0], noise: 0.4 });
    expect(detectPitch(buf, SR).freq).toBeNull();
  });
});

describe('PitchSmoother', () => {
  it('needs confirmation frames and removes a single octave blip', () => {
    const s = new PitchSmoother(5, 2);
    expect(s.push(60)).toBeNull();
    expect(s.push(60)).toBe(60);
    s.push(60);
    s.push(60);
    expect(s.push(72)).toBe(60); // blip folded back
    expect(s.push(60)).toBe(60);
  });
  it('accepts a real, persistent octave jump', () => {
    const s = new PitchSmoother(5, 2);
    [60, 60, 60, 60].forEach((m) => s.push(m));
    s.push(72);
    s.push(72);
    s.push(72);
    expect(s.push(72)).toBe(72);
  });
  it('returns null on unvoiced frames', () => {
    const s = new PitchSmoother();
    s.push(60);
    s.push(60);
    expect(s.push(null)).toBeNull();
  });
});
