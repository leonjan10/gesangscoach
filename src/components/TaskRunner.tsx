/**
 * Runs one concrete singing task: listen → count-in → sing → evaluate.
 * Used by guided exercises AND by the voice test.
 */
import { useEffect, useRef, useState } from 'react';
import type { GeneratedTask } from '../training/exercises';
import type { SkillKey } from '../data/types';
import { useMic, useWakeLock } from '../app/hooks';
import { useApp } from '../app/state';
import PitchChart, { type ChartTarget } from './PitchChart';
import PitchReadout from './PitchReadout';
import MicNotice from './MicNotice';
import { click, playNote, playSequence, stopAll } from '../audio/synth';
import { ctxToPerf, sleep } from '../audio/timing';
import { engine, type PitchFrame } from '../audio/engine';
import { midiToName } from '../audio/music';
import {
  detectOnsets,
  scoreDynamics,
  scoreGlide,
  scoreMelody,
  scoreRhythm,
  scoreSustain,
  stabilityToScore,
  centsToScore,
  type Frame,
  type MelodyScore,
} from '../training/scoring';
import { VoiceRecorder } from '../audio/recorder';

export interface TaskResult {
  score: number;
  skills: Partial<Record<SkillKey, number>>;
  feedback: string[];
  details: Record<string, unknown>;
  durationSec: number;
  melody?: MelodyScore;
  /** true if no singing was detected – result is shown but not stored */
  noVoice?: boolean;
  recording?: { blob: Blob; durationSec: number; pitchTrack: (number | null)[]; mimeType: string };
}

type Phase = 'ready' | 'listen' | 'countin' | 'sing' | 'done';

interface Props {
  task: GeneratedTask;
  kind: 'melody' | 'sustain' | 'glide' | 'rhythm' | 'dynamics';
  /** which skills this task may update */
  skills: SkillKey[];
  onResult: (r: TaskResult) => void;
  /** record audio while singing */
  record?: boolean;
  /** compact = used inside the voice test */
  autoStart?: boolean;
  startLabel?: string;
}

