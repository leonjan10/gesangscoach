/**
 * Exercise library. Each exercise generates concrete target notes from
 * (level, the singer's comfortable range, key). Levels 1..5 increase
 * range, speed, interval size and length – never into the extreme range.
 */
import type { SkillKey } from '../data/types';
import { SCALES } from '../audio/music';

export type ExerciseKind = 'melody' | 'sustain' | 'glide' | 'rhythm' | 'dynamics' | 'free';

export type Category = 'Aufwärmen' | 'Tonhöhe' | 'Intervalle' | 'Tonleitern' | 'Melodien' | 'Atem & Halten' | 'Beweglichkeit' | 'Register' | 'Rhythmus' | 'Ausdruck';

export interface RangeCtx {
  low: number; // comfortable low MIDI
  high: number; // comfortable high MIDI
  /** root pitch class 0..11, or null = auto */
  keyPc: number | null;
  seed: number;
}

export interface GeneratedTask {
  notes: { midi: number | null; beats: number }[];
  bpm: number;
  /** listen first, then sing (true) – or sing along with guide tone (false) */
  listenFirst: boolean;
  /** play guide tone while singing */
  guide: boolean;
  /** for sustain: target note + suggested seconds */
  sustain?: { midi: number; seconds: number };
  glide?: { from: number; to: number; seconds: number };
  rhythm?: { pattern: number[]; midi: number }; // beat offsets
  dynamics?: { midi: number };
  description: string;
}

export interface Exercise {
  id: string;
  title: string;
  category: Category;
  kind: ExerciseKind;
  skills: SkillKey[];
  minutes: number;
  summary: string;
  howTo: string[];
  maxLevel: number;
  generate: (level: number, r: RangeCtx) => GeneratedTask;
}

// ---------- helpers ----------
function rng(seed: number) {
  let s = seed % 2147483647 || 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

/** Pick a root so that `span` semitones above it fit into the comfortable range. */
export function pickRoot(r: RangeCtx, span: number, rand: () => number): number {
  const lo = r.low;
  const hi = Math.max(lo, r.high - span);
  if (r.keyPc !== null) {
    // nearest root with the wanted pitch class within [lo, hi]
    const cands: number[] = [];
    for (let m = lo - 12; m <= hi + 12; m++) if (((m % 12) + 12) % 12 === r.keyPc) cands.push(m);
    const inside = cands.filter((m) => m >= lo && m <= hi);
    if (inside.length) return inside[Math.floor(rand() * inside.length)];
    // otherwise closest to the middle of the range
    const mid = (lo + hi) / 2;
    return cands.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid))[0];
  }
  return Math.round(lo + rand() * (hi - lo));
}

const scaleNotes = (root: number, steps: number[]) => steps.map((s) => root + s);

// short public-domain/traditional style motifs (scale degrees in major, beats)
const MOTIFS: { name: string; deg: [number, number][] }[] = [
  { name: 'Aufwärts-Motiv', deg: [[0, 1], [2, 1], [4, 2]] },
  { name: 'Ruf', deg: [[4, 1], [2, 1], [0, 2]] },
  { name: 'Wiegenlied', deg: [[4, 1], [4, 1], [5, 1], [4, 1], [2, 2]] },
  { name: 'Kinderlied-Anfang', deg: [[0, 1], [1, 1], [2, 1], [3, 1], [4, 2], [4, 2]] },
  { name: 'Choral', deg: [[2, 1], [2, 1], [3, 1], [4, 1], [4, 1], [3, 1], [2, 1], [1, 1], [0, 2]] },
  { name: 'Sprung-Melodie', deg: [[0, 1], [4, 1], [2, 1], [5, 1], [4, 2]] },
  { name: 'Bogen', deg: [[0, 1], [2, 1], [4, 1], [7, 2], [4, 1], [2, 1], [0, 2]] },
  { name: 'Moll-Färbung', deg: [[0, 1], [2, 1], [3, 1], [2, 1], [0, 2]] },
  { name: 'Lange Phrase', deg: [[4, 1], [3, 1], [2, 1], [1, 1], [2, 1], [3, 1], [4, 1], [5, 1], [4, 2], [2, 2]] },
];
const MAJOR = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16];

