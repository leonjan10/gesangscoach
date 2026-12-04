/**
 * Pure scoring functions – unit tested, no DOM/audio dependency.
 * Input: pitch frames recorded while singing, relative to the sing start.
 */
import { clamp, mean, median, stdDev } from '../audio/music';

export interface Frame {
  /** seconds since sing start */
  t: number;
  midi: number | null;
  db: number;
}

export interface TargetNote {
  midi: number | null; // null = rest
  start: number; // seconds
  end: number;
}

export type NoteVerdict = 'getroffen' | 'zu hoch' | 'zu tief' | 'instabil' | 'nicht gesungen' | 'Oktave verschoben' | 'daneben';

export interface NoteScore {
  target: number;
  medianCents: number | null;
  stabilityCents: number | null;
  /** fraction of voiced frames within tolerance */
  hitRatio: number;
  voicedRatio: number;
  verdict: NoteVerdict;
  score: number; // 0..100
}

export interface MelodyScore {
  notes: NoteScore[];
  offset: number;
  accuracy: number; // 0..100
  stability: number; // 0..100
  transitions: number; // 0..100 (how fast the new note is reached)
  score: number;
  feedback: string[];
}

/** Cents → score: 0 cents = 100, tolerance = ~80, 100 cents (semitone) ≈ 0. */
export function centsToScore(absCents: number, tolerance = 30) {
  if (absCents <= tolerance * 0.5) return 100;
  if (absCents <= tolerance) return 100 - ((absCents - tolerance * 0.5) / (tolerance * 0.5)) * 20;
  return clamp(80 - ((absCents - tolerance) / (100 - tolerance)) * 80, 0, 80);
}

/** Stability (std dev in cents) → score. ≤8 c excellent, ≥60 c poor. */
export function stabilityToScore(stdCents: number) {
  return clamp(100 - ((stdCents - 8) / 52) * 100, 0, 100);
}

export function scoreNote(frames: Frame[], note: TargetNote, offset: number, tolerance: number): NoteScore {
  const target = note.midi!;
  const dur = note.end - note.start;
  // ignore the attack (first 20 % / max 250 ms) – onsets are judged separately
  const from = note.start + offset + Math.min(0.25, dur * 0.2);
  const to = note.end + offset - Math.min(0.05, dur * 0.1);
  const inWin = frames.filter((f) => f.t >= from && f.t <= to);
  const voiced = inWin.filter((f) => f.midi !== null).map((f) => f.midi as number);
  const voicedRatio = inWin.length ? voiced.length / inWin.length : 0;
  if (voiced.length < 3 || voicedRatio < 0.25) {
    return { target, medianCents: null, stabilityCents: null, hitRatio: 0, voicedRatio, verdict: 'nicht gesungen', score: 0 };
  }
  let cents = voiced.map((m) => (m - target) * 100);
  let med = median(cents);
  let octave = false;
  // octave equivalence: sung exactly one octave off = right note, wrong octave
  if (Math.abs(Math.abs(med) - 1200) < 80) {
    const shift = Math.sign(med) * 1200;
    cents = cents.map((c) => c - shift);
    med = median(cents);
    octave = true;
  }
  const stab = stdDev(cents);
  const hitRatio = cents.filter((c) => Math.abs(c) <= tolerance).length / cents.length;
  let verdict: NoteVerdict;
  if (octave) verdict = 'Oktave verschoben';
  else if (Math.abs(med) > 150) verdict = 'daneben';
  else if (stab > 45 && Math.abs(med) <= tolerance) verdict = 'instabil';
  else if (med > tolerance) verdict = 'zu hoch';
  else if (med < -tolerance) verdict = 'zu tief';
  else verdict = 'getroffen';
  let score =
    0.55 * centsToScore(Math.abs(med), tolerance) + 0.25 * hitRatio * 100 + 0.2 * stabilityToScore(stab);
  score *= Math.min(1, voicedRatio / 0.6);
  if (octave) score *= 0.7;
  return { target, medianCents: med, stabilityCents: stab, hitRatio, voicedRatio, verdict, score: clamp(score, 0, 100) };
}

/**
 * Score a sung melody against target notes. Finds the best global time offset
 * in [-0.25 s, +0.6 s] first (reaction time + output/input latency).
 */
