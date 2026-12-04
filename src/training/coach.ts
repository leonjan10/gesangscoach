/**
 * The "coach": adaptive levels, skill profile updates, daily recommendations
 * and session building. All rule-based and local – transparent and free.
 */
import type { ExerciseResult, QueueItem, SkillKey, TrainingSession, VoiceProfile } from '../data/types';
import { SKILL_LABELS } from '../data/types';
import { EXERCISES, getExercise, type Exercise, type RangeCtx } from './exercises';
import { clamp, mean } from '../audio/music';

export function defaultRange(cat: VoiceProfile['voiceCategory']) {
  if (cat === 'hoch') return { low: 57, high: 69 }; // A3–A4
  if (cat === 'tief') return { low: 48, high: 60 }; // C3–C4
  return { low: 52, high: 62 }; // E3–D4: overlap of both
}

export function rangeCtx(p: VoiceProfile, keyPc: number | null = null, seed = Date.now()): RangeCtx {
  const d = defaultRange(p.voiceCategory);
  const low = p.range.comfortLow ?? d.low;
  const high = p.range.comfortHigh ?? d.high;
  return { low, high: Math.max(high, low + 7), keyPc, seed };
}

/** Next level for an exercise from its history (newest last). */
export function nextLevel(history: ExerciseResult[], maxLevel: number): { level: number; reason: string } {
  if (!history.length) return { level: 1, reason: 'Erster Versuch' };
  const last = history[history.length - 1];
  const sameLevel = history.filter((h) => h.level === last.level).slice(-3);
  const avg = mean(sameLevel.map((h) => h.score));
  if (sameLevel.length >= 2 && avg >= 80 && last.level < maxLevel)
    return { level: last.level + 1, reason: `Stufe ${last.level} sicher geschafft (Ø ${Math.round(avg)}) – nächste Stufe` };
  const lastTwo = history.slice(-2);
  if (lastTwo.length === 2 && lastTwo.every((h) => h.score < 45 && h.level === last.level) && last.level > 1)
    return { level: last.level - 1, reason: 'Zuletzt schwierig – eine Stufe leichter, um sicherer zu werden' };
  return { level: last.level, reason: `Stufe ${last.level} weiter festigen` };
}

/** Blend a new measurement into the profile skill (moving average). */
export function applySkillUpdates(p: VoiceProfile, updates: Partial<Record<SkillKey, number>>, weight = 0.25): VoiceProfile {
  const skills = { ...p.skills };
  const now = Date.now();
  for (const [k, v] of Object.entries(updates) as [SkillKey, number][]) {
    if (v === undefined || Number.isNaN(v)) continue;
    const old = skills[k];
    const score = old ? old.score * (1 - weight) + v * weight : v;
    skills[k] = {
      score: Math.round(clamp(score, 0, 100)),
      reliability: old?.reliability === 'selbsteinschätzung' ? 'gemessen' : (old?.reliability ?? 'gemessen'),
      samples: (old?.samples ?? 0) + 1,
      updatedAt: now,
    };
  }
  return { ...p, skills, updatedAt: now };
}

export interface Recommendation {
  exercise: Exercise;
  reason: string;
  priority: number;
  fromQueue?: QueueItem;
}

export interface HealthHint {
  level: 'ok' | 'schonen' | 'pause';
  text: string;
}

export function healthHint(sessions: TrainingSession[], results: ExerciseResult[]): HealthHint {
  const now = Date.now();
  const lastDay = sessions.filter((s) => now - s.date < 24 * 3600e3);
  if (lastDay.some((s) => s.voiceFeeling === 'schmerz'))
    return { level: 'pause', text: 'Du hattest zuletzt Schmerzen beim Singen. Bitte heute pausieren. Halten Schmerzen oder Heiserkeit länger als zwei Wochen an, lass das ärztlich (HNO/Phoniatrie) abklären.' };
  if (lastDay.some((s) => s.voiceFeeling === 'heiser'))
    return { level: 'schonen', text: 'Deine Stimme war zuletzt heiser. Heute nur sanfte Übungen (Summen, leise) und viel trinken.' };
  const todaySec = results.filter((r) => now - r.date < 12 * 3600e3).reduce((a, r) => a + r.durationSec, 0);
  if (todaySec > 45 * 60)
    return { level: 'schonen', text: 'Du hast heute schon über 45 Minuten gesungen. Eine Pause tut deiner Stimme gut.' };
  return { level: 'ok', text: '' };
}