// ---------- the library ----------
export const EXERCISES: Exercise[] = [
  {
    id: 'warmup-hum',
    title: 'Summen zum Aufwärmen',
    category: 'Aufwärmen',
    kind: 'melody',
    skills: ['stability', 'accuracy'],
    minutes: 3,
    summary: 'Sanftes Summen auf „mm“ in der Mitte deiner Stimme.',
    howTo: ['Lippen locker schließen, Zähne leicht geöffnet.', 'Auf „mm“ mitsummen – leise, ohne Druck.', 'Kiefer und Schultern locker lassen.'],
    maxLevel: 3,
    generate(level, r) {
      const rand = rng(r.seed);
      const mid = Math.round((r.low + r.high) / 2) - 3;
      const root = pickRoot({ ...r, low: Math.max(r.low, mid - 3), high: Math.min(r.high, mid + 6) }, 4, rand);
      const steps = level === 1 ? [0, 2, 4, 2, 0] : level === 2 ? [0, 2, 4, 5, 7, 5, 4, 2, 0] : [0, 4, 7, 4, 0, 4, 7, 12, 7, 4, 0];
      return {
        notes: steps.map((s, i) => ({ midi: root + s, beats: i === steps.length - 1 ? 2 : 1 })),
        bpm: 80,
        listenFirst: false,
        guide: true,
        description: 'Summe mit dem Klavier mit.',
      };
    },
  },
  {
    id: 'single-note',
    title: 'Einzelton nachsingen',
    category: 'Tonhöhe',
    kind: 'melody',
    skills: ['accuracy', 'ear'],
    minutes: 3,
    summary: 'Ein Ton wird vorgespielt – du singst ihn nach.',
    howTo: ['Hör den Ton genau an.', 'Stell ihn dir innerlich vor, bevor du singst.', 'Auf „a“ oder „u“ singen und 2 Sekunden halten.'],
    maxLevel: 5,
    generate(level, r) {
      const rand = rng(r.seed);
      const spread = [4, 7, 10, 14, 20][level - 1];
      const mid = (r.low + r.high) / 2;
      const midi = Math.round(Math.max(r.low, Math.min(r.high, mid - spread / 2 + rand() * spread)));
      return {
        notes: [{ midi, beats: 3 }],
        bpm: 80,
        listenFirst: true,
        guide: level <= 1,
        description: level <= 1 ? 'Ton hören, dann zusammen mit dem Ton singen.' : 'Ton hören, dann ohne Hilfe nachsingen.',
      };
    },
  },
  {
    id: 'two-notes',
    title: 'Zwei Töne nachsingen',
    category: 'Intervalle',
    kind: 'melody',
    skills: ['ear', 'accuracy', 'transitions'],
    minutes: 4,
    summary: 'Zwei aufeinanderfolgende Töne (ein Intervall) nachsingen.',
    howTo: ['Hör dir beide Töne an.', 'Achte darauf, ob es nach oben oder unten geht.', 'Den zweiten Ton direkt ansteuern, nicht hinrutschen.'],
    maxLevel: 5,
    generate(level, r) {
      const rand = rng(r.seed);
      const pool = [[2, 4], [2, 3, 4, 5], [3, 4, 5, 7], [5, 7, 8, 9], [7, 9, 10, 12]][level - 1];
      const iv = pool[Math.floor(rand() * pool.length)] * (rand() < 0.5 ? 1 : -1);
      const root = pickRoot({ ...r, low: r.low + Math.max(0, -iv), high: r.high - Math.max(0, iv) }, 0, rand);
      return {
        notes: [{ midi: root, beats: 2 }, { midi: root + iv, beats: 2 }],
        bpm: 80,
        listenFirst: true,
        guide: false,
        description: `Intervall: ${iv > 0 ? 'aufwärts' : 'abwärts'}`,
      };
    },
  },
  {
    id: 'scale-5',
    title: 'Fünfton-Leiter',
    category: 'Tonleitern',
    kind: 'melody',
    skills: ['accuracy', 'transitions', 'agility'],
    minutes: 4,
    summary: '1-2-3-4-5-4-3-2-1 auf und ab – die Grundübung schlechthin.',
    howTo: ['Auf „no“ oder „la“ singen.', 'Jeder Ton sauber und gleich lang.', 'Oben nicht lauter werden – Luft gleichmäßig.'],
    maxLevel: 5,
    generate(level, r) {
      const rand = rng(r.seed);
      const minor = level >= 3 && rand() < 0.4;
      const steps = minor ? [0, 2, 3, 5, 7, 5, 3, 2, 0] : [0, 2, 4, 5, 7, 5, 4, 2, 0];
      const root = pickRoot(r, 7, rand);
      return {
        notes: steps.map((s, i) => ({ midi: root + s, beats: i === steps.length - 1 ? 2 : 1 })),
        bpm: [70, 85, 100, 120, 140][level - 1],
        listenFirst: level >= 3,
        guide: level <= 2,
        description: `${minor ? 'Moll' : 'Dur'}-Fünftonleiter`,
      };
    },
  },
  {
    id: 'scale-octave',
    title: 'Tonleiter über eine Oktave',
    category: 'Tonleitern',
    kind: 'melody',
    skills: ['accuracy', 'range', 'transitions'],
    minutes: 5,
    summary: 'Ganze Dur- oder Molltonleiter auf und ab.',
    howTo: ['Ruhig atmen, vor dem Start tief einatmen.', 'Bei Bedarf in der Mitte nachatmen.', 'Oben leicht bleiben, nicht drücken.'],
    maxLevel: 5,
    generate(level, r) {
      const rand = rng(r.seed);
      const scale = level >= 3 && rand() < 0.5 ? SCALES.minor.steps : SCALES.major.steps;
      const up = scaleNotes(0, scale);
      const steps = [...up, ...up.slice(0, -1).reverse()];
      const root = pickRoot(r, 12, rand);
      return {
        notes: steps.map((s, i) => ({ midi: root + s, beats: i === steps.length - 1 ? 2 : 1 })),
        bpm: [60, 75, 90, 105, 120][level - 1],
        listenFirst: level >= 4,
        guide: level <= 3,
        description: scale === SCALES.minor.steps ? 'Moll-Tonleiter' : 'Dur-Tonleiter',
      };
    },
  },
  {
    id: 'arpeggio',
    title: 'Dreiklang (Arpeggio)',
    category: 'Intervalle',
    kind: 'melody',
    skills: ['ear', 'transitions', 'range'],
    minutes: 4,
    summary: '1-3-5-8-5-3-1: Sprünge sauber treffen.',
    howTo: ['Töne nicht verschleifen – jeden Sprung bewusst setzen.', 'Oberen Ton „von oben“ denken, dann wird er leichter.'],
    maxLevel: 5,
    generate(level, r) {
      const rand = rng(r.seed);
      const minor = rand() < 0.4;
      const third = minor ? 3 : 4;
      const steps = level <= 2 ? [0, third, 7, third, 0] : [0, third, 7, 12, 7, third, 0];
      const span = Math.max(...steps);
      const root = pickRoot(r, span, rand);
      return {
        notes: steps.map((s, i) => ({ midi: root + s, beats: i === steps.length - 1 ? 2 : 1 })),
        bpm: [65, 80, 90, 105, 120][level - 1],
        listenFirst: level >= 3,
        guide: level <= 2,
        description: `${minor ? 'Moll' : 'Dur'}-Dreiklang`,
      };
    },
  },
  {
    id: 'melody-echo',
    title: 'Melodie-Echo',
    category: 'Melodien',
    kind: 'melody',
    skills: ['ear', 'accuracy', 'transitions'],
    minutes: 5,
    summary: 'Kurze Melodien hören und als Echo nachsingen.',
    howTo: ['Erst nur zuhören, Melodie innerlich mitsingen.', 'Dann nachsingen – Rhythmus ist zweitrangig, Töne zählen.', 'Mit „Wiederholen“ kannst du die Melodie erneut hören.'],
    maxLevel: 5,
    generate(level, r) {
      const rand = rng(r.seed);
      const pool = MOTIFS.slice(0, [3, 5, 7, 8, 9][level - 1]);
      const motif = pool[Math.floor(rand() * pool.length)];
      const isMinor = motif.name === 'Moll-Färbung';
      const span = Math.max(...motif.deg.map(([d]) => (isMinor ? d : MAJOR[d])));
      const root = pickRoot(r, span, rand);
      return {
        notes: motif.deg.map(([d, b]) => ({ midi: root + (isMinor ? d : MAJOR[d]), beats: b })),
        bpm: [70, 80, 90, 100, 110][level - 1],
        listenFirst: true,
        guide: false,
        description: motif.name,
      };
    },
  },
  {
    id: 'random-melody',
    title: 'Neue Melodien (zufällig)',
    category: 'Melodien',
    kind: 'melody',
    skills: ['ear', 'accuracy'],
    minutes: 5,
    summary: 'Jedes Mal eine neue, zufällig erzeugte Melodie in der gewählten Tonart.',
    howTo: ['Die Melodie ist neu – du kannst sie nicht auswendig kennen.', 'Höre auf die Richtung: hoch, runter, gleich?'],
    maxLevel: 5,
    generate(level, r) {
      const rand = rng(r.seed);
      const len = [3, 4, 5, 6, 8][level - 1];
      const maxStep = [2, 2, 3, 4, 5][level - 1];
      const degs = [0];
      for (let i = 1; i < len; i++) {
        let d = degs[i - 1] + Math.round((rand() * 2 - 1) * maxStep);
        d = Math.max(0, Math.min(7, d));
        if (d === degs[i - 1] && level > 1) d = Math.min(7, d + 1);
        degs.push(d);
      }
      const span = Math.max(...degs.map((d) => MAJOR[d]));
      const root = pickRoot(r, span, rand);
      return {
        notes: degs.map((d, i) => ({ midi: root + MAJOR[d], beats: i === len - 1 ? 2 : 1 })),
        bpm: [70, 80, 90, 100, 110][level - 1],
        listenFirst: true,
        guide: false,
        description: `${len} Töne in Dur`,
      };
    },
  },
  {
    id: 'sustain',
    title: 'Ton lange halten',
    category: 'Atem & Halten',
    kind: 'sustain',
    skills: ['stability', 'breath'],
    minutes: 4,
    summary: 'Einen bequemen Ton ruhig und gleichmäßig halten.',
    howTo: ['Tief in den Bauch einatmen, Schultern bleiben unten.', 'Auf „u“ oder „a“ gleichmäßig und mittellaut singen.', 'Aufhören, bevor es eng wird – niemals pressen.'],
    maxLevel: 5,
    generate(level, r) {
      const rand = rng(r.seed);
      const mid = Math.round((r.low + r.high) / 2);
      const spread = [2, 4, 6, 8, 10][level - 1];
      const midi = Math.round(mid - 2 - spread / 2 + rand() * spread);
      const seconds = [6, 8, 10, 13, 16][level - 1];
      return {
        notes: [{ midi, beats: (seconds * 80) / 60 }],
        bpm: 80,
        listenFirst: true,
        guide: false,
        sustain: { midi, seconds },
        description: `Ziel: ${seconds} Sekunden ruhig halten`,
      };
    },
  },
  {
    id: 'messa-di-voce',
    title: 'An- und Abschwellen',
    category: 'Ausdruck',
    kind: 'dynamics',
    skills: ['dynamics', 'stability', 'breath'],
    minutes: 4,
    summary: 'Den gleichen Ton erst leise, dann kräftig singen – die Tonhöhe bleibt.',
    howTo: ['Erste Phase: leise (aber mit Ton, nicht hauchig).', 'Zweite Phase: kräftig, aber ohne zu schreien.', 'Die Tonhöhe soll sich dabei nicht ändern.'],
    maxLevel: 3,
    generate(level, r) {
      const midi = Math.round((r.low + r.high) / 2) - 2 + (level - 1);
      return { notes: [{ midi, beats: 4 }], bpm: 60, listenFirst: true, guide: false, dynamics: { midi }, description: 'leise → laut' };
    },
  },
  {
    id: 'siren',
    title: 'Sirene (Glissando)',
    category: 'Register',
    kind: 'glide',
    skills: ['transitions', 'range'],
    minutes: 3,
    summary: 'Von tief nach hoch und zurück gleiten – ohne Bruch.',
    howTo: ['Auf „ng“ (wie in „Gong“) oder mit Lippenflattern gleiten.', 'Leise bleiben – dann sind Übergänge leichter.', 'Ein „Knacks“ ist normal; das Ziel ist, ihn kleiner zu machen.'],
    maxLevel: 5,
    generate(level, r) {
      const extra = level - 3; // level 4/5 = slightly beyond comfort
      const from = r.low + Math.max(0, 2 - level);
      const to = r.high + Math.min(2, Math.max(-2, extra));
      return {
        notes: [{ midi: from, beats: 1 }, { midi: to, beats: 1 }],
        bpm: 60,
        listenFirst: true,
        guide: false,
        glide: { from, to, seconds: [6, 5, 5, 4, 4][level - 1] },
        description: 'Tief → hoch → tief',
      };
    },
  },
  {
    id: 'agility-runs',
    title: 'Schnelle Läufe',
    category: 'Beweglichkeit',
    kind: 'melody',
    skills: ['agility', 'transitions', 'accuracy'],
    minutes: 4,
    summary: 'Kurze, schnelle Tonfolgen (1-2-3-2-1 …) sauber singen.',
    howTo: ['Auf „da“ oder „ga“ – leicht und locker.', 'Nicht lauter werden, wenn es schneller wird.', 'Erst langsam sauber, dann Tempo steigern.'],
    maxLevel: 5,
    generate(level, r) {
      const rand = rng(r.seed);
      const pattern = level <= 2 ? [0, 2, 4, 2, 0] : level <= 4 ? [0, 2, 4, 5, 7, 5, 4, 2, 0] : [0, 2, 4, 5, 7, 9, 7, 5, 4, 2, 0];
      const root = pickRoot(r, Math.max(...pattern), rand);
      return {
        notes: pattern.map((s, i) => ({ midi: root + s, beats: i === pattern.length - 1 ? 1 : 0.5 })),
        bpm: [70, 85, 95, 110, 125][level - 1],
        listenFirst: true,
        guide: level <= 2,
        description: 'Achtel-Läufe',
      };
    },
  },
  {
    id: 'octave-jumps',
    title: 'Kontrollierte Sprünge',
    category: 'Register',
    kind: 'melody',
    skills: ['transitions', 'range', 'ear'],
    minutes: 4,
    summary: 'Große Sprünge (Quinte, Oktave) treffen, ohne hinzurutschen.',
    howTo: ['Den oberen Ton leicht und klein denken.', 'Kiefer locker, nicht nach oben strecken.'],
    maxLevel: 5,
    generate(level, r) {
      const rand = rng(r.seed);
      const iv = [5, 7, 7, 9, 12][level - 1];
      const root = pickRoot(r, iv, rand);
      return {
        notes: [{ midi: root, beats: 1 }, { midi: root + iv, beats: 1 }, { midi: root, beats: 1 }, { midi: root + iv, beats: 2 }],
        bpm: [60, 70, 80, 90, 100][level - 1],
        listenFirst: true,
        guide: level <= 2,
        description: iv === 12 ? 'Oktavsprünge' : 'Quint-/Sextsprünge',
      };
    },
  },
  {
    id: 'rhythm-ta',
    title: 'Rhythmus auf „ta“',
    category: 'Rhythmus',
    kind: 'rhythm',
    skills: ['rhythm'],
    minutes: 3,
    summary: 'Einen Rhythmus hören und auf einem Ton nachsingen.',
    howTo: ['Kopfhörer helfen, damit das Metronom nicht stört.', 'Kurze, klare Silben: „ta ta ta“.', 'Auf den Klick achten.'],
    maxLevel: 5,
    generate(level, r) {
      const rand = rng(r.seed);
      const patterns = [
        [0, 1, 2, 3],
        [0, 1, 2, 2.5, 3],
        [0, 0.5, 1, 2, 3],
        [0, 1, 1.5, 2.5, 3],
        [0, 0.5, 1.5, 2, 2.5, 3.5],
      ];
      const pattern = patterns[Math.min(level - 1, patterns.length - 1)];
      const midi = Math.round((r.low + r.high) / 2) - 2;
      void rand;
      return {
        notes: pattern.map((p, i) => ({ midi, beats: (pattern[i + 1] ?? 4) - p })),
        bpm: [70, 80, 90, 95, 100][level - 1],
        listenFirst: true,
        guide: false,
        rhythm: { pattern, midi },
        description: 'Takt mit 4 Schlägen',
      };
    },
  },
  {
    id: 'free-explore',
    title: 'Freies Erkunden',
    category: 'Aufwärmen',
    kind: 'free',
    skills: ['range'],
    minutes: 5,
    summary: 'Frei singen und den Verlauf deiner Stimme sehen.',
    howTo: ['Probiere Töne aus, gleite, halte.', 'Beobachte, wo deine Stimme leicht ist.'],
    maxLevel: 1,
    generate() {
      return { notes: [], bpm: 80, listenFirst: false, guide: false, description: 'Freies Training' };
    },
  },
];

export function getExercise(id: string) {
  return EXERCISES.find((e) => e.id === id);
}

/** Total beats → seconds */
export function taskSeconds(task: GeneratedTask) {
  return (task.notes.reduce((a, n) => a + n.beats, 0) * 60) / task.bpm;
}

/** Transpose a whole task by semitones (used by the key/transpose picker). */
export function transposeTask(task: GeneratedTask, semis: number): GeneratedTask {
  if (!semis) return task;
  return {
    ...task,
    notes: task.notes.map((n) => ({ ...n, midi: n.midi === null ? null : n.midi + semis })),
    sustain: task.sustain && { ...task.sustain, midi: task.sustain.midi + semis },
    glide: task.glide && { ...task.glide, from: task.glide.from + semis, to: task.glide.to + semis },
    rhythm: task.rhythm && { ...task.rhythm, midi: task.rhythm.midi + semis },
    dynamics: task.dynamics && { midi: task.dynamics.midi + semis },
  };
}