export function scoreMelody(frames: Frame[], targets: TargetNote[], tolerance = 30): MelodyScore {
  const notes = targets.filter((n) => n.midi !== null);
  // alignment: count frames that lie inside the (shifted) note window AND near its pitch
  let best = { offset: 0, total: -1, scores: [] as NoteScore[] };
  for (let off = -0.25; off <= 0.6001; off += 0.025) {
    let match = 0;
    for (const n of notes) {
      for (const f of frames) {
        if (f.midi === null || f.t < n.start + off || f.t >= n.end + off) continue;
        const c = Math.abs((f.midi - n.midi!) * 100) % 1200;
        if (Math.min(c, 1200 - c) <= Math.max(tolerance * 2, 60)) match++;
      }
    }
    if (match > best.total) best = { offset: off, total: match, scores: [] };
  }
  best.scores = notes.map((n) => scoreNote(frames, n, best.offset, tolerance));
  const scores = best.scores;
  const sung = scores.filter((s) => s.medianCents !== null);
  const accuracy = scores.length ? mean(scores.map((s) => (s.medianCents === null ? 0 : centsToScore(Math.abs(s.medianCents), tolerance)))) : 0;
  const stability = sung.length ? mean(sung.map((s) => stabilityToScore(s.stabilityCents ?? 60))) : 0;
  const transitions = notes.length > 1 ? transitionScore(frames, notes, best.offset, tolerance) : accuracy;
  const score = scores.length ? mean(scores.map((s) => s.score)) : 0;

  const feedback: string[] = [];
  const count = (v: NoteVerdict) => scores.filter((s) => s.verdict === v).length;
  const n = scores.length;
  if (count('getroffen') === n) feedback.push('Alle Töne getroffen – sehr gut!');
  else {
    if (count('getroffen')) feedback.push(`${count('getroffen')} von ${n} Tönen getroffen.`);
    if (count('zu hoch')) feedback.push(`${count('zu hoch')}× etwas zu hoch – Ton entspannter ansetzen.`);
    if (count('zu tief')) feedback.push(`${count('zu tief')}× etwas zu tief – an den Zielton „denken“ und gezielt nach oben stützen.`);
    if (count('instabil')) feedback.push(`${count('instabil')}× Ton nicht stabil gehalten – gleichmäßiger Luftstrom hilft.`);
    if (count('daneben')) feedback.push(`${count('daneben')}× deutlich daneben (anderer Ton) – erst genau hinhören, dann den Ton innerlich vorstellen.`);
    if (count('Oktave verschoben')) feedback.push('Richtiger Ton, aber in einer anderen Oktave gesungen.');
    if (count('nicht gesungen')) feedback.push(`${count('nicht gesungen')}× kein Ton erkannt – lauter singen oder näher ans Mikrofon.`);
  }
  if (notes.length > 1 && transitions < 55 && sung.length > 1) feedback.push('Übergänge zwischen den Tönen noch unsauber – neue Töne direkter ansteuern.');
  return { notes: scores, offset: best.offset, accuracy, stability, transitions, score, feedback };
}

/** How quickly (after note start) the singer lands within tolerance of each new note. */
export function transitionScore(frames: Frame[], notes: TargetNote[], offset: number, tolerance: number) {
  const vals: number[] = [];
  for (let i = 1; i < notes.length; i++) {
    const n = notes[i];
    const start = n.start + offset;
    const end = Math.min(n.end + offset, start + 0.8);
    const hit = frames.find((f) => f.t >= start - 0.1 && f.t <= end && f.midi !== null && Math.abs((f.midi - n.midi!) * 100) <= tolerance);
    if (!hit) vals.push(0);
    else vals.push(clamp(100 - ((hit.t - start) / 0.6) * 100, 0, 100));
  }
  return vals.length ? mean(vals) : 0;
}

/** Sustained note: how long, how steady (pitch + volume). */
export function scoreSustain(frames: Frame[], target: number | null, tolerance = 40) {
  // longest continuous voiced run (allow 150 ms gaps)
  let bestRun: Frame[] = [];
  let run: Frame[] = [];
  let gapStart = -1;
  for (const f of frames) {
    const ok = f.midi !== null && (target === null || Math.abs((f.midi - target) * 100) <= Math.max(tolerance * 3, 100));
    if (ok) {
      run.push(f);
      gapStart = -1;
    } else if (run.length) {
      if (gapStart < 0) gapStart = f.t;
      if (f.t - gapStart > 0.15) {
        if (run.length > bestRun.length) bestRun = run;
        run = [];
        gapStart = -1;
      }
    }
  }
  if (run.length > bestRun.length) bestRun = run;
  if (bestRun.length < 3) return { duration: 0, stabilityCents: null, levelStdDb: null, medianMidi: null, centsOff: null };
  const duration = bestRun[bestRun.length - 1].t - bestRun[0].t;
  const midis = bestRun.map((f) => f.midi as number);
  // skip first/last 10 % for steadiness measures
  const core = bestRun.slice(Math.floor(bestRun.length * 0.1), Math.ceil(bestRun.length * 0.9));
  const coreMidi = core.map((f) => f.midi as number);
  const med = median(midis);
  const stabilityCents = stdDev(coreMidi.map((m) => m * 100));
  const levelStdDb = stdDev(core.map((f) => f.db));
  return {
    duration,
    stabilityCents,
    levelStdDb,
    medianMidi: med,
    centsOff: target === null ? null : (med - target) * 100,
  };
}

