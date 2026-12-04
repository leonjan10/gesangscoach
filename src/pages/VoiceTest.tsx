/**
 * Comprehensive initial voice test (~15–25 min). Every step can be skipped,
 * and the test can be stopped at any time for health reasons.
 */
import { useMemo, useRef, useState } from 'react';
import { useApp, useStore } from '../app/state';
import { go } from '../app/router';
import { HealthModal, HealthStop, TopBar } from '../components/ui';
import FreeCapture from '../components/FreeCapture';
import TaskRunner, { type TaskResult } from '../components/TaskRunner';
import { getExercise, type GeneratedTask } from '../training/exercises';
import { rangeCtx, defaultRange } from '../training/coach';
import { emptyRaw, estimateVoiceType, evaluateTest, type TestRaw } from '../training/voiceAnalysis';
import { scoreGlide, scoreNote, stableExtremes, type Frame } from '../training/scoring';
import { midiToName, median } from '../audio/music';
import { playNote, click } from '../audio/synth';
import { engine } from '../audio/engine';
import { useMic, useWakeLock } from '../app/hooks';
import PitchChart, { type ChartTarget } from '../components/PitchChart';
import PitchReadout from '../components/PitchReadout';
import { ctxToPerf, sleep } from '../audio/timing';
import { put, uid } from '../data/db';
import type { VoiceTestResult } from '../data/types';
import TestResultView from '../components/TestResultView';

type StepId = 'intro' | 'center' | 'low' | 'high' | 'comfort' | 'pitch' | 'hold' | 'intervals' | 'melodies' | 'breath' | 'agility' | 'rhythm' | 'dynamics' | 'self' | 'result';

const STEPS: { id: StepId; title: string; minutes: number }[] = [
  { id: 'intro', title: 'Vorbereitung', minutes: 1 },
  { id: 'center', title: 'Deine Mittellage', minutes: 1 },
  { id: 'low', title: 'Tiefster Ton', minutes: 1 },
  { id: 'high', title: 'Höchster Ton', minutes: 1 },
  { id: 'comfort', title: 'Bequemer Bereich', minutes: 4 },
  { id: 'pitch', title: 'Töne nachsingen', minutes: 2 },
  { id: 'hold', title: 'Töne halten', minutes: 1.5 },
  { id: 'intervals', title: 'Intervalle', minutes: 2 },
  { id: 'melodies', title: 'Melodien', minutes: 2.5 },
  { id: 'breath', title: 'Atem', minutes: 1 },
  { id: 'agility', title: 'Beweglichkeit', minutes: 1.5 },
  { id: 'rhythm', title: 'Rhythmus', minutes: 1.5 },
  { id: 'dynamics', title: 'Dynamik', minutes: 1 },
  { id: 'self', title: 'Selbsteinschätzung', minutes: 1 },
  { id: 'result', title: 'Ergebnis', minutes: 0 },
];

const SELF_QUESTIONS = [
  { id: 'comfort', q: 'Wie angenehm fühlt sich Singen für dich gerade an?', lo: 'unangenehm', hi: 'sehr angenehm' },
  { id: 'confidence', q: 'Wie sicher fühlst du dich, Töne zu treffen?', lo: 'unsicher', hi: 'sehr sicher' },
  { id: 'strain', q: 'Wie viel Druck/Enge spürst du bei hohen Tönen?', lo: 'kaum', hi: 'sehr viel' },
  { id: 'tone', q: 'Wie gefällt dir der Klang deiner Stimme?', lo: 'gar nicht', hi: 'sehr gut' },
  { id: 'experience', q: 'Wie viel Gesangserfahrung hast du (Chor, Band, Unterricht)?', lo: 'keine', hi: 'viel' },
];

