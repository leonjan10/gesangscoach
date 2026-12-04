import { useMemo, useState } from 'react';
import { useStore } from '../app/state';
import type { ExerciseResult, SkillKey, VoiceTestResult } from '../data/types';
import { SKILL_LABELS } from '../data/types';
import { TopBar, Stat, formatDate } from '../components/ui';
import { mean, midiToName } from '../audio/music';
import { getExercise } from '../training/exercises';
import { RangeBar } from '../components/TestResultView';

const WEEK = 7 * 86400e3;

/** Single-series line chart with hover/tap tooltip per point (native SVG title). */
function LineChart({ points, unit = '', height = 120, max = 100 }: { points: { x: number; y: number; label: string }[]; unit?: string; height?: number; max?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  if (points.length < 2) return <p className="small muted">Noch zu wenige Datenpunkte.</p>;
  const w = 320;
  const pad = { l: 28, r: 8, t: 10, b: 18 };
  const x0 = points[0].x;
  const x1 = points[points.length - 1].x;
  const X = (x: number) => pad.l + ((x - x0) / Math.max(1, x1 - x0)) * (w - pad.l - pad.r);
  const Y = (y: number) => pad.t + (1 - y / max) * (height - pad.t - pad.b);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join(' ');
  const h = hover !== null ? points[hover] : null;
  return (
    <div style={{ position: 'relative' }}>
      <svg viewBox={`0 0 ${w} ${height}`} style={{ width: '100%', height: 'auto' }} role="img" aria-label="Verlauf">
        {[0, max / 2, max].map((g) => (
          <g key={g}>
            <line x1={pad.l} x2={w - pad.r} y1={Y(g)} y2={Y(g)} stroke="var(--line)" strokeWidth={1} />
            <text x={pad.l - 4} y={Y(g) + 3} fontSize="9" textAnchor="end" fill="var(--muted)">
              {Math.round(g)}
            </text>
          </g>
        ))}
        <text x={pad.l} y={height - 4} fontSize="9" fill="var(--muted)">
          {points[0].label}
        </text>
        <text x={w - pad.r} y={height - 4} fontSize="9" textAnchor="end" fill="var(--muted)">
          {points[points.length - 1].label}
        </text>
        <path d={d} fill="none" stroke="var(--accent2)" strokeWidth={2} strokeLinejoin="round" />
        {points.map((p, i) => (
          <g key={i} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onClick={() => setHover(i)}>
            <circle cx={X(p.x)} cy={Y(p.y)} r={12} fill="transparent" />
            <circle cx={X(p.x)} cy={Y(p.y)} r={hover === i ? 5 : 3.5} fill="var(--accent2)" stroke="var(--card)" strokeWidth={2} />
          </g>
        ))}
      </svg>
      {h && (
        <div className="small" style={{ position: 'absolute', top: 0, right: 0, background: 'var(--card2)', border: '1px solid var(--line)', borderRadius: 8, padding: '2px 8px' }}>
          {h.label}: <b>{Math.round(h.y)}{unit}</b>
        </div>
      )}
    </div>
  );
}

export default function Progress() {
  const [results] = useStore<ExerciseResult>('exerciseResults', (a, b) => a.date - b.date);
  const [tests] = useStore<VoiceTestResult>('voiceTests', (a, b) => a.date - b.date);
  const [skill, setSkill] = useState<SkillKey>('accuracy');
  const [showTable, setShowTable] = useState(false);

  const weekly = useMemo(() => {
    if (!results.length) return [];
    const start = results[0].date;
    const weeks = new Map<number, ExerciseResult[]>();
    for (const r of results) {
      const w = Math.floor((r.date - start) / WEEK);
      weeks.set(w, [...(weeks.get(w) ?? []), r]);
    }
    return [...weeks.entries()].sort((a, b) => a[0] - b[0]).map(([w, rs]) => ({ w, rs, date: start + w * WEEK }));
  }, [results]);

  const skillPoints = weekly
    .map(({ rs, date }) => {
      const v = rs.map((r) => r.skills[skill]).filter((x): x is number => x !== undefined);
      return v.length ? { x: date, y: mean(v), label: formatDate(date) } : null;
    })
    .filter(Boolean) as { x: number; y: number; label: string }[];
  const minutes = weekly.map(({ rs, date }) => ({ x: date, y: rs.reduce((a, r) => a + r.durationSec, 0) / 60, label: formatDate(date) }));
  const maxMin = Math.max(10, ...minutes.map((m) => m.y));
  const totalMin = Math.round(results.reduce((a, r) => a + r.durationSec, 0) / 60);
  const days = new Set(results.map((r) => new Date(r.date).toDateString())).size;

  const perExercise = useMemo(() => {
    const m = new Map<string, ExerciseResult[]>();
    results.forEach((r) => m.set(r.exerciseId, [...(m.get(r.exerciseId) ?? []), r]));
    return [...m.entries()].map(([id, rs]) => ({
      id,
      first: mean(rs.slice(0, 3).map((r) => r.score)),
      recent: mean(rs.slice(-3).map((r) => r.score)),
      level: rs[rs.length - 1].level,
      n: rs.length,
    }));
  }, [results]);

  return (
    <div>
      <TopBar title="Fortschritt" backTo="" />
      <div className="grid2" style={{ marginBottom: 14 }}>
        <Stat v={`${totalMin} min`} l="Gesamte Übungszeit" />
        <Stat v={days} l="Tage mit Training" />
        <Stat v={results.length} l="Übungen absolviert" />
        <Stat v={tests.length} l="Stimmtests" />
      </div>
      <p className="small muted">Kein Streak, keine Strafe für Pausen – nur deine Entwicklung.</p>

      <div className="card">
        <h3>Fähigkeit im Wochenverlauf</h3>
        <select value={skill} onChange={(e) => setSkill(e.target.value as SkillKey)} style={{ marginBottom: 8 }} aria-label="Fähigkeit wählen">
          {(Object.keys(SKILL_LABELS) as SkillKey[]).map((k) => (
            <option key={k} value={k}>
              {SKILL_LABELS[k]}
            </option>
          ))}
        </select>
        <LineChart points={skillPoints} />
        <p className="small muted">Wochendurchschnitt der Übungswerte (0–100). Tippe auf einen Punkt für den Wert.</p>
      </div>

      <div className="card">
        <h3>Übungsminuten pro Woche</h3>
        <LineChart points={minutes} unit=" min" max={Math.ceil(maxMin / 10) * 10} />
      </div>

      {tests.length > 0 && (
        <div className="card">
          <h3>Bequemer Bereich je Stimmtest</h3>
          {tests.map((t) => (
            <div key={t.id} style={{ marginBottom: 8 }}>
              <div className="small muted">
                {formatDate(t.date)}
                {t.range.comfortLow !== null && ` · ${midiToName(t.range.comfortLow)}–${midiToName(t.range.comfortHigh!)}`}
              </div>
              <RangeBar range={t.range} />
            </div>
          ))}
        </div>
      )}

      {perExercise.length > 0 && (
        <div className="card">
          <div className="row between">
            <h3 style={{ margin: 0 }}>Übungen: Anfang vs. zuletzt</h3>
            <button className="chip" onClick={() => setShowTable(!showTable)}>
              {showTable ? 'Weniger' : 'Tabelle'}
            </button>
          </div>
          <table style={{ marginTop: 8 }}>
            <thead>
              <tr>
                <th>Übung</th>
                <th>Anfang</th>
                <th>Zuletzt</th>
                <th>Stufe</th>
              </tr>
            </thead>
            <tbody>
              {(showTable ? perExercise : perExercise.slice(0, 6)).map((p) => (
                <tr key={p.id}>
                  <td>{getExercise(p.id)?.title ?? p.id}</td>
                  <td>{Math.round(p.first)}</td>
                  <td className={p.recent > p.first + 2 ? 'good' : p.recent < p.first - 2 ? 'badc' : ''}>
                    {Math.round(p.recent)} {p.recent > p.first + 2 ? '▲' : p.recent < p.first - 2 ? '▼' : ''}
                  </td>
                  <td>{p.level}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {results.length === 0 && <div className="card muted">Sobald du Übungen machst, siehst du hier deine Entwicklung.</div>}
    </div>
  );
}