/** Glide / siren: covered range, smoothness (no big jumps or breaks). */
export function scoreGlide(frames: Frame[]) {
  const v = frames.filter((f) => f.midi !== null) as { t: number; midi: number; db: number }[];
  if (v.length < 10) return { low: null, high: null, span: 0, smoothness: 0, breaks: [] as number[] };
  const sorted = v.map((f) => f.midi).sort((a, b) => a - b);
  const low = sorted[Math.floor(sorted.length * 0.02)];
  const high = sorted[Math.ceil(sorted.length * 0.98) - 1];
  // jumps between consecutive voiced frames > 1.5 semitones within 60 ms = break
  const breaks: number[] = [];
  let jumps = 0;
  for (let i = 1; i < v.length; i++) {
    const dt = v[i].t - v[i - 1].t;
    const dm = Math.abs(v[i].midi - v[i - 1].midi);
    if (dt < 0.08 && dm > 1.5 && dm < 10) {
      jumps++;
      breaks.push((v[i].midi + v[i - 1].midi) / 2);
    }
  }
  // gaps (unvoiced holes) inside the glide
  let gaps = 0;
  for (let i = 1; i < v.length; i++) if (v[i].t - v[i - 1].t > 0.2) gaps++;
  const smoothness = clamp(100 - jumps * 15 - gaps * 10, 0, 100);
  return { low, high, span: high - low, smoothness, breaks };
}

/**
 * Lowest/highest pitch that was held for at least `minSec` within ±0.5 semitone.
 * Short glitches or cracks therefore never count as "reached".
 */
export function stableExtremes(frames: Frame[], minSec = 0.3) {
  const runs: number[] = [];
  let run: Frame[] = [];
  const flush = () => {
    if (run.length >= 2 && run[run.length - 1].t - run[0].t >= minSec) runs.push(median(run.map((f) => f.midi as number)));
    run = [];
  };
  for (const f of frames) {
    if (f.midi === null) {
      flush();
      continue;
    }
    if (run.length && Math.abs(f.midi - median(run.map((r) => r.midi as number))) > 0.5) {
      // slide the window: keep the tail that still matches
      flush();
    }
    run.push(f);
  }
  flush();
  if (!runs.length) return { low: null as number | null, high: null as number | null };
  return { low: Math.min(...runs), high: Math.max(...runs) };
}

/** Detect sung onsets (syllables like "ta") from level rises. Returns seconds. */
export function detectOnsets(frames: Frame[], minDb = -45, requireVoiced = true): number[] {
  const onsets: number[] = [];
  let above = false;
  let lastOnset = -1;
  for (let i = 1; i < frames.length; i++) {
    const f = frames[i];
    // only sung sounds count (clicks / clapping are unvoiced or out of range)
    if (requireVoiced && f.midi === null && !above) continue;
    const rising = f.db > minDb && f.db - frames[Math.max(0, i - 3)].db > 6;
    if (!above && f.db > minDb && (rising || frames[i - 1].db <= minDb)) {
      if (f.t - lastOnset > 0.12) {
        onsets.push(f.t);
        lastOnset = f.t;
      }
      above = true;
    } else if (f.db < minDb - 6) above = false;
  }
  return onsets;
}

/** Compare onsets to expected beat times. Returns mean abs error (ms) and score. */
export function scoreRhythm(onsets: number[], expected: number[]) {
  if (!expected.length) return { meanErrorMs: null as number | null, hits: 0, score: 0, extra: onsets.length };
  // estimate constant latency: median of nearest diffs
  const diffs = expected.map((e) => {
    const near = onsets.reduce((b, o) => (Math.abs(o - e) < Math.abs(b - e) ? o : b), Infinity);
    return near - e;
  }).filter((d) => Math.abs(d) < 0.5);
  const lat = diffs.length ? median(diffs) : 0;
  const errors: number[] = [];
  let hits = 0;
  const used = new Set<number>();
  for (const e of expected) {
    let bestI = -1;
    let bestD = Infinity;
    onsets.forEach((o, i) => {
      const d = Math.abs(o - lat - e);
      if (!used.has(i) && d < bestD) {
        bestD = d;
        bestI = i;
      }
    });
    if (bestI >= 0 && bestD < 0.25) {
      used.add(bestI);
      hits++;
      errors.push(bestD * 1000);
    }
  }
  const meanErrorMs = errors.length ? mean(errors) : null;
  const hitRate = hits / expected.length;
  const timing = meanErrorMs === null ? 0 : clamp(100 - ((meanErrorMs - 30) / 150) * 100, 0, 100);
  const extra = onsets.length - used.size;
  const score = clamp(hitRate * 60 + timing * 0.4 - Math.max(0, extra - 1) * 5, 0, 100);
  return { meanErrorMs, hits, score, extra };
}

/** Dynamics: difference between soft and loud phrase in dB, with pitch kept. */
export function scoreDynamics(soft: Frame[], loud: Frame[]) {
  const sv = soft.filter((f) => f.midi !== null).map((f) => f.db);
  const lv = loud.filter((f) => f.midi !== null).map((f) => f.db);
  if (sv.length < 5 || lv.length < 5) return { rangeDb: 0, score: 0, sung: false };
  const rangeDb = median(lv) - median(sv);
  // 12 dB+ difference with pitch kept is a good dynamic range on a phone mic
  return { rangeDb, score: clamp((rangeDb / 12) * 100, 0, 100), sung: true };
}