export default function VoiceTest() {
  const { profile, updateProfile } = useApp();
  const [tests] = useStore<VoiceTestResult>('voiceTests', (a, b) => b.date - a.date);
  const [stepIdx, setStepIdx] = useState(0);
  const [raw, setRaw] = useState<TestRaw>(emptyRaw);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [health, setHealth] = useState(false);
  const [saved, setSaved] = useState<VoiceTestResult | null>(null);
  const [center, setCenter] = useState<number | null>(null);
  const step = STEPS[stepIdx];
  const seed = useRef(Date.now());

  // working range for task generation: measured as far as available, else defaults
  const work = useMemo(() => {
    const d = defaultRange(profile.voiceCategory);
    const cl = raw.range.comfortLow ?? (center !== null ? center - 4 : d.low);
    const ch = raw.range.comfortHigh ?? (center !== null ? center + 6 : d.high);
    return { ...rangeCtx({ ...profile, range: { ...profile.range, comfortLow: cl, comfortHigh: ch } }, null, seed.current) };
  }, [raw.range, center, profile]);

  const next = () => setStepIdx((i) => Math.min(STEPS.length - 1, i + 1));
  const skip = () => {
    setSkipped((s) => [...s, step.id]);
    next();
  };

  async function finishTest(aborted = false) {
    const ev = evaluateTest(raw);
    const now = Date.now();
    const result: VoiceTestResult = {
      id: uid(),
      updatedAt: now,
      date: now,
      range: raw.range,
      skills: ev.skills,
      details: { breaks: raw.breaks, center },
      level: ev.level,
      strengths: ev.strengths,
      weaknesses: ev.weaknesses,
      skipped,
      abortedForHealth: aborted,
    };
    await put('voiceTests', result);
    const range = {
      lowest: raw.range.lowest ?? profile.range.lowest,
      highest: raw.range.highest ?? profile.range.highest,
      comfortLow: raw.range.comfortLow ?? profile.range.comfortLow,
      comfortHigh: raw.range.comfortHigh ?? profile.range.comfortHigh,
    };
    await updateProfile({
      ...profile,
      range,
      voiceType: estimateVoiceType(range, profile.voiceCategory) ?? profile.voiceType,
      // test measurements replace older values for the measured skills
      skills: { ...profile.skills, ...ev.skills },
      registerBreaks: raw.breaks.length ? [...new Set(raw.breaks.map((b) => Math.round(b)))] : profile.registerBreaks,
      selfAssessment: { ...profile.selfAssessment, ...raw.selfAssessment },
      testedAt: now,
    });
    setSaved(result);
    setStepIdx(STEPS.length - 1);
  }

  const totalMin = STEPS.reduce((a, s) => a + s.minutes, 0);

  return (
    <div>
      <TopBar title="Stimmtest" backTo="" />
      <div className="steps">
        {STEPS.map((s, i) => (
          <span key={s.id} className={i < stepIdx ? 'done' : i === stepIdx ? 'cur' : ''} />
        ))}
      </div>
      <div className="row between" style={{ marginBottom: 10 }}>
        <h2 style={{ margin: 0 }}>
          {stepIdx > 0 && step.id !== 'result' ? `${stepIdx}. ` : ''}
          {step.title}
        </h2>
        {step.id !== 'intro' && step.id !== 'result' && (
          <button className="chip" onClick={skip}>
            Überspringen
          </button>
        )}
      </div>

      {step.id === 'intro' && (
        <div className="stack">
          <p>
            Der Test dauert etwa <b>{Math.round(totalMin)} Minuten</b> und besteht aus {STEPS.length - 2} kurzen Teilen. Du kannst jeden Teil überspringen und jederzeit abbrechen.
          </p>
          <div className="card small">
            <b>So bekommst du gute Messwerte:</b>
            <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
              <li>Ruhiger Raum, keine Musik im Hintergrund.</li>
              <li>Handy ca. 20–40 cm vor dem Mund, Mikrofon nicht verdecken.</li>
              <li>Kopfhörer sind ideal (die App spielt Töne vor).</li>
              <li>Ein Glas Wasser bereitstellen.</li>
            </ul>
          </div>
          <div className="card warn small">
            <b>Wichtig:</b> Es geht nicht darum, Extremtöne zu erzwingen. Sing nur so hoch und tief, wie es <b>ohne Druck</b> geht. Bei Schmerz, Kratzen oder Heiserkeit: roter Knopf unten rechts.
          </div>
          <p className="small muted">
            Was gemessen wird: Tonhöhe, Stabilität, Timing und relative Lautstärke. Was NICHT zuverlässig messbar ist: Klangfarbe, Technik und Ausdruck – dazu fragen wir dich am Ende selbst.
          </p>
          <button className="btn block big" onClick={next}>
            Los geht’s
          </button>
        </div>
      )}

      {step.id === 'center' && (
        <div className="stack">
          <p>Summe oder singe 3–4 Sekunden lang einen Ton, der sich ganz <b>bequem und natürlich</b> anfühlt – etwa in der Höhe deiner Sprechstimme. Auf „mmm“ oder „aaa“.</p>
          <FreeCapture
            maxSec={10}
            onDone={(f) => {
              const v = f.filter((x) => x.midi !== null).map((x) => x.midi as number);
              if (v.length > 20) {
                setCenter(Math.round(median(v)));
                next();
              } else alert('Kein Ton erkannt. Bitte etwas lauter singen und nochmal versuchen.');
            }}
          />
        </div>
      )}

      {step.id === 'low' && (
        <div className="stack">
          <p>
            Starte bei deinem bequemen Ton{center !== null ? ` (${midiToName(center)})` : ''} und <b>gleite langsam nach unten</b>, so tief es ohne Pressen geht. Bleib am tiefsten Punkt kurz stehen (½ Sekunde), dann „Fertig“.
          </p>
          <p className="small muted">Knarzen („Vocal Fry“) zählt nicht – nur ein Ton mit klarer Tonhöhe.</p>
          <FreeCapture
            maxSec={20}
            refNote={center}
            onDone={(f) => {
              const ex = stableExtremes(f, 0.3);
              if (ex.low === null) return alert('Kein stabiler Ton erkannt – versuche, unten kurz stehen zu bleiben.');
              setRaw((r) => ({ ...r, range: { ...r.range, lowest: Math.round(ex.low!) } }));
              next();
            }}
          />
        </div>
      )}

      {step.id === 'high' && (
        <div className="stack">
          <p>
            Jetzt <b>langsam nach oben gleiten</b> – gern auch in die Kopfstimme (leichter, „hohler“ Klang). Nur so hoch, wie es <b>ohne Druck</b> geht, oben kurz halten, dann „Fertig“.
          </p>
          <FreeCapture
            maxSec={20}
            refNote={center}
            onDone={(f) => {
              const ex = stableExtremes(f, 0.3);
              if (ex.high === null) return alert('Kein stabiler Ton erkannt – versuche, oben kurz stehen zu bleiben.');
              const g = scoreGlide(f);
              setRaw((r) => ({ ...r, range: { ...r.range, highest: Math.round(ex.high!) }, glideSmoothness: g.smoothness, breaks: g.breaks }));
              next();
            }}
          />
        </div>
      )}

      {step.id === 'comfort' && (
        <ComfortLadder
          center={center ?? work.low + 4}
          lowest={raw.range.lowest}
          highest={raw.range.highest}
          onDone={(low, high, scores) => {
            setRaw((r) => ({ ...r, range: { ...r.range, comfortLow: low, comfortHigh: high }, pitchMatch: [...r.pitchMatch, ...scores] }));
            next();
          }}
        />
      )}

      {step.id === 'pitch' && (
        <TaskSequence
          key="pitch"
          intro="Ein Ton wird vorgespielt. Nach dem Einzählen singst du ihn nach und hältst ihn kurz."
          tasks={[1, 2, 3, 4].map((lv, i) => ({ ...getExercise('single-note')!.generate(Math.min(5, lv + 1), { ...work, seed: work.seed + i * 7 }), guide: false }))}
          kind="melody"
          skills={['accuracy', 'ear']}
          onDone={(rs) => {
            setRaw((r) => ({ ...r, pitchMatch: [...r.pitchMatch, ...rs.map((x) => x.skills.accuracy ?? x.score)] }));
            next();
          }}
        />
      )}

      {step.id === 'hold' && (
        <TaskSequence
          key="hold"
          intro="Halte den vorgespielten Ton etwa 5 Sekunden so ruhig wie möglich."
          tasks={[work.low + 3, work.high - 3].map((m) => ({ notes: [{ midi: m, beats: 7 }], bpm: 80, listenFirst: true, guide: false, sustain: { midi: m, seconds: 5 }, description: `Ton ${midiToName(m)} 5 s halten` }))}
          kind="sustain"
          skills={['stability']}
          onDone={(rs) => {
            setRaw((r) => ({ ...r, holds: rs.map((x) => x.skills.stability ?? 0) }));
            next();
          }}
        />
      )}

      {step.id === 'intervals' && (
        <TaskSequence
          key="intervals"
          intro="Du hörst zwei Töne nacheinander. Sing beide nach – achte auf die Richtung."
          tasks={[1, 2, 3, 4].map((lv, i) => getExercise('two-notes')!.generate(lv, { ...work, seed: work.seed + 100 + i * 13 }))}
          kind="melody"
          skills={['ear', 'transitions']}
          onDone={(rs) => {
            setRaw((r) => ({ ...r, intervals: rs.map((x) => x.score) }));
            next();
          }}
        />
      )}

      {step.id === 'melodies' && (
        <TaskSequence
          key="melodies"
          intro="Kurze Melodien: erst anhören, dann als Echo nachsingen."
          tasks={[1, 2, 4].map((lv, i) => getExercise('melody-echo')!.generate(lv, { ...work, seed: work.seed + 200 + i * 17 }))}
          kind="melody"
          skills={['ear']}
          onDone={(rs) => {
            setRaw((r) => ({ ...r, melodies: rs.map((x) => x.score) }));
            next();
          }}
        />
      )}

      {step.id === 'breath' && (
        <TaskSequence
          key="breath"
          intro="Atme tief ein und halte einen bequemen Ton so lange, wie es angenehm geht. Nicht bis zum letzten Rest pressen!"
          tasks={[{ notes: [{ midi: Math.round((work.low + work.high) / 2) - 2, beats: 30 }], bpm: 80, listenFirst: true, guide: false, sustain: { midi: Math.round((work.low + work.high) / 2) - 2, seconds: 20 }, description: 'So lange wie angenehm halten' }]}
          kind="sustain"
          skills={['breath', 'stability']}
          onDone={(rs) => {
            const d = rs[0]?.details as { duration?: number; levelStdDb?: number | null } | undefined;
            setRaw((r) => ({ ...r, breath: d ? { duration: d.duration ?? 0, levelStdDb: d.levelStdDb ?? null } : null }));
            next();
          }}
        />
      )}

      {step.id === 'agility' && (
        <TaskSequence
          key="agility"
          intro="Kurze, schnellere Tonfolgen. Leicht und locker auf „da“ singen."
          tasks={[2, 4].map((lv, i) => ({ ...getExercise('agility-runs')!.generate(lv, { ...work, seed: work.seed + 300 + i }), guide: false }))}
          kind="melody"
          skills={['agility']}
          onDone={(rs) => {
            setRaw((r) => ({ ...r, agility: rs.map((x) => x.score) }));
            next();
          }}
        />
      )}

      {step.id === 'rhythm' && (
        <TaskSequence
          key="rhythm"
          intro="Hör den Rhythmus, dann nach dem Einzählen auf „ta“ nachsingen. Kopfhörer helfen."
          tasks={[1, 3].map((lv) => getExercise('rhythm-ta')!.generate(lv, work))}
          kind="rhythm"
          skills={['rhythm']}
          onDone={(rs) => {
            setRaw((r) => ({ ...r, rhythm: rs.map((x) => x.score) }));
            next();
          }}
        />
      )}

      {step.id === 'dynamics' && (
        <TaskSequence
          key="dyn"
          intro="Sing denselben Ton erst leise, dann kräftig. Die Tonhöhe soll gleich bleiben."
          tasks={[getExercise('messa-di-voce')!.generate(1, work)]}
          kind="dynamics"
          skills={['dynamics']}
          onDone={(rs) => {
            setRaw((r) => ({ ...r, dynamics: rs[0]?.skills.dynamics ?? null }));
            next();
          }}
        />
      )}

      {step.id === 'self' && (
        <div className="stack">
          <p className="muted">Manche Dinge kann ein Handy-Mikrofon nicht beurteilen. Deine Einschätzung wird getrennt als „Selbsteinschätzung“ gespeichert.</p>
          {SELF_QUESTIONS.map((q) => (
            <div className="card" key={q.id}>
              <p style={{ marginBottom: 8 }}>{q.q}</p>
              <div className="row between">
                {[1, 2, 3, 4, 5].map((v) => (
                  <button
                    key={v}
                    className={`chip ${raw.selfAssessment[q.id] === v ? 'on' : ''}`}
                    style={{ minWidth: 48, justifyContent: 'center' }}
                    onClick={() => setRaw((r) => ({ ...r, selfAssessment: { ...r.selfAssessment, [q.id]: v } }))}
                  >
                    {v}
                  </button>
                ))}
              </div>
              <div className="row between small muted">
                <span>{q.lo}</span>
                <span>{q.hi}</span>
              </div>
            </div>
          ))}
          <button className="btn block big" onClick={() => void finishTest()}>
            Auswertung anzeigen
          </button>
        </div>
      )}

      {step.id === 'result' && saved && (
        <div className="stack">
          <TestResultView result={saved} previous={tests.find((t) => t.id !== saved.id && t.date < saved.date)} />
          <button className="btn block big" onClick={() => go('')}>
            Zum Dashboard
          </button>
        </div>
      )}

      {step.id !== 'result' && step.id !== 'intro' && <HealthStop onStop={() => setHealth(true)} />}
      {health && (
        <HealthModal
          onClose={() => {
            setHealth(false);
            engine.stop();
            if (stepIdx > 2) {
              if (confirm('Test hier beenden und die bisherigen Ergebnisse speichern?')) void finishTest(true);
            } else go('');
          }}
        />
      )}
    </div>
  );
}

