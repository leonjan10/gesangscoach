import { describe, expect, it } from 'vitest';
import { nextLevel, recommend, healthHint, applySkillUpdates, buildSession } from './coach';
import { emptyProfile } from '../data/db';
import { EXERCISES } from './exercises';
import type { ExerciseResult, QueueItem } from '../data/types';
import { evaluateTest, emptyRaw, estimateVoiceType } from './voiceAnalysis';

const res = (score: number, level: number, exerciseId = 'scale-5', date = Date.now()): ExerciseResult => ({
  id: Math.random().toString(),
  updatedAt: date,
  exerciseId,
  date,
  level,
  score,
  skills: {},
  feedback: [],
  durationSec: 60,
});

describe('adaptive level', () => {
  it('starts at 1, goes up after consistent success, down after struggle', () => {
    expect(nextLevel([], 5).level).toBe(1);
    expect(nextLevel([res(85, 1), res(90, 1)], 5).level).toBe(2);
    expect(nextLevel([res(85, 3), res(30, 3), res(40, 3)], 5).level).toBe(2);
    expect(nextLevel([res(60, 2)], 5).level).toBe(2);
    expect(nextLevel([res(95, 5), res(95, 5)], 5).level).toBe(5);
  });
});

describe('recommendations', () => {
  it('starts with warm-up, keeps postponed items, targets weak skills', () => {
    const p = applySkillUpdates(emptyProfile(), { rhythm: 20, accuracy: 90, stability: 90, ear: 90 }, 1);
    const q: QueueItem[] = [{ id: 'q', updatedAt: 0, exerciseId: 'arpeggio', addedAt: 0, reason: 'x', source: 'later' }];
    const r = recommend(p, [], q, { level: 'ok', text: '' }, 4);
    expect(r[0].exercise.id).toBe('warmup-hum');
    expect(r.some((x) => x.exercise.id === 'arpeggio' && x.fromQueue)).toBe(true);
    expect(r.some((x) => x.exercise.skills.includes('rhythm'))).toBe(true);
  });

  it('recommends rest after pain was reported', () => {
    const h = healthHint([{ id: 's', updatedAt: 0, date: Date.now(), durationSec: 600, exerciseIds: [], voiceFeeling: 'schmerz' }], []);
    expect(h.level).toBe('pause');
    expect(recommend(emptyProfile(), [], [], h)).toEqual([]);
  });

  it('builds sessions close to the requested duration', () => {
    const r = recommend(emptyProfile(), [], [], { level: 'ok', text: '' }, 8);
    const s = buildSession(r, 20);
    const total = s.reduce((a, e) => a + e.minutes, 0);
    expect(total).toBeGreaterThanOrEqual(18);
    expect(total).toBeLessThanOrEqual(24);
  });
});

describe('exercise generators', () => {
  it('stay inside comfortable range (+ small margin) for all levels', () => {
    const ctx = { low: 48, high: 62, keyPc: null, seed: 42 };
    for (const ex of EXERCISES) {
      for (let lv = 1; lv <= ex.maxLevel; lv++) {
        const t = ex.generate(lv, { ...ctx, seed: 42 + lv });
        for (const n of t.notes) if (n.midi !== null) {
          expect(n.midi, `${ex.id} L${lv}`).toBeGreaterThanOrEqual(ctx.low - 2);
          expect(n.midi, `${ex.id} L${lv}`).toBeLessThanOrEqual(ctx.high + 2);
        }
      }
    }
  });
});

describe('voice test evaluation', () => {
  it('produces skills, strengths and weaknesses, voice type estimate', () => {
    const raw = emptyRaw();
    raw.range = { lowest: 41, highest: 67, comfortLow: 45, comfortHigh: 60 };
    raw.pitchMatch = [90, 85];
    raw.holds = [80];
    raw.rhythm = [30];
    const ev = evaluateTest(raw);
    expect(ev.skills.accuracy?.score).toBe(88);
    expect(ev.weaknesses[0]).toBe('rhythm');
    expect(ev.strengths).toContain('accuracy');
    expect(estimateVoiceType(raw.range, 'tief')?.type).toBe('Bariton');
  });
});