export default function TaskRunner({ task, kind, skills, onResult, record = false, startLabel = 'Start' }: Props) {
  const { settings } = useApp();
  const tol = settings.toleranceCents;
  const mic = useMic(60);
  const [phase, setPhase] = useState<Phase>('ready');
  const [msg, setMsg] = useState('');
  const [result, setResult] = useState<TaskResult | null>(null);
  const [activeTarget, setActiveTarget] = useState<number | null>(null);
  const [dynPhase, setDynPhase] = useState<'leise' | 'laut' | null>(null);
  const targetsRef = useRef<ChartTarget[]>([]);
  const glideRef = useRef<{ from: number; to: number; startAt: number; endAt: number } | null>(null);
  const cancelRef = useRef(false);
  const finishRef = useRef<(() => void) | null>(null);
  const recRef = useRef<VoiceRecorder | null>(null);
  useWakeLock(phase !== 'ready' && phase !== 'done');

  useEffect(
    () => () => {
      cancelRef.current = true;
      stopAll();
      recRef.current?.cancel();
    },
    [],
  );

  // keep the active target note in state for the readout (~10 Hz)
  useEffect(() => {
    if (phase !== 'sing' && phase !== 'listen') return;
    const id = setInterval(() => {
      const now = performance.now();
      const t = targetsRef.current.find((x) => now >= x.startAt && now <= x.endAt);
      setActiveTarget(t ? t.midi : null);
    }, 100);
    return () => clearInterval(id);
  }, [phase]);

  function seqTargets(startCtx: number, beatSec: number): ChartTarget[] {
    const out: ChartTarget[] = [];
    let t = startCtx;
    for (const n of task.notes) {
      const d = n.beats * beatSec;
      if (n.midi !== null) out.push({ midi: n.midi, startAt: ctxToPerf(t), endAt: ctxToPerf(t + d) });
      t += d;
    }
    return out;
  }

  const framesSince = (fromPerf: number, toPerf = Infinity): Frame[] =>
    mic.framesRef.current
      .filter((f: PitchFrame) => f.at >= fromPerf && f.at <= toPerf)
      .map((f) => ({ t: (f.at - fromPerf) / 1000, midi: f.midi, db: f.db }));

  async function listen() {
    stopAll();
    const r = playSequence(task.notes, task.bpm, { startDelay: 0.1 });
    targetsRef.current = seqTargets(r.startAt, r.beatSec);
    setPhase('listen');
    await sleep((r.endAt - engine.getContext().currentTime) * 1000 + 300);
  }

  async function run() {
    cancelRef.current = false;
    setResult(null);
    const ok = await mic.start();
    if (!ok) return;
    mic.clear();
    try {
      if (kind === 'melody') await runMelody();
      else if (kind === 'sustain') await runSustain();
      else if (kind === 'glide') await runGlide();
      else if (kind === 'rhythm') await runRhythm();
      else if (kind === 'dynamics') await runDynamics();
    } catch (e) {
      console.error(e);
      setMsg('Unerwarteter Fehler: ' + (e as Error).message);
      setPhase('ready');
    }
  }

  async function startRecording() {
    if (!record || !VoiceRecorder.isSupported()) return;
    try {
      recRef.current = new VoiceRecorder();
      recRef.current.start();
    } catch {
      recRef.current = null;
    }
  }
  async function stopRecording() {
    const r = recRef.current;
    recRef.current = null;
    if (!r) return undefined;
    try {
      return await r.stop();
    } catch {
      return undefined;
    }
  }

  function finish(res: TaskResult) {
    // nothing sung (mic problem, skipped): never count it against the singer
    if (res.noVoice) res = { ...res, skills: {}, feedback: [...res.feedback, 'Dieser Versuch wird nicht gewertet.'] };
    setPhase('done');
    setResult(res);
    targetsRef.current = [];
    glideRef.current = null;
    mic.stop();
    onResult(res);
  }

  // ---------- melody ----------
  async function runMelody() {
    if (task.listenFirst) {
      setMsg('Zuhören …');
      await listen();
      if (cancelRef.current) return;
    }
    const ctx = engine.getContext();
    const beat = 60 / task.bpm;
    const countIn = 4;
    const t0 = ctx.currentTime + 0.15;
    for (let i = 0; i < countIn; i++) click(t0 + i * beat, i === 0);
    const startCtx = t0 + countIn * beat;
    if (task.guide) {
      let t = startCtx;
      for (const n of task.notes) {
        if (n.midi !== null) playNote(n.midi, t, n.beats * beat * 0.95, undefined, 0.45);
        t += n.beats * beat;
      }
    }
    targetsRef.current = seqTargets(startCtx, beat);
    setPhase('countin');
    setMsg(task.guide ? 'Mitsingen!' : 'Einzählen … dann singen');
    const startPerf = ctxToPerf(startCtx);
    await sleep(Math.max(0, startPerf - performance.now()));
    if (cancelRef.current) return;
    setPhase('sing');
    setMsg('Jetzt singen!');
    await startRecording();
    const total = task.notes.reduce((a, n) => a + n.beats, 0) * beat;
    await sleep(total * 1000 + 900);
    if (cancelRef.current) return;
    const rec = await stopRecording();
    const frames = framesSince(startPerf - 300).map((f) => ({ ...f, t: f.t - 0.3 }));
    const targets = [] as { midi: number | null; start: number; end: number }[];
    let t = 0;
    for (const n of task.notes) {
      targets.push({ midi: n.midi, start: t, end: t + n.beats * beat });
      t += n.beats * beat;
    }
    const m = scoreMelody(frames, targets, tol);
    const cand: Partial<Record<SkillKey, number>> = { accuracy: m.accuracy, stability: m.stability };
    if (task.notes.length > 1) cand.transitions = m.transitions;
    if (task.listenFirst && !task.guide) cand.ear = m.score;
    if (skills.includes('agility')) cand.agility = m.score;
    if (skills.includes('range')) cand.range = undefined;
    finish({
      score: Math.round(m.score),
      skills: filterSkills(cand, skills),
      feedback: m.feedback,
      details: { offset: m.offset, notes: m.notes },
      durationSec: total + (task.listenFirst ? total : 0),
      melody: m,
      recording: rec,
      noVoice: m.notes.every((n) => n.verdict === 'nicht gesungen'),
    });
  }

  // ---------- sustain ----------
  async function runSustain() {
    const target = task.sustain!.midi;
    const secs = task.sustain!.seconds;
    setMsg('Zielton hören …');
    playNote(target, 0, 1.5);
    targetsRef.current = [{ midi: target, startAt: performance.now(), endAt: performance.now() + 1600 }];
    setPhase('listen');
    await sleep(1900);
    if (cancelRef.current) return;
    setMsg('Einatmen … und los!');
    const ctx = engine.getContext();
    const beat = 0.75;
    const t0 = ctx.currentTime + 0.1;
    for (let i = 0; i < 3; i++) click(t0 + i * beat, i === 0);
    const startPerf = ctxToPerf(t0 + 3 * beat);
    targetsRef.current = [{ midi: target, startAt: startPerf, endAt: startPerf + (secs + 12) * 1000 }];
    setPhase('countin');
    await sleep(Math.max(0, startPerf - performance.now()));
    setPhase('sing');
    setMsg(`Halte den Ton so ruhig wie möglich (Ziel: ${secs} s). Aufhören, sobald es anstrengend wird.`);
    await startRecording();
    // end: user taps "Fertig", or 1.5 s silence after singing ≥1 s, or max time
    await new Promise<void>((resolve) => {
      finishRef.current = resolve;
      const id = setInterval(() => {
        const fr = framesSince(startPerf);
        const voicedT = fr.filter((f) => f.midi !== null).map((f) => f.t);
        const lastVoiced = voicedT.length ? voicedT[voicedT.length - 1] : 0;
        const now = (performance.now() - startPerf) / 1000;
        if ((voicedT.length > 20 && now - lastVoiced > 1.5) || now > secs + 12 || (voicedT.length === 0 && now > 8) || cancelRef.current) {
          clearInterval(id);
          resolve();
        }
      }, 200);
    });
    finishRef.current = null;
    if (cancelRef.current) return;
    const rec = await stopRecording();
    const frames = framesSince(startPerf);
    const s = scoreSustain(frames, target, tol);
    const stab = s.stabilityCents === null ? 0 : stabilityToScore(s.stabilityCents);
    const durScore = Math.min(100, (s.duration / secs) * 100);
    const acc = s.centsOff === null ? 0 : centsToScore(Math.abs(s.centsOff), tol);
    const fb: string[] = [];
    if (s.duration < 1) fb.push('Kein gehaltener Ton erkannt. Sing etwas lauter und bleib nahe am Zielton.');
    else {
      fb.push(`Gehalten: ${s.duration.toFixed(1)} s (Ziel ${secs} s).`);
      if (s.stabilityCents !== null) fb.push(s.stabilityCents < 15 ? 'Sehr ruhiger Ton.' : s.stabilityCents < 30 ? 'Recht stabil – kleine Schwankungen.' : 'Der Ton schwankt noch deutlich – gleichmäßig ausatmen, nicht drücken.');
      if (s.centsOff !== null && Math.abs(s.centsOff) > tol) fb.push(s.centsOff > 0 ? 'Im Schnitt etwas zu hoch.' : 'Im Schnitt etwas zu tief.');
      if (s.levelStdDb !== null && s.levelStdDb > 4) fb.push('Die Lautstärke schwankt – versuche, den Luftstrom gleichmäßig zu halten.');
    }
    const score = Math.round(durScore * 0.4 + stab * 0.4 + acc * 0.2);
    finish({
      score,
      skills: filterSkills({ stability: stab, breath: durScore * 0.75 + (s.levelStdDb === null ? 0 : Math.max(0, 100 - ((s.levelStdDb - 1.5) / 6) * 100)) * 0.25, accuracy: acc }, skills),
      feedback: fb,
      details: { ...s },
      durationSec: s.duration + 4,
      recording: rec,
      noVoice: s.duration < 1,
    });
  }

  // ---------- glide ----------
  async function runGlide() {
    const g = task.glide!;
    setMsg('Start- und Spitzenton hören …');
    playNote(g.from, 0, 0.9);
    playNote(g.to, engine.getContext().currentTime + 1, 0.9);
    setPhase('listen');
    await sleep(2200);
    if (cancelRef.current) return;
    const startPerf = performance.now() + 600;
    glideRef.current = { from: g.from, to: g.to, startAt: startPerf, endAt: startPerf + g.seconds * 2000 };
    setPhase('sing');
    setMsg(`Gleite von ${midiToName(g.from)} hoch bis etwa ${midiToName(g.to)} und wieder zurück – leise und ohne Druck.`);
    await startRecording();
    await new Promise<void>((resolve) => {
      finishRef.current = resolve;
      setTimeout(resolve, g.seconds * 2000 + 2500);
    });
    finishRef.current = null;
    if (cancelRef.current) return;
    const rec = await stopRecording();
    const frames = framesSince(startPerf - 500);
    const s = scoreGlide(frames);
    const want = g.to - g.from;
    const coverage = Math.min(1, s.span / Math.max(1, want));
    const score = Math.round(coverage * 55 + s.smoothness * 0.45);
    const fb: string[] = [];
    if (s.low === null) fb.push('Kein Gleiten erkannt. Versuch es auf „ng“ oder „u“ etwas lauter.');
    else {
      fb.push(`Bereich: ${midiToName(Math.round(s.low))} bis ${midiToName(Math.round(s.high!))} (${Math.round(s.span)} Halbtöne).`);
      fb.push(s.breaks.length ? `${s.breaks.length} Sprung/Bruch erkannt (um ${[...new Set(s.breaks.map((b) => midiToName(Math.round(b))))].join(', ')}) – an dieser Stelle leiser und lockerer werden.` : 'Gleichmäßiges Gleiten ohne erkennbaren Bruch.');
    }
    finish({
      score,
      skills: filterSkills({ transitions: s.smoothness, range: undefined }, skills),
      feedback: fb,
      details: { ...s },
      durationSec: g.seconds * 2 + 3,
      recording: rec,
      noVoice: s.low === null,
    });
  }

  // ---------- rhythm ----------
  async function runRhythm() {
    const r = task.rhythm!;
    const beat = 60 / task.bpm;
    const ctx = engine.getContext();
    setMsg('Rhythmus anhören …');
    setPhase('listen');
    let t0 = ctx.currentTime + 0.2;
    for (let i = 0; i < 4; i++) click(t0 + i * beat, i === 0);
    for (const p of r.pattern) playNote(r.midi, t0 + p * beat, beat * 0.4);
    await sleep((4 * beat + 0.6) * 1000);
    if (cancelRef.current) return;
    t0 = ctx.currentTime + 0.2;
    for (let i = 0; i < 4; i++) click(t0 + i * beat, i === 0);
    const startCtx = t0 + 4 * beat;
    const startPerf = ctxToPerf(startCtx);
    targetsRef.current = r.pattern.map((p, i) => ({ midi: r.midi, startAt: startPerf + p * beat * 1000, endAt: startPerf + (r.pattern[i + 1] ?? 4) * beat * 1000 - 80 }));
    setPhase('countin');
    setMsg('Einzählen: 1 – 2 – 3 – 4 …');
    await sleep(Math.max(0, startPerf - performance.now()));
    setPhase('sing');
    setMsg('Jetzt „ta“ im Rhythmus!');
    await startRecording();
    await sleep((4 * beat + 0.8) * 1000);
    if (cancelRef.current) return;
    const rec = await stopRecording();
    const frames = framesSince(startPerf - 300).map((f) => ({ ...f, t: f.t - 0.3 }));
    const onsets = detectOnsets(frames);
    const expected = r.pattern.map((p) => p * beat);
    const s = scoreRhythm(onsets, expected);
    const fb = [`${s.hits} von ${expected.length} Einsätzen getroffen.`];
    if (s.meanErrorMs !== null) fb.push(s.meanErrorMs < 60 ? 'Sehr genaues Timing.' : s.meanErrorMs < 120 ? 'Timing gut, leicht ungenau.' : 'Timing noch ungenau – innerlich mitzählen hilft.');
    if (s.extra > 1) fb.push('Es wurden zusätzliche Einsätze erkannt – kurze, klare Silben singen.');
    if (!onsets.length) fb.splice(0, fb.length, 'Keine gesungenen Einsätze erkannt – sing kurze, klare „ta“ und etwas lauter.');
    finish({ score: Math.round(s.score), skills: filterSkills({ rhythm: s.score }, skills), feedback: fb, details: { ...s, onsets }, durationSec: 8 * beat + 2, recording: rec, noVoice: !onsets.length });
  }

  // ---------- dynamics ----------
  async function runDynamics() {
    const m = task.dynamics!.midi;
    setMsg('Ton hören …');
    playNote(m, 0, 1.2);
    setPhase('listen');
    await sleep(1600);
    const startPerf = performance.now();
    targetsRef.current = [{ midi: m, startAt: startPerf, endAt: startPerf + 9000 }];
    setPhase('sing');
    await startRecording();
    setDynPhase('leise');
    setMsg('Phase 1: LEISE singen (aber mit klarem Ton)');
    await sleep(4000);
    if (cancelRef.current) return;
    setDynPhase('laut');
    setMsg('Phase 2: KRÄFTIG singen – gleicher Ton, nicht schreien');
    await sleep(4500);
    setDynPhase(null);
    if (cancelRef.current) return;
    const rec = await stopRecording();
    const soft = framesSince(startPerf + 500, startPerf + 3800);
    const loud = framesSince(startPerf + 4500, startPerf + 8300);
    const d = scoreDynamics(soft, loud);
    const pitchKeep = scoreSustain([...soft, ...loud].map((f, i) => ({ ...f, t: i * 0.025 })), m, tol);
    const acc = pitchKeep.centsOff === null ? 0 : centsToScore(Math.abs(pitchKeep.centsOff), tol);
    if (!d.sung) {
      finish({ score: 0, skills: {}, feedback: ['In einer der beiden Phasen wurde kein Ton erkannt. Sing in beiden Phasen hörbar auf demselben Ton.'], details: { ...d }, durationSec: 12, recording: rec, noVoice: true });
      return;
    }
    const fb = [`Lautstärke-Unterschied: ${d.rangeDb.toFixed(1)} dB.`];
    fb.push(d.rangeDb >= 10 ? 'Deutlicher Unterschied zwischen leise und laut – gut!' : d.rangeDb >= 5 ? 'Erkennbarer Unterschied – darf noch größer werden.' : 'Kaum Unterschied hörbar. Trau dich, leiser UND lauter zu werden.');
    fb.push('Hinweis: Handy-Mikrofone messen Lautstärke nur relativ und ungenau.');
    finish({ score: Math.round(d.score * 0.7 + acc * 0.3), skills: filterSkills({ dynamics: d.score, accuracy: acc }, skills), feedback: fb, details: { ...d }, durationSec: 12, recording: rec });
  }

  const cancel = () => {
    cancelRef.current = true;
    stopAll();
    recRef.current?.cancel();
    recRef.current = null;
    finishRef.current?.();
    mic.stop();
    targetsRef.current = [];
    glideRef.current = null;
    setPhase('ready');
    setMsg('');
  };

  const busy = phase === 'listen' || phase === 'countin' || phase === 'sing';
  const notes = task.notes.filter((n) => n.midi !== null).map((n) => n.midi!);

  return (
    <div className="stack">
      <MicNotice state={mic.state} error={mic.error} />
      <div className="pitchbox">
        <PitchReadout latest={mic.latest} target={activeTarget} tolerance={tol} state={mic.state} />
        <PitchChart framesRef={mic.framesRef} targetsRef={targetsRef} glideRef={glideRef} tolerance={tol} windowSec={kind === 'sustain' ? 10 : 5} />
      </div>
      {msg && busy && (
        <div className={`card center ${phase === 'sing' ? 'hero' : ''}`} style={{ marginBottom: 0 }}>
          <b style={{ fontSize: dynPhase ? '1.3rem' : undefined }}>{msg}</b>
        </div>
      )}
      {!busy && phase !== 'done' && (
        <div className="card" style={{ marginBottom: 0 }}>
          <p className="muted small" style={{ marginBottom: 6 }}>{task.description}</p>
          {notes.length > 0 && kind !== 'glide' && (
            <div className="notes-row">
              {(kind === 'rhythm' ? notes.slice(0, 1) : notes).map((n, i) => (
                <span key={i} className="notepill">
                  {midiToName(n)}
                </span>
              ))}
              {kind === 'melody' && <span className="badge">{task.bpm} BPM</span>}
            </div>
          )}
        </div>
      )}
      <div className="row">
        {!busy ? (
          <>
            <button className="btn grow big" onClick={run}>
              {phase === 'done' ? '↻ Nochmal' : `▶ ${startLabel}`}
            </button>
            {kind === 'melody' && (
              <button className="btn secondary" onClick={() => void listen().then(() => setPhase(result ? 'done' : 'ready'))}>
                🔊 Anhören
              </button>
            )}
          </>
        ) : (
          <>
            {(kind === 'sustain' || kind === 'glide') && phase === 'sing' && (
              <button className="btn teal grow big" onClick={() => finishRef.current?.()}>
                ✓ Fertig
              </button>
            )}
            <button className="btn secondary grow" onClick={cancel}>
              ✕ Abbrechen
            </button>
          </>
        )}
      </div>
      {result && <ResultView r={result} />}
    </div>
  );
}

