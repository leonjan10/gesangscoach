import { useState } from 'react';
import { useApp, useStore } from '../app/state';
import type { VoiceTestResult } from '../data/types';
import { Modal, SkillBars, TopBar, formatDate, Stat } from '../components/ui';
import TestResultView, { RangeBar } from '../components/TestResultView';
import { midiToName } from '../audio/music';
import { go } from '../app/router';

const SELF_LABELS: Record<string, string> = {
  comfort: 'Wohlgefühl beim Singen',
  confidence: 'Sicherheit beim Tontreffen',
  strain: 'Druck bei hohen Tönen',
  tone: 'Zufriedenheit mit dem Klang',
  experience: 'Gesangserfahrung',
};

export default function Profile() {
  const { profile, updateProfile } = useApp();
  const [tests] = useStore<VoiceTestResult>('voiceTests', (a, b) => b.date - a.date);
  const [open, setOpen] = useState<VoiceTestResult | null>(null);
  const [goal, setGoal] = useState('');
  const r = profile.range;

  return (
    <div>
      <TopBar title="Stimmprofil" backTo="" />
      {!profile.testedAt && (
        <div className="card hero">
          <p>Dein Profil ist noch leer. Der Stimmtest füllt es mit Messwerten.</p>
          <button className="btn block" onClick={() => go('test')}>
            Stimmtest starten
          </button>
        </div>
      )}

      <div className="card">
        <h3>Umfang & Stimmlage</h3>
        <RangeBar range={r} />
        <div className="grid2" style={{ marginTop: 8 }}>
          <Stat v={r.comfortLow !== null ? `${midiToName(r.comfortLow)}–${midiToName(r.comfortHigh!)}` : '–'} l="bequem (kontrolliert)" />
          <Stat v={r.lowest !== null ? `${midiToName(r.lowest)}–${midiToName(r.highest!)}` : '–'} l="gerade noch erreichbar" />
          <Stat v={profile.voiceType?.type ?? '–'} l={`Stimmlage (${profile.voiceType?.confidence ?? '–'}e Sicherheit)`} />
          <Stat v={profile.registerBreaks.length ? profile.registerBreaks.map((b) => midiToName(b)).join(', ') : '–'} l="möglicher Registerwechsel" />
        </div>
        {profile.voiceType && <p className="small muted" style={{ marginTop: 8 }}>{profile.voiceType.note}</p>}
        <p className="small muted">Der bequeme Bereich wird auch durch deine Übungen nachgeführt, wenn du den Stimmtest wiederholst.</p>
      </div>

      <div className="card">
        <h3>Fähigkeiten (gemessen)</h3>
        <p className="small muted">Werte 0–100, gleitender Mittelwert aus Test und Übungen. „gemessen“ = aus Tonhöhe/Timing berechnet.</p>
        <SkillBars skills={profile.skills} />
      </div>

      {Object.keys(profile.selfAssessment).length > 0 && (
        <div className="card">
          <h3>
            Selbsteinschätzung <span className="badge estimated">subjektiv</span>
          </h3>
          <p className="small muted">Klangfarbe, Technik und Ausdruck kann das Mikrofon nicht zuverlässig messen – hier deine eigene Einschätzung (1–5).</p>
          <table>
            <tbody>
              {Object.entries(profile.selfAssessment).map(([k, v]) => (
                <tr key={k}>
                  <td>{SELF_LABELS[k] ?? k}</td>
                  <td style={{ textAlign: 'right' }}>{'●'.repeat(v) + '○'.repeat(5 - v)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="card">
        <h3>Meine Ziele</h3>
        <div className="chips">
          {profile.goals.map((g) => (
            <button key={g} className="chip on" onClick={() => void updateProfile({ ...profile, goals: profile.goals.filter((x) => x !== g) })} aria-label={`Ziel ${g} entfernen`}>
              {g} ✕
            </button>
          ))}
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          <input className="grow" value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="Neues Ziel, z. B. „Perfect singen“" style={{ width: 'auto' }} />
          <button
            className="btn small"
            disabled={!goal.trim()}
            onClick={() => {
              void updateProfile({ ...profile, goals: [...profile.goals, goal.trim()] });
              setGoal('');
            }}
          >
            +
          </button>
        </div>
      </div>

      <div className="card">
        <div className="row between">
          <h3 style={{ margin: 0 }}>Stimmtests</h3>
          <button className="btn small" onClick={() => go('test')}>
            Neuer Test
          </button>
        </div>
        {tests.length === 0 ? (
          <p className="small muted">Noch kein Test gemacht.</p>
        ) : (
          <div className="list" style={{ marginTop: 10 }}>
            {tests.map((t) => (
              <button key={t.id} className="item" onClick={() => setOpen(t)}>
                <span className="icon">📋</span>
                <div className="grow">
                  <div className="title">{formatDate(t.date, true)}</div>
                  <div className="small muted">
                    {t.level}
                    {t.range.comfortLow !== null ? ` · bequem ${midiToName(t.range.comfortLow)}–${midiToName(t.range.comfortHigh!)}` : ''}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
      {open && (
        <Modal onClose={() => setOpen(null)}>
          <TestResultView result={open} previous={tests.find((t) => t.date < open.date)} />
          <button className="btn block secondary" onClick={() => setOpen(null)}>
            Schließen
          </button>
        </Modal>
      )}
    </div>
  );
}