/** Runs several tasks in a row; "Weiter" after each result, "Überspringen" possible. */
function TaskSequence({
  tasks,
  kind,
  skills,
  intro,
  onDone,
}: {
  tasks: GeneratedTask[];
  kind: 'melody' | 'sustain' | 'rhythm' | 'dynamics';
  skills: import('../data/types').SkillKey[];
  intro: string;
  onDone: (r: TaskResult[]) => void;
}) {
  const [i, setI] = useState(0);
  const [results, setResults] = useState<TaskResult[]>([]);
  const [current, setCurrent] = useState<TaskResult | null>(null);
  const advance = (r: TaskResult | null) => {
    const all = r ? [...results, r] : results;
    setResults(all);
    setCurrent(null);
    if (i + 1 >= tasks.length) onDone(all);
    else setI(i + 1);
  };
  return (
    <div className="stack">
      <p>{intro}</p>
      <div className="row between small muted">
        <span>
          Aufgabe {i + 1} von {tasks.length}
        </span>
        {!current && (
          <button className="chip" onClick={() => advance(null)}>
            Diese Aufgabe überspringen
          </button>
        )}
      </div>
      <TaskRunner key={i} task={tasks[i]} kind={kind} skills={skills} onResult={setCurrent} />
      {current && (
        <button className="btn teal block big" onClick={() => advance(current.noVoice ? null : current)}>
          {i + 1 >= tasks.length ? 'Weiter zum nächsten Teil →' : 'Nächste Aufgabe →'}
        </button>
      )}
    </div>
  );
}

