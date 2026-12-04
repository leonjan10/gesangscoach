/**
 * Music helpers: MIDI <-> frequency <-> note names, cents, scales, intervals.
 * All pitch math in the app goes through these functions.
 */

export const NOTE_NAMES_DE = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'H'];
export const NOTE_NAMES_EN = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

let referenceA4 = 440;
let useGermanNames = true;

export function setReferenceA4(hz: number) {
  referenceA4 = hz;
}
export function getReferenceA4() {
  return referenceA4;
}
export function setGermanNoteNames(on: boolean) {
  useGermanNames = on;
}

export function midiToFreq(midi: number): number {
  return referenceA4 * Math.pow(2, (midi - 69) / 12);
}

export function freqToMidi(freq: number): number {
  return 69 + 12 * Math.log2(freq / referenceA4);
}

/** Cents of `freq` relative to the frequency of `targetMidi` (positive = too high). */
export function centsOff(freq: number, targetMidi: number): number {
  return 1200 * Math.log2(freq / midiToFreq(targetMidi));
}

export function midiToName(midi: number, withOctave = true): string {
  const m = Math.round(midi);
  const names = useGermanNames ? NOTE_NAMES_DE : NOTE_NAMES_EN;
  const name = names[((m % 12) + 12) % 12];
  const octave = Math.floor(m / 12) - 1;
  return withOctave ? `${name}${octave}` : name;
}

/** Parse names like "C4", "F#3", "Bb2", "H3". Returns MIDI or null. */
export function nameToMidi(name: string): number | null {
  const m = /^([A-Ha-h])([#b]?)(-?\d)$/.exec(name.trim());
  if (!m) return null;
  const letter = m[1].toUpperCase();
  const base: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11, H: 11 };
  let pc = base[letter];
  if (m[2] === '#') pc += 1;
  if (m[2] === 'b') pc -= 1;
  return (parseInt(m[3], 10) + 1) * 12 + pc;
}

export const SCALES: Record<string, { name: string; steps: number[] }> = {
  major: { name: 'Dur', steps: [0, 2, 4, 5, 7, 9, 11, 12] },
  minor: { name: 'Moll (natürlich)', steps: [0, 2, 3, 5, 7, 8, 10, 12] },
  pentatonic: { name: 'Dur-Pentatonik', steps: [0, 2, 4, 7, 9, 12] },
  minorPentatonic: { name: 'Moll-Pentatonik', steps: [0, 3, 5, 7, 10, 12] },
};

export const INTERVALS: { semitones: number; name: string; short: string }[] = [
  { semitones: 0, name: 'Prime', short: 'P1' },
  { semitones: 1, name: 'kleine Sekunde', short: 'k2' },
  { semitones: 2, name: 'große Sekunde', short: 'g2' },
  { semitones: 3, name: 'kleine Terz', short: 'k3' },
  { semitones: 4, name: 'große Terz', short: 'g3' },
  { semitones: 5, name: 'Quarte', short: 'P4' },
  { semitones: 6, name: 'Tritonus', short: 'TT' },
  { semitones: 7, name: 'Quinte', short: 'P5' },
  { semitones: 8, name: 'kleine Sexte', short: 'k6' },
  { semitones: 9, name: 'große Sexte', short: 'g6' },
  { semitones: 10, name: 'kleine Septime', short: 'k7' },
  { semitones: 11, name: 'große Septime', short: 'g7' },
  { semitones: 12, name: 'Oktave', short: 'P8' },
];

export function intervalName(semitones: number): string {
  const s = Math.abs(semitones);
  if (s <= 12) return INTERVALS[s].name;
  return `${s} Halbtöne`;
}

/** Key names for the key picker (root pitch classes). */
export const KEYS = NOTE_NAMES_DE.map((_, pc) => pc);

export function pitchClassName(pc: number): string {
  return (useGermanNames ? NOTE_NAMES_DE : NOTE_NAMES_EN)[((pc % 12) + 12) % 12];
}

export function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}

export function median(values: number[]): number {
  if (values.length === 0) return NaN;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export function mean(values: number[]): number {
  if (values.length === 0) return NaN;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

export function stdDev(values: number[]): number {
  if (values.length < 2) return 0;
  const m = mean(values);
  return Math.sqrt(values.reduce((a, b) => a + (b - m) * (b - m), 0) / (values.length - 1));
}

export function percentile(values: number[], p: number): number {
  if (values.length === 0) return NaN;
  const s = [...values].sort((a, b) => a - b);
  const idx = clamp((p / 100) * (s.length - 1), 0, s.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return s[lo] + (s[hi] - s[lo]) * (idx - lo);
}
