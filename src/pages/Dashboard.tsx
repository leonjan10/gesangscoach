import { useMemo } from 'react';
import { useApp, useStore } from '../app/state';
import type { ExerciseResult, QueueItem, SkillKey, TrainingSession, VoiceTestResult } from '../data/types';
import { SKILL_LABELS } from '../data/types';
import { healthHint, recommend, weakestSkills, levelLabel } from '../training/coach';
import { getExercise } from '../training/exercises';
import { midiToName, mean } from '../audio/music';
import { formatDate, Stat } from '../components/ui';
import { go } from '../app/router';
import { exercisesForSkill } from '../training/voiceAnalysis';
import { postpone } from '../training/persist';
import { remove } from '../data/db';

export default function Dashboard() {
  const { profile, settings, toast } = useApp();
  const [results] = useStore<ExerciseResult>('exerciseResults', (a, b) => a.date - b.date);
  const [queue] = useStore<QueueItem>('queue');
  const [sessions] = useStore<TrainingSession>('sessions');
  const [tests] = useStore<VoiceTestResult>('voiceTests', (a, b) => b.date - a.date);

  const health = useMemo(() => healthHint(sessions, results), [sessions, results]);
  const recs = useMemo(() => recommend(profile, results, queue, health, 4), [profile, results, queue, health]);
  const weak = weakestSkills(profile, 3);
  const skillVals = Object.values(profile.skills).map((s) => s!.score);
  const avg = skillVals.length ? Math.round(mean(skillVals)) : null;
  const last = results.slice(-5).reverse();
  const weekAgo = Date.now() - 7 * 86400e3;
  const weekMinutes = Math.round(results.filter((r) => r.date > weekAgo).reduce((a, r) => a + r.durationSec, 0) / 60);
  const daysSinceTest = tests[0] ? Math.floor((Date.now() - tests[0].date) / 86400e3) : null;
  const hour = new Date().getHours();
  const greet = hour < 11 ? 'Guten Morgen' : hour < 18 ? 'Hallo' : 'Guten Abend';

  return (
    <div>
      <header className="topbar">
        <h1>
          {greet}
          {settings.name ? `, ${settings.name}` : ''} 👋
        </h1>
        <a className="back" href="#/settings" aria-label="Einstellungen" style={{ display: 'grid', placeItems: 'center', textDecoration: 'none' }}>
          ⚙
        </a>
      </header>

      {health.level !== 'ok' && <div className={`card ${health.level === 'pause' ? 'bad' : 'warn'}`}>{health.text}</div>}

      {!profile.testedAt ? (
        <div className="card hero">
          <h2>Lerne deine Stimme kennen</h2>
          <p>Der ausführliche Stimmtest (ca. 20 Minuten) misst Umfang, Treffsicherheit, Stabilität, Gehör, Atem, Beweglichkeit und Rhythmus. Danach passt sich dein Training an dich an.</p>
          <button className="btn block big" onClick={() => go('test')}>
            🎯 Stimmtest starten
          </button>
        </div>
      ) : (
        <div className="card hero">
          <div className="row between">
            <h2 style={{ margin: 0 }}>Dein Stimmprofil</h2>
            <a href="#/profile" className="small">
              Details →
            </a>
          </div>
          <div className="grid2" style={{ marginTop: 10 }}>
            <Stat v={profile.voiceType?.type ?? '–'} l="geschätzte Stimmlage" />
            <Stat
              v={profile.range.comfortLow !== null ? `${midiToName(profile.range.comfortLow)}–${midiToName(profile.range.comfortHigh!)}` : '–'}
              l="bequemer Bereich"
            />
            <Stat v={avg ?? '–'} l={avg !== null ? levelLabel(avg) : 'Gesamtwert'} />
            <Stat v={`${weekMinutes} min`} l="Training letzte 7 Tage" />
          </div>
          {daysSinceTest !== null && daysSinceTest >= 28 && (
            <button className="btn secondary block" style={{ marginTop: 10 }} onClick={() => go('test')}>
              📈 Stimmtest wiederholen (letzter vor {daysSinceTest} Tagen)
            </button>
          )}
        </div>
      )}

      {weak.length > 0 && (
        <div className="card">
          <h3>Wichtigste Entwicklungsfelder</h3>
          <div className="list">
            {weak.map((k: SkillKey) => (
              <div key={k} className="row between">
                <span>
                  {SKILL_LABELS[k]} <span className="muted small">({profile.skills[k]?.score})</span>
                </span>
                <button className="chip" onClick={() => go(`exercise/${exercisesForSkill(k)[0].id}`)}>
                  Üben →
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {health.level !== 'pause' && (
        <div className="card">
          <div className="row between">
            <h3 style={{ margin: 0 }}>Für heute empfohlen</h3>
            <span className="small muted">kein Muss</span>
          </div>
          <div className="list" style={{ marginTop: 10 }}>
            {recs.map((r) => (
              <div key={r.exercise.id} className="item">
                <button className="icon" style={{ border: 'none', color: 'inherit' }} onClick={() => go(`exercise/${r.exercise.id}`)} aria-label={`${r.exercise.title} starten`}>
                  ▶
                </button>
                <div className="grow" onClick={() => go(`exercise/${r.exercise.id}`)} style={{ cursor: 'pointer' }}>
                  <div className="title">{r.exercise.title}</div>
                  <div className="small muted">{r.reason}</div>
                </div>
                {r.fromQueue ? (
                  <button className="chip" onClick={() => remove('queue', r.fromQueue!.id).then(() => toast('Aus „Später“ entfernt'))} aria-label="Aus Später-Liste entfernen">
                    ✕
                  </button>
                ) : (
                  r.exercise.id !== 'warmup-hum' && (
                    <button className="chip" onClick={() => postpone(r.exercise.id).then(() => toast('Für später gemerkt'))}>
                      Später
                    </button>
                  )
                )}
              </div>
            ))}
          </div>
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn grow" onClick={() => go('session')}>
              ▶ Training starten ({settings.dailyMinutes} min)
            </button>
            <button className="btn secondary" onClick={() => go('free')}>
              Frei singen
            </button>
          </div>
        </div>
      )}

      <div className="card">
        <div className="row between">
          <h3 style={{ margin: 0 }}>Letzte Ergebnisse</h3>
          <a href="#/progress" className="small">
            Fortschritt →
          </a>
        </div>
        {last.length === 0 ? (
          <p className="muted small" style={{ marginTop: 8 }}>
            Noch keine Übungen gemacht.
          </p>
        ) : (
          <table style={{ marginTop: 8 }}>
            <tbody>
              {last.map((r) => (
                <tr key={r.id}>
                  <td>{getExercise(r.exerciseId)?.title ?? r.exerciseId}</td>
                  <td className="muted small">{formatDate(r.date)}</td>
                  <td style={{ textAlign: 'right' }}>
                    <b className={r.score >= 75 ? 'good' : r.score >= 50 ? 'warnc' : 'badc'}>{r.score}</b>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {(!settings.lastBackupAt || Date.now() - settings.lastBackupAt > 14 * 86400e3) && results.length > 5 && (
        <div className="card warn small">
          💾 Dein letztes Backup ist {settings.lastBackupAt ? `vom ${formatDate(settings.lastBackupAt)}` : 'noch nicht gemacht'}.{' '}
          <a href="#/settings">Jetzt sichern</a>
        </div>
      )}
    </div>
  );
}
