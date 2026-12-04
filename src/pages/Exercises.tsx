import { useMemo, useState } from 'react';
import { useApp, useStore } from '../app/state';
import type { ExerciseResult, QueueItem } from '../data/types';
import { EXERCISES, type Category } from '../training/exercises';
import { nextLevel } from '../training/coach';
import { TopBar } from '../components/ui';
import { go } from '../app/router';
import { startSession } from './SessionPage';

const DURATIONS = [10, 20, 30];

export default function Exercises() {
  const { settings, updateSettings } = useApp();
  const [results] = useStore<ExerciseResult>('exerciseResults', (a, b) => a.date - b.date);
  const [queue] = useStore<QueueItem>('queue');
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const cats = useMemo(() => [...new Set(EXERCISES.map((e) => e.category))] as Category[], []);

  const info = (id: string) => {
    const h = results.filter((r) => r.exerciseId === id);
    const ex = EXERCISES.find((e) => e.id === id)!;
    return { level: nextLevel(h, ex.maxLevel).level, last: h.length ? h[h.length - 1].score : null, count: h.length };
  };

  return (
    <div>
      <TopBar title="Training" />
      <div className="grid2" style={{ marginBottom: 14 }}>
        <button className="btn big" onClick={() => go('session')}>
          ▶ Empfohlenes Training
        </button>
        <button className="btn secondary big" onClick={() => go('free')}>
          🎙 Frei singen
        </button>
        <button className="btn secondary" onClick={() => go('test')}>
          🎯 Stimmtest
        </button>
        <button className={`btn ${picking ? 'teal' : 'secondary'}`} onClick={() => setPicking(!picking)}>
          {picking ? '✓ Auswahl aktiv' : '🧩 Eigene Einheit'}
        </button>
      </div>

      <div className="card">
        <b>Dauer der empfohlenen Einheit</b>
        <div className="chips" style={{ marginTop: 8 }}>
          {DURATIONS.map((d) => (
            <button key={d} className={`chip ${settings.dailyMinutes === d ? 'on' : ''}`} onClick={() => void updateSettings({ dailyMinutes: d })}>
              {d} min
            </button>
          ))}
        </div>
      </div>

      {queue.length > 0 && (
        <div className="card">
          <b>Für später gemerkt ({queue.length})</b>
          <p className="small muted">Bleibt hier, bis du es machst oder entfernst – keine Strafe für Pausen.</p>
          <div className="chips">
            {queue.map((q) => (
              <button key={q.id} className="chip" onClick={() => go(`exercise/${q.exerciseId}`)}>
                {EXERCISES.find((e) => e.id === q.exerciseId)?.title ?? q.exerciseId} →
              </button>
            ))}
          </div>
        </div>
      )}

      {picking && (
        <div className="card hero">
          <p className="small">Tippe Übungen an, um sie in deiner Reihenfolge zu einer Einheit zusammenzustellen.</p>
          <div className="chips">
            {picked.map((id, i) => (
              <span key={i} className="chip on">
                {i + 1}. {EXERCISES.find((e) => e.id === id)!.title}
              </span>
            ))}
          </div>
          <div className="row" style={{ marginTop: 10 }}>
            <button className="btn grow" disabled={!picked.length} onClick={() => startSession(picked)}>
              ▶ Einheit starten (~{picked.reduce((a, id) => a + EXERCISES.find((e) => e.id === id)!.minutes, 0)} min)
            </button>
            <button className="btn ghost" onClick={() => setPicked([])}>
              Leeren
            </button>
          </div>
        </div>
      )}

      {cats.map((c) => (
        <div key={c} style={{ marginBottom: 14 }}>
          <h3 className="muted" style={{ fontSize: '0.9rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            {c}
          </h3>
          <div className="list">
            {EXERCISES.filter((e) => e.category === c).map((e) => {
              const i = info(e.id);
              return (
                <button key={e.id} className="item" onClick={() => (picking ? setPicked([...picked, e.id]) : go(e.kind === 'free' ? 'free' : `exercise/${e.id}`))}>
                  <span className="icon">{picking ? '+' : '▶'}</span>
                  <div className="grow">
                    <div className="title">{e.title}</div>
                    <div className="small muted">{e.summary}</div>
                  </div>
                  <div className="small" style={{ textAlign: 'right' }}>
                    {e.kind !== 'free' && <div className="badge">St. {i.level}</div>}
                    {i.last !== null && <div className="muted">{i.last}</div>}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
