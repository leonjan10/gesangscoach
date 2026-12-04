import type { SkillKey, VoiceRange, VoiceTestResult } from '../data/types';
import { SKILL_LABELS } from '../data/types';
import { midiToName } from '../audio/music';
import { SkillBars, formatDate } from './ui';
import { estimateVoiceType, exercisesForSkill, weekPlan } from '../training/voiceAnalysis';
import { useApp } from '../app/state';
import { go } from '../app/router';

/** Piano-like bar: extreme range (light) and comfortable range (bright). */
export function RangeBar({ range, compare }: { range: VoiceRange; compare?: VoiceRange }) {
  const lo = 36; // C2
  const hi = 84; // C6
  const w = 340;
  const x = (m: number) => ((m - lo) / (hi - lo)) * w;
  const has = (a: number | null, b: number | null) => a !== null && b !== null;
  return (
    <svg viewBox={`0 0 ${w} 64`} style={{ width: '100%', height: 'auto' }} role="img" aria-label="Stimmumfang">
      {Array.from({ length: hi - lo + 1 }, (_, i) => lo + i)
        .filter((m) => m % 12 === 0)
        .map((m) => (
          <g key={m}>
            <line x1={x(m)} x2={x(m)} y1={6} y2={42} stroke="var(--line)" />
            <text x={x(m) + 2} y={58} fontSize="10" fill="var(--muted)">
              {midiToName(m)}
            </text>
          </g>
        ))}
      <rect x={0} y={20} width={w} height={8} rx={4} fill="var(--card2)" />
      {compare && has(compare.comfortLow, compare.comfortHigh) && (
        <rect x={x(compare.comfortLow!)} y={34} width={Math.max(2, x(compare.comfortHigh!) - x(compare.comfortLow!))} height={5} rx={2} fill="var(--muted)" opacity={0.6} />
      )}
      {has(range.lowest, range.highest) && (
        <rect x={x(range.lowest!)} y={18} width={Math.max(2, x(range.highest!) - x(range.lowest!))} height={12} rx={6} fill="var(--accent)" opacity={0.35} />
      )}
      {has(range.comfortLow, range.comfortHigh) && (
        <rect x={x(range.comfortLow!)} y={18} width={Math.max(2, x(range.comfortHigh!) - x(range.comfortLow!))} height={12} rx={6} fill="var(--accent2)" />
      )}
    </svg>
  );
}

export default function TestResultView({ result, previous }: { result: VoiceTestResult; previous?: VoiceTestResult }) {
  const { profile } = useApp();
  const vt = estimateVoiceType(result.range, profile.voiceCategory);
  const r = result.range;
  const plan = weekPlan(result.weaknesses as SkillKey[]);
  return (
    <div className="stack">
      {result.abortedForHealth && <div className="card warn small">Der Test wurde vorzeitig beendet. Die Ergebnisse sind daher unvollständig.</div>}
      <div className="card hero">
        <div className="small muted">Stimmtest vom {formatDate(result.date, true)}</div>
        <h2 style={{ margin: '4px 0' }}>{result.level}</h2>
        <p className="small muted" style={{ margin: 0 }}>
          Gesamteinschätzung aus den gemessenen Werten – eine Momentaufnahme, kein Urteil.
        </p>
      </div>

      <div className="card">
        <h3>Tonumfang</h3>
        <RangeBar range={r} compare={previous?.range} />
        <table>
          <tbody>
            <tr>
              <td>Bequemer Bereich</td>
              <td>
                <b>{r.comfortLow !== null && r.comfortHigh !== null ? `${midiToName(r.comfortLow)} – ${midiToName(r.comfortHigh)}` : '–'}</b>{' '}
                <span className="badge measured">gemessen + dein Gefühl</span>
              </td>
            </tr>
            <tr>
              <td>Gerade noch erreichbar</td>
              <td>
                {r.lowest !== null ? midiToName(r.lowest) : '–'} – {r.highest !== null ? midiToName(r.highest) : '–'} <span className="badge measured">gemessen</span>
              </td>
            </tr>
            {previous && previous.range.comfortLow !== null && (
              <tr>
                <td>Vorher (bequem)</td>
                <td className="muted">
                  {midiToName(previous.range.comfortLow)} – {midiToName(previous.range.comfortHigh!)}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {Array.isArray((result.details as { breaks?: number[] }).breaks) && (result.details as { breaks: number[] }).breaks.length > 0 && (
          <p className="small" style={{ marginTop: 8 }}>
            Möglicher Registerwechsel um {[...new Set((result.details as { breaks: number[] }).breaks.map((b) => midiToName(Math.round(b))))].join(', ')} <span className="badge estimated">geschätzt</span>
          </p>
        )}
      </div>

      {vt && (
        <div className="card">
          <h3>
            Geschätzte Stimmlage: {vt.type} <span className="badge estimated">geschätzt</span>
          </h3>
          <p className="small muted">{vt.note}</p>
        </div>
      )}

      <div className="card">
        <h3>Fähigkeiten {previous && <span className="small muted">(± zum letzten Test)</span>}</h3>
        <SkillBars skills={result.skills} compare={previous?.skills} />
      </div>

      <div className="grid2">
        <div className="card">
          <h3>💪 Stärken</h3>
          {result.strengths.length ? (
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              {result.strengths.map((s) => (
                <li key={s}>{SKILL_LABELS[s as keyof typeof SKILL_LABELS] ?? s}</li>
              ))}
            </ul>
          ) : (
            <p className="small muted">Noch keine klaren Stärken messbar – das kommt mit dem Training.</p>
          )}
        </div>
        <div className="card">
          <h3>🎯 Entwicklungsfelder</h3>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {result.weaknesses.map((s) => (
              <li key={s}>{SKILL_LABELS[s as keyof typeof SKILL_LABELS] ?? s}</li>
            ))}
          </ul>
        </div>
      </div>

      <div className="card">
        <h3>Passende Übungen</h3>
        <div className="list">
          {result.weaknesses.flatMap((w) => exercisesForSkill(w as keyof typeof SKILL_LABELS).slice(0, 2).map((e) => ({ e, w }))).filter((x, i, a) => a.findIndex((y) => y.e.id === x.e.id) === i).map(({ e, w }) => (
            <button key={e.id} className="item" onClick={() => go(`exercise/${e.id}`)}>
              <span className="icon">▶</span>
              <div className="grow">
                <div className="title">{e.title}</div>
                <div className="small muted">für {SKILL_LABELS[w as keyof typeof SKILL_LABELS]}</div>
              </div>
            </button>
          ))}
        </div>
      </div>

      <div className="card">
        <h3>Vorschlag für die nächsten 4 Wochen</h3>
        <p className="small muted">Ein Rahmen, kein Zwang. Das Dashboard schlägt dir täglich passende Übungen vor.</p>
        {plan.map((p) => (
          <div key={p.week} style={{ marginBottom: 10 }}>
            <b>{p.week}:</b> {p.focus}
            <div className="small muted">{p.exercises.join(' · ')}</div>
          </div>
        ))}
        <p className="small">Wiederhole den Stimmtest in etwa 4 Wochen, um deine Entwicklung zu sehen.</p>
      </div>
      {result.skipped.length > 0 && <p className="small muted">Übersprungen: {result.skipped.length} Teil(e) – diese Werte fehlen in der Auswertung.</p>}
    </div>
  );
}
