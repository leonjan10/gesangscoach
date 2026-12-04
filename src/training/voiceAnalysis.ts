/**
 * Evaluation of the voice test: range, voice type estimate, skill scores,
 * strengths/weaknesses and a training order for the next weeks.
 */
import type { SkillKey, SkillScore, VoiceProfile, VoiceRange, VoiceType } from '../data/types';
import { SKILL_LABELS } from '../data/types';
import { clamp, mean, midiToName } from '../audio/music';
import { EXERCISES } from './exercises';
import { levelLabel } from './coach';

/** Center of the comfortable range (tessitura) → voice type. Low confidence by design. */
export function estimateVoiceType(range: VoiceRange, category: VoiceProfile['voiceCategory']): VoiceProfile['voiceType'] {
  if (range.comfortLow === null || range.comfortHigh === null) return null;
  const center = (range.comfortLow + range.comfortHigh) / 2;
  const low: [VoiceType, number][] = [['Bass', 48], ['Bariton', 52], ['Tenor', 56.5]];
  const high: [VoiceType, number][] = [['Alt', 60], ['Mezzosopran', 63.5], ['Sopran', 67]];
  const pool = category === 'tief' ? low : category === 'hoch' ? high : [...low, ...high];
  const [type] = pool.reduce((best, cur) => (Math.abs(cur[1] - center) < Math.abs(best[1] - center) ? cur : best));
  return {
    type,
    confidence: range.lowest !== null && range.highest !== null ? 'mittel' : 'niedrig',
    note:
      'Geschätzt aus deinem bequemen Bereich (Zentrum ' +
      midiToName(Math.round(center)) +
      '). Die Stimmlage hängt auch von Klangfarbe und Registerwechseln ab, die ein Handy-Mikrofon nicht zuverlässig misst – betrachte das als Orientierung, nicht als Urteil. Untrainierte Stimmen wirken oft tiefer, als sie sind.',
  };
}

export function rangeScore(r: VoiceRange): number | null {
  if (r.comfortLow === null || r.comfortHigh === null) return null;
  const span = r.comfortHigh - r.comfortLow;
  // 10 st → 35, 15 → 55, 20 → 75, 26+ → 100
  return clamp(((span - 1) / 25) * 100, 0, 100);
}

export function breathScore(durationSec: number, levelStdDb: number | null): number {
  const dur = clamp((durationSec / 20) * 100, 0, 100);
  const even = levelStdDb === null ? 50 : clamp(100 - ((levelStdDb - 1.5) / 6) * 100, 0, 100);
  return dur * 0.75 + even * 0.25;
}

export interface TestRaw {
  range: VoiceRange;
  pitchMatch: number[]; // note scores
  holds: number[]; // stability scores
  intervals: number[];
  melodies: number[];
  breath: { duration: number; levelStdDb: number | null } | null;
  agility: number[];
  glideSmoothness: number | null;
  breaks: number[];
  rhythm: number[];
  dynamics: number | null;
  selfAssessment: Record<string, number>;
}

export function emptyRaw(): TestRaw {
  return {
    range: { lowest: null, highest: null, comfortLow: null, comfortHigh: null },
    pitchMatch: [],
    holds: [],
    intervals: [],
    melodies: [],
    breath: null,
    agility: [],
    glideSmoothness: null,
    breaks: [],
    rhythm: [],
    dynamics: null,
    selfAssessment: {},
  };
}

export function evaluateTest(raw: TestRaw) {
  const now = Date.now();
  const s = (score: number | null, samples: number, reliability: SkillScore['reliability'] = 'gemessen'): SkillScore | undefined =>
    score === null || Number.isNaN(score) || samples === 0 ? undefined : { score: Math.round(score), samples, reliability, updatedAt: now };
  const avg = (a: number[]) => (a.length ? mean(a) : null);

  const transitionsParts = [raw.glideSmoothness, avg(raw.intervals)].filter((v): v is number => v !== null);
  const skills: Partial<Record<SkillKey, SkillScore>> = {
    accuracy: s(avg(raw.pitchMatch), raw.pitchMatch.length),
    stability: s(avg(raw.holds), raw.holds.length),
    ear: s(avg([...raw.intervals, ...raw.melodies]), raw.intervals.length + raw.melodies.length),
    breath: s(raw.breath ? breathScore(raw.breath.duration, raw.breath.levelStdDb) : null, raw.breath ? 1 : 0),
    agility: s(avg(raw.agility), raw.agility.length),
    range: s(rangeScore(raw.range), raw.range.comfortLow !== null ? 1 : 0),
    transitions: s(transitionsParts.length ? mean(transitionsParts) : null, transitionsParts.length),
    rhythm: s(avg(raw.rhythm), raw.rhythm.length),
    dynamics: s(raw.dynamics, raw.dynamics === null ? 0 : 1),
  };
  (Object.keys(skills) as SkillKey[]).forEach((k) => skills[k] === undefined && delete skills[k]);

  const entries = (Object.entries(skills) as [SkillKey, SkillScore][]).sort((a, b) => b[1].score - a[1].score);
  const overall = entries.length ? mean(entries.map(([, v]) => v.score)) : 0;
  const strengths = entries.filter(([, v]) => v.score >= 55).slice(0, 3).map(([k]) => k);
  const weaknesses = [...entries].reverse().filter(([, v]) => v.score < 75).slice(0, 3).map(([k]) => k);
  return { skills, overall, level: levelLabel(overall), strengths, weaknesses };
}

const SKILL_EXERCISES: Record<SkillKey, string[]> = {
  accuracy: ['single-note', 'scale-5'],
  stability: ['sustain', 'warmup-hum'],
  ear: ['two-notes', 'melody-echo', 'random-melody'],
  breath: ['sustain', 'messa-di-voce'],
  agility: ['agility-runs', 'scale-5'],
  range: ['siren', 'scale-octave'],
  transitions: ['siren', 'octave-jumps', 'arpeggio'],
  rhythm: ['rhythm-ta'],
  dynamics: ['messa-di-voce'],
};

export function exercisesForSkill(k: SkillKey) {
  return SKILL_EXERCISES[k].map((id) => EXERCISES.find((e) => e.id === id)!).filter(Boolean);
}

/** Four-week plan text from the weaknesses. */
export function weekPlan(weaknesses: SkillKey[]): { week: string; focus: string; exercises: string[] }[] {
  const w = weaknesses.length ? weaknesses : (['accuracy', 'stability', 'ear'] as SkillKey[]);
  const names = (k: SkillKey) => exercisesForSkill(k).map((e) => e.title);
  return [
    { week: 'Woche 1', focus: `Grundlagen: Aufwärmen, Atmung, ${SKILL_LABELS[w[0]]}`, exercises: ['Summen zum Aufwärmen', 'Ton lange halten', ...names(w[0])] },
    { week: 'Woche 2', focus: `${SKILL_LABELS[w[0]]} festigen, ${SKILL_LABELS[w[1] ?? 'ear']} beginnen`, exercises: [...names(w[0]).slice(0, 1), ...names(w[1] ?? 'ear')] },
    { week: 'Woche 3', focus: `${SKILL_LABELS[w[2] ?? 'transitions']} + erste Lieblingssongs (Abschnitte)`, exercises: [...names(w[2] ?? 'transitions'), 'Song-Abschnitt üben'] },
    { week: 'Woche 4', focus: 'Alles kombinieren, dann Stimmtest wiederholen und vergleichen', exercises: ['Fünfton-Leiter', 'Melodie-Echo', 'Stimmtest wiederholen'] },
  ];
}