function filterSkills(cand: Partial<Record<SkillKey, number | undefined>>, allowed: SkillKey[]) {
  const out: Partial<Record<SkillKey, number>> = {};
  for (const [k, v] of Object.entries(cand) as [SkillKey, number | undefined][]) {
    if (v === undefined || Number.isNaN(v)) continue;
    if (allowed.includes(k) || k === 'accuracy' || k === 'stability') out[k] = Math.round(v);
  }
  return out;
}

export function ResultView({ r }: { r: TaskResult }) {
  const cls = r.score >= 75 ? 'good' : r.score >= 50 ? 'warnc' : 'badc';
  return (
    <div className="card">
      <div className="row between">
        <h2 style={{ margin: 0 }}>Ergebnis</h2>
        <span className={cls} style={{ fontSize: '1.8rem', fontWeight: 800 }}>
          {r.score}
          <span className="small muted">/100</span>
        </span>
      </div>
      {r.melody && (
        <div className="notes-row" style={{ margin: '10px 0' }}>
          {r.melody.notes.map((n, i) => (
            <span
              key={i}
              className={`notepill ${n.verdict === 'getroffen' ? 'ok' : n.verdict === 'zu hoch' ? 'hi' : n.verdict === 'zu tief' ? 'lo' : n.verdict === 'nicht gesungen' || n.verdict === 'daneben' ? 'miss' : 'hi'}`}
              title={n.verdict}
            >
              {midiToName(n.target)} {n.verdict === 'getroffen' ? '✓' : n.verdict === 'zu hoch' ? '↑' : n.verdict === 'zu tief' ? '↓' : n.verdict === 'nicht gesungen' ? '–' : n.verdict === 'daneben' ? '≠' : '~'}
              {n.medianCents !== null && <span className="small"> {n.medianCents > 0 ? '+' : ''}{Math.round(n.medianCents)}ct</span>}
            </span>
          ))}
        </div>
      )}
      <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
        {r.feedback.map((f, i) => (
          <li key={i}>{f}</li>
        ))}
      </ul>
    </div>
  );
}
