import { useMemo, useState } from 'react';
import { useApp, useStore } from '../app/state';
import type { ExerciseResult } from '../data/types';
import { SKILL_LABELS } from '../data/types';
import { getExercise, transposeTask } from '../training/exercises';
import { nextLevel, rangeCtx } from '../training/coach';
import TaskRunner, { type TaskResult } from '../components/TaskRunner';
import { HealthModal, HealthStop, TopBar, formatDate } from '../components/ui';
import { pitchClassName } from '../audio/music';
import { postpone, saveExerciseResult } from '../training/persist';
import { go } from '../app/router';
import { VoiceRecorder } from '../audio/recorder';

interface Props {
  id: string;
  /** when used inside a session */
  session?: { index: number; total: number; onNext: () => void; onLater: () => void };
}

export default function ExercisePage({ id, session }: Props) {
  const ex = getExercise(id);
  const { profile, toast } = useApp();
  const [results] = useStore<ExerciseResult>('exerciseResults', (a, b) => a.date - b.date);
  const history = useMemo(() => results.filter((r) => r.exerciseId === id), [results, id]);
  const suggestion = useMemo(() => (ex ? nextLevel(history, ex.maxLevel) : { level: 1, reason: '' }), [history, ex]);
  const [levelOverride, setLevelOverride] = useState<number | null>(null);
  const [keyPc, setKeyPc] = useState<number | null>(null);
  const [tempo, setTempo] = useState(1);
  const [shift, setShift] = useState(0);
  const [seed, setSeed] = useState(() => Date.now());
  const [record, setRecord] = useState(false);
  const [last, setLast] = useState<TaskResult | null>(null);
  const [health, setHealth] = useState(false);
  const [showHow, setShowHow] = useState(history.length === 0);

  const level = levelOverride ?? suggestion.level;
  const task = useMemo(() => {
    if (!ex) return null;
    const t = ex.generate(level, rangeCtx(profile, keyPc, seed));
    return transposeTask({ ...t, bpm: Math.round(t.bpm * tempo) }, shift);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ex, level, keyPc, seed, tempo, shift, profile.range]);

  if (!ex || !task) return <TopBar title="Übung nicht gefunden" backTo="training" />;
  if (ex.kind === 'free') {
    go('free');
    return null;
  }

  async function onResult(r: TaskResult) {
    setLast(r);
    if (r.noVoice) return; // not stored, not counted
    await saveExerciseResult(ex!.id, level, r);
    if (r.recording) toast('Ergebnis & Aufnahme gespeichert');
  }

  const best = history.length ? Math.max(...history.map((h) => h.score)) : null;

  return (
    <div>
      {!session && <TopBar title={ex.title} backTo="training" />}
      {session && (
        <div className="row between" style={{ marginBottom: 8, marginTop: 40 }}>
          <h1 style={{ margin: 0, fontSize: '1.25rem' }}>{ex.title}</h1>
          <span className="badge">
            {session.index + 1} / {session.total}
          </span>
        </div>
      )}
      <p className="muted" style={{ marginBottom: 6 }}>
        {ex.summary}
      </p>
      <div className="chips" style={{ marginBottom: 10 }}>
        {ex.skills.map((s) => (
          <span key={s} className="badge">
            {SKILL_LABELS[s]}
          </span>
        ))}
        {best !== null && <span className="badge measured">Bestwert {best}</span>}
      </div>

      <details open={showHow} onToggle={(e) => setShowHow((e.target as HTMLDetailsElement).open)} className="card" style={{ padding: '8px 16px' }}>
        <summary>So geht’s</summary>
        <ul style={{ margin: '4px 0 8px', paddingLeft: 18 }}>
          {ex.howTo.map((h) => (
            <li key={h}>{h}</li>
          ))}
        </ul>
      </details>

      <details className="card" style={{ padding: '8px 16px' }}>
        <summary>
          Stufe {level}/{ex.maxLevel}
          {levelOverride === null ? ' (automatisch)' : ' (manuell)'} · Einstellungen
        </summary>
        <p className="small muted">{levelOverride === null ? suggestion.reason : 'Du hast die Stufe selbst gewählt.'}</p>
        <div className="chips" style={{ marginBottom: 10 }}>
          <button className={`chip ${levelOverride === null ? 'on' : ''}`} onClick={() => setLevelOverride(null)}>
            Auto
          </button>
          {Array.from({ length: ex.maxLevel }, (_, i) => i + 1).map((l) => (
            <button key={l} className={`chip ${levelOverride === l ? 'on' : ''}`} onClick={() => setLevelOverride(l)}>
              {l}
            </button>
          ))}
        </div>
        {ex.kind === 'melody' && (
          <>
            <label className="field">
              <span>Tonart (Grundton)</span>
              <select value={keyPc ?? ''} onChange={(e) => setKeyPc(e.target.value === '' ? null : Number(e.target.value))}>
                <option value="">Automatisch (passend zu deinem Bereich)</option>
                {Array.from({ length: 12 }, (_, pc) => (
                  <option key={pc} value={pc}>
                    {pitchClassName(pc)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Tempo: {Math.round(tempo * 100)} %</span>
              <input type="range" min={0.6} max={1.4} step={0.05} value={tempo} onChange={(e) => setTempo(Number(e.target.value))} />
            </label>
          </>
        )}
        <label className="field">
          <span>Tonhöhe verschieben: {shift > 0 ? '+' : ''}{shift} Halbtöne</span>
          <input type="range" min={-6} max={6} step={1} value={shift} onChange={(e) => setShift(Number(e.target.value))} />
        </label>
        {VoiceRecorder.isSupported() && (
          <label className="row" style={{ marginBottom: 8 }}>
            <input type="checkbox" checked={record} onChange={(e) => setRecord(e.target.checked)} /> Gesang dabei aufnehmen (für späteren Vergleich)
          </label>
        )}
        <button className="btn small secondary" onClick={() => setSeed(Date.now())}>
          🎲 Neue Variante
        </button>
      </details>

      <TaskRunner key={`${seed}-${level}-${keyPc}-${tempo}-${shift}`} task={task} kind={ex.kind as 'melody'} skills={ex.skills} onResult={onResult} record={record} />

      <div className="row" style={{ marginTop: 12 }}>
        {last && (
          <button className="btn secondary grow" onClick={() => setSeed(Date.now())}>
            🎲 Neue Variante
          </button>
        )}
        {session ? (
          <>
            {!last && (
              <button className="btn ghost" onClick={session.onLater}>
                Später
              </button>
            )}
            <button className="btn grow" onClick={session.onNext}>
              {last ? 'Nächste Übung →' : 'Überspringen →'}
            </button>
          </>
        ) : (
          !last && (
            <button className="btn ghost" onClick={() => void postpone(ex.id).then(() => toast('Für später gemerkt – erscheint auf dem Dashboard'))}>
              Für später merken
            </button>
          )
        )}
      </div>

      {history.length > 0 && !session && (
        <div className="card" style={{ marginTop: 14 }}>
          <h3>Verlauf</h3>
          <MiniHistory values={history.slice(-20).map((h) => h.score)} />
          <table>
            <tbody>
              {history
                .slice(-5)
                .reverse()
                .map((h) => (
                  <tr key={h.id}>
                    <td className="small">{formatDate(h.date, true)}</td>
                    <td className="small muted">Stufe {h.level}</td>
                    <td style={{ textAlign: 'right' }}>
                      <b>{h.score}</b>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}
      <HealthStop onStop={() => setHealth(true)} />
      {health && <HealthModal onClose={() => setHealth(false)} />}
    </div>
  );
}

export function MiniHistory({ values, height = 60 }: { values: number[]; height?: number }) {
  if (values.length < 2) return null;
  const w = 300;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${height - (v / 100) * (height - 6) - 3}`).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${height}`} style={{ width: '100%', height }} role="img" aria-label="Verlauf der Ergebnisse">
      <line x1={0} x2={w} y1={height - 0.75 * (height - 6) - 3} y2={height - 0.75 * (height - 6) - 3} stroke="var(--line)" strokeDasharray="4 4" />
      <polyline points={pts} fill="none" stroke="var(--accent2)" strokeWidth={2.5} strokeLinejoin="round" />
    </svg>
  );
}
