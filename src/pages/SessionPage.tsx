/**
 * A training session = ordered list of exercises. Persisted in localStorage
 * so it survives reloads; unfinished exercises go to the "later" queue.
 */
import { useEffect, useMemo, useState } from 'react';
import { useApp, useStore } from '../app/state';
import type { ExerciseResult, QueueItem, TrainingSession } from '../data/types';
import { buildSession, healthHint, recommend } from '../training/coach';
import { getExercise } from '../training/exercises';
import ExercisePage from './ExercisePage';
import { TopBar } from '../components/ui';
import { go } from '../app/router';
import { postpone } from '../training/persist';
import { put, uid } from '../data/db';

const KEY = 'coach.currentSession';

interface Current {
  ids: string[];
  index: number;
  startedAt: number;
  done: string[];
}

function load(): Current | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch {
    return null;
  }
}
function save(c: Current | null) {
  if (c) localStorage.setItem(KEY, JSON.stringify(c));
  else localStorage.removeItem(KEY);
}

export function startSession(ids: string[]) {
  save({ ids, index: 0, startedAt: Date.now(), done: [] });
  go('session');
  window.dispatchEvent(new Event('coach-session'));
}

export default function SessionPage() {
  const { profile, settings, toast } = useApp();
  const [results, loaded] = useStore<ExerciseResult>('exerciseResults', (a, b) => a.date - b.date);
  const [queue] = useStore<QueueItem>('queue');
  const [sessions] = useStore<TrainingSession>('sessions');
  const [cur, setCur] = useState<Current | null>(load);
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    const on = () => setCur(load());
    window.addEventListener('coach-session', on);
    return () => window.removeEventListener('coach-session', on);
  }, []);

  const proposal = useMemo(() => {
    const recs = recommend(profile, results, queue, healthHint(sessions, results), 8);
    return buildSession(recs, settings.dailyMinutes);
  }, [profile, results, queue, sessions, settings.dailyMinutes]);

  const update = (c: Current | null) => {
    save(c);
    setCur(c);
  };

  async function end(feeling?: TrainingSession['voiceFeeling']) {
    if (!cur) return;
    // everything in the plan that has no result since the start goes to "later"
    const remaining = [...new Set(cur.ids.filter((id) => !results.some((r) => r.exerciseId === id && r.date >= cur.startedAt)))];
    for (const id of remaining) await postpone(id, 'Aus einer Trainingseinheit übrig');
    const doneResults = results.filter((r) => r.date >= cur.startedAt);
    await put('sessions', {
      id: uid(),
      updatedAt: Date.now(),
      date: cur.startedAt,
      durationSec: Math.round((Date.now() - cur.startedAt) / 1000),
      exerciseIds: [...new Set(doneResults.map((r) => r.exerciseId))],
      voiceFeeling: feeling,
    });
    update(null);
    setFinished(true);
    if (remaining.length) toast(`${remaining.length} Übung(en) für später gemerkt`);
  }

  if (finished)
    return (
      <div>
        <TopBar title="Geschafft 🎉" backTo="" />
        <div className="card hero">
          <p>Danke fürs Üben! Regelmäßige kurze Einheiten bringen mehr als seltene lange.</p>
          <button className="btn block" onClick={() => go('')}>
            Zum Dashboard
          </button>
        </div>
      </div>
    );

  if (!cur) {
    if (!loaded) return null;
    return (
      <div>
        <TopBar title="Trainingseinheit" backTo="training" />
        <div className="card">
          <p>
            Vorschlag für <b>~{settings.dailyMinutes} Minuten</b>, abgestimmt auf dein Profil:
          </p>
          <ol style={{ paddingLeft: 20 }}>
            {proposal.map((e) => (
              <li key={e.id}>
                {e.title} <span className="muted small">({e.minutes} min)</span>
              </li>
            ))}
          </ol>
          <button className="btn block big" disabled={!proposal.length} onClick={() => startSession(proposal.map((e) => e.id))}>
            ▶ Los geht’s
          </button>
          {!proposal.length && <p className="small muted">Heute ist Stimmpause empfohlen.</p>}
        </div>
        <p className="small muted">Dauer ändern: Training → „Dauer der empfohlenen Einheit“. Eigene Zusammenstellung: Training → „Eigene Einheit“.</p>
      </div>
    );
  }

  const id = cur.ids[cur.index];
  const atEnd = cur.index >= cur.ids.length;

  if (atEnd)
    return (
      <div>
        <TopBar title="Einheit abgeschlossen" />
        <div className="card hero">
          <h2>Wie fühlt sich deine Stimme an?</h2>
          <p className="small muted">Hilft der App, dich vor Überlastung zu schützen.</p>
          <div className="grid2">
            <button className="btn teal" onClick={() => void end('gut')}>
              😊 gut
            </button>
            <button className="btn secondary" onClick={() => void end('müde')}>
              😮‍💨 müde
            </button>
            <button className="btn secondary" onClick={() => void end('heiser')}>
              😕 heiser
            </button>
            <button className="btn danger" onClick={() => void end('schmerz')}>
              😣 Schmerzen
            </button>
          </div>
        </div>
      </div>
    );

  return (
    <div>
      <div className="steps">
        {cur.ids.map((_, i) => (
          <span key={i} className={i < cur.index ? 'done' : i === cur.index ? 'cur' : ''} />
        ))}
      </div>
      {getExercise(id) && (
        <ExercisePage
          key={`${id}-${cur.index}`}
          id={id}
          session={{
            index: cur.index,
            total: cur.ids.length,
            onNext: () => update({ ...cur, index: cur.index + 1, done: results.some((r) => r.exerciseId === id && r.date >= cur.startedAt) ? [...cur.done, id] : cur.done }),
            onLater: () => {
              void postpone(id);
              toast('Für später gemerkt');
              update({ ...cur, index: cur.index + 1 });
            },
          }}
        />
      )}
      <button className="btn ghost block" style={{ marginTop: 16 }} onClick={() => update({ ...cur, index: cur.ids.length })}>
        Einheit jetzt beenden
      </button>
    </div>
  );
}