/**
 * Comfortable range: step-wise up and down from the center. Each note:
 * listen → sing 2.5 s → the singer rates how it felt. Stops at "anstrengend".
 */
function ComfortLadder({
  center,
  lowest,
  highest,
  onDone,
}: {
  center: number;
  lowest: number | null;
  highest: number | null;
  onDone: (low: number, high: number, scores: number[]) => void;
}) {
  const { settings } = useApp();
  const mic = useMic(20);
  const [dir, setDir] = useState<'up' | 'down'>('up');
  const [note, setNote] = useState(center);
  const [phase, setPhase] = useState<'ready' | 'busy' | 'rate'>('ready');
  const [lastScore, setLastScore] = useState<number | null>(null);
  const [comfortHigh, setComfortHigh] = useState(center);
  const [comfortLow, setComfortLow] = useState(center);
  const scores = useRef<number[]>([]);
  const targetsRef = useRef<ChartTarget[]>([]);
  useWakeLock(true);

  const upLimit = highest !== null ? highest - 1 : center + 14;
  const downLimit = lowest !== null ? lowest + 1 : center - 12;

  async function tryNote() {
    const ok = await mic.start();
    if (!ok) return;
    setPhase('busy');
    playNote(note, 0, 1);
    await sleep(1300);
    const ctx = engine.getContext();
    const t0 = ctx.currentTime + 0.05;
    click(t0, true);
    click(t0 + 0.5);
    const startPerf = ctxToPerf(t0 + 1);
    targetsRef.current = [{ midi: note, startAt: startPerf, endAt: startPerf + 2500 }];
    mic.clear();
    await sleep(Math.max(0, startPerf - performance.now()) + 2800);
    const frames: Frame[] = mic.framesRef.current.filter((f) => f.at >= startPerf).map((f) => ({ t: (f.at - startPerf) / 1000, midi: f.midi, db: f.db }));
    const s = scoreNote(frames, { midi: note, start: 0, end: 2.5 }, 0, settings.toleranceCents);
    setLastScore(Math.round(s.score));
    setPhase('rate');
  }

  function rate(r: 'leicht' | 'geht' | 'anstrengend' | 'nicht') {
    if (lastScore !== null && r !== 'nicht') scores.current.push(lastScore);
    const ok = r === 'leicht' || r === 'geht';
    if (dir === 'up') {
      if (ok) setComfortHigh(note);
      const nextNote = note + 2;
      if (!ok || nextNote > upLimit) {
        setDir('down');
        setNote(center - 2);
      } else setNote(nextNote);
    } else {
      if (ok) setComfortLow(note);
      const nextNote = note - 2;
      if (!ok || nextNote < downLimit) {
        mic.stop();
        const low = ok ? note : comfortLow;
        onDone(Math.min(low, center), Math.max(comfortHigh, center), scores.current);
        return;
      }
      setNote(nextNote);
    }
    setLastScore(null);
    setPhase('ready');
  }

  return (
    <div className="stack">
      <p>
        Wir gehen in Ganztonschritten {dir === 'up' ? 'nach oben' : 'nach unten'}. Hör den Ton, sing ihn nach dem Klick 2–3 Sekunden auf „a“ und sag uns, wie es sich anfühlte.
      </p>
      <div className="card center">
        <div className="muted small">{dir === 'up' ? 'Aufwärts' : 'Abwärts'} · aktueller Ton</div>
        <div style={{ fontSize: '2.4rem', fontWeight: 800 }}>{midiToName(note)}</div>
        <div className="small muted">
          bequem bisher: {midiToName(Math.min(comfortLow, center))} – {midiToName(Math.max(comfortHigh, center))}
        </div>
      </div>
      <div className="pitchbox">
        <PitchReadout latest={mic.latest} state={mic.state} target={note} tolerance={settings.toleranceCents} />
        <PitchChart framesRef={mic.framesRef} targetsRef={targetsRef} windowSec={4} height={180} />
      </div>
      {phase === 'ready' && (
        <button className="btn block big" onClick={tryNote}>
          ▶ Ton {midiToName(note)} versuchen
        </button>
      )}
      {phase === 'busy' && <div className="card center hero">Hören … dann nach dem zweiten Klick singen</div>}
      {phase === 'rate' && (
        <div className="stack">
          {lastScore !== null && <p className="center small muted">Treffsicherheit dieses Tons: {lastScore}/100</p>}
          <b>Wie hat sich der Ton angefühlt?</b>
          <div className="grid2">
            <button className="btn teal" onClick={() => rate('leicht')}>
              😌 leicht
            </button>
            <button className="btn secondary" onClick={() => rate('geht')}>
              🙂 geht gut
            </button>
            <button className="btn secondary" onClick={() => rate('anstrengend')}>
              😬 anstrengend
            </button>
            <button className="btn secondary" onClick={() => rate('nicht')}>
              ✕ nicht erreicht
            </button>
          </div>
          <button className="chip" onClick={() => setPhase('ready')}>
            Nochmal versuchen
          </button>
        </div>
      )}
    </div>
  );
}