export function weakestSkills(p: VoiceProfile, n = 3): SkillKey[] {
  return (Object.entries(p.skills) as [SkillKey, { score: number }][])
    .sort((a, b) => a[1].score - b[1].score)
    .slice(0, n)
    .map(([k]) => k);
}

export function recommend(
  p: VoiceProfile,
  results: ExerciseResult[],
  queue: QueueItem[],
  health: HealthHint,
  count = 4,
): Recommendation[] {
  const now = Date.now();
  const recs: Recommendation[] = [];
  const used = new Set<string>();

  // gentle only
  if (health.level !== 'ok') {
    const gentle = ['warmup-hum', 'siren'].map(getExercise).filter(Boolean) as Exercise[];
    return health.level === 'pause'
      ? []
      : gentle.map((e, i) => ({ exercise: e, reason: 'Sanfte Übung zur Schonung der Stimme', priority: 100 - i }));
  }

  // 1. always start with a warm-up
  const warm = getExercise('warmup-hum')!;
  recs.push({ exercise: warm, reason: 'Aufwärmen vor dem Training', priority: 1000 });
  used.add(warm.id);

  // 2. postponed exercises never disappear
  for (const q of queue.sort((a, b) => a.addedAt - b.addedAt)) {
    const ex = getExercise(q.exerciseId);
    if (!ex || used.has(ex.id)) continue;
    recs.push({ exercise: ex, reason: q.reason || 'Von dir für später gemerkt', priority: 900, fromQueue: q });
    used.add(ex.id);
  }

  // 3. score remaining exercises
  const skillScore = (k: SkillKey) => p.skills[k]?.score ?? 50;
  const scored = EXERCISES.filter((e) => !used.has(e.id) && e.kind !== 'free').map((e) => {
    const hist = results.filter((r) => r.exerciseId === e.id);
    const last = hist.length ? Math.max(...hist.map((h) => h.date)) : 0;
    const daysSince = last ? (now - last) / 86400e3 : 30;
    const need = mean(e.skills.map((k) => 100 - skillScore(k)));
    const variety = Math.min(daysSince, 7) * 3;
    const lastScore = hist.length ? hist[hist.length - 1].score : null;
    const struggling = lastScore !== null && lastScore < 50 ? 8 : 0;
    const priority = need + variety + struggling;
    const weak = e.skills.filter((k) => skillScore(k) < 60).map((k) => SKILL_LABELS[k]);
    let reason: string;
    if (weak.length) reason = `Trainiert ${weak.join(' & ')} – hier hast du das meiste Potenzial`;
    else if (!hist.length) reason = 'Noch nicht ausprobiert – bringt Abwechslung';
    else if (daysSince > 5) reason = `Seit ${Math.round(daysSince)} Tagen nicht geübt`;
    else reason = `Festigt ${e.skills.map((k) => SKILL_LABELS[k]).join(' & ')}`;
    return { exercise: e, reason, priority };
  });
  scored.sort((a, b) => b.priority - a.priority);
  for (const s of scored) {
    if (recs.length >= count + (queue.length ? 1 : 0)) break;
    // avoid two exercises of the same category in a row
    if (recs.some((r) => r.exercise.category === s.exercise.category) && scored.length > count * 2) continue;
    recs.push(s);
  }
  return recs;
}

/** Build a session of ~minutes from recommendations (+ fill-ups). */
export function buildSession(recs: Recommendation[], minutes: number): Exercise[] {
  const out: Exercise[] = [];
  let total = 0;
  for (const r of recs) {
    if (total + r.exercise.minutes > minutes + 2 && out.length) continue;
    out.push(r.exercise);
    total += r.exercise.minutes;
  }
  // fill with further exercises if time remains
  for (const e of EXERCISES) {
    if (total >= minutes - 1) break;
    if (out.includes(e) || e.kind === 'free') continue;
    out.push(e);
    total += e.minutes;
  }
  return out;
}

/** Overall level label from skill average. */
export function levelLabel(avg: number): string {
  if (avg >= 85) return 'Fortgeschritten';
  if (avg >= 70) return 'Solide Grundlagen';
  if (avg >= 50) return 'Gute Basis, im Aufbau';
  if (avg >= 30) return 'Einsteiger mit Potenzial';
  return 'Ganz am Anfang';
}
