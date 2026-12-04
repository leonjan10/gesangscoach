import { useEffect, useRef, type ReactNode } from 'react';
import { back } from '../app/router';
import type { SkillKey, SkillScore } from '../data/types';
import { SKILL_LABELS } from '../data/types';

export function TopBar({ title, backTo, right }: { title: string; backTo?: string; right?: ReactNode }) {
  return (
    <header className="topbar">
      {backTo !== undefined && (
        <button className="back" aria-label="Zurück" onClick={() => back(backTo)}>
          ←
        </button>
      )}
      <h1>{title}</h1>
      {right}
    </header>
  );
}

export function ReliabilityBadge({ r }: { r: SkillScore['reliability'] | 'geschätzt' }) {
  const cls = r === 'gemessen' ? 'measured' : 'estimated';
  return <span className={`badge ${cls}`}>{r}</span>;
}

export function SkillBars({ skills, compare }: { skills: Partial<Record<SkillKey, SkillScore>>; compare?: Partial<Record<SkillKey, SkillScore>> }) {
  const keys = (Object.keys(SKILL_LABELS) as SkillKey[]).filter((k) => skills[k]);
  if (!keys.length) return <p className="muted">Noch keine Messwerte – mach den Stimmtest oder ein paar Übungen.</p>;
  return (
    <div>
      {keys.map((k) => {
        const s = skills[k]!;
        const c = compare?.[k];
        const diff = c ? s.score - c.score : null;
        return (
          <div className="skillrow" key={k}>
            <span>
              {SKILL_LABELS[k]} <ReliabilityBadge r={s.reliability} />
            </span>
            <b>
              {s.score}
              {diff !== null && diff !== 0 && (
                <span className={`small ${diff > 0 ? 'good' : 'badc'}`}> {diff > 0 ? '+' : ''}{diff}</span>
              )}
            </b>
            <div className="bar">
              <span style={{ width: `${s.score}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * <audio> with the Chrome fix for MediaRecorder WebM files, which report
 * duration = Infinity (no seeking) until the browser has scanned the file once.
 */
export function AudioPlayer({ src }: { src: string }) {
  const ref = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const a = ref.current;
    if (!a) return;
    const onMeta = () => {
      if (a.duration === Infinity || Number.isNaN(a.duration)) {
        const fix = () => {
          a.removeEventListener('timeupdate', fix);
          a.currentTime = 0;
        };
        a.addEventListener('timeupdate', fix);
        a.currentTime = 1e101;
      }
    };
    a.addEventListener('loadedmetadata', onMeta);
    return () => a.removeEventListener('loadedmetadata', onMeta);
  }, [src]);
  return <audio ref={ref} controls src={src} preload="metadata" style={{ width: '100%' }} />;
}

export function Modal({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        {children}
      </div>
    </div>
  );
}

export function Stat({ v, l }: { v: ReactNode; l: string }) {
  return (
    <div className="stat">
      <div className="v">{v}</div>
      <div className="l">{l}</div>
    </div>
  );
}

export function formatDate(ts: number, withTime = false) {
  const d = new Date(ts);
  return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}) });
}

export function formatDuration(sec: number) {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return m ? `${m}:${String(s).padStart(2, '0')} min` : `${s} s`;
}

/** Health stop button: always visible during singing pages. */
export function HealthStop({ onStop }: { onStop: () => void }) {
  useEffect(() => {
    document.body.classList.add('has-stop');
    return () => document.body.classList.remove('has-stop');
  }, []);
  return (
    <button className="stopbtn" onClick={onStop} aria-label="Stopp bei Schmerz oder Heiserkeit">
      ✋ Schmerz / heiser
    </button>
  );
}

export function HealthModal({ onClose }: { onClose: () => void }) {
  return (
    <Modal onClose={onClose}>
      <h2>Pause – deine Stimme geht vor</h2>
      <p>Bei Schmerzen, Kratzen, Heiserkeit oder deutlicher Anstrengung: <b>sofort aufhören</b>.</p>
      <ul>
        <li>Stimme heute schonen, nicht flüstern (das belastet auch).</li>
        <li>Wasser trinken, ggf. Dampf inhalieren.</li>
        <li>Morgen erst mit sanftem Summen prüfen, wie es sich anfühlt.</li>
        <li>Halten Heiserkeit oder Schmerzen länger als zwei Wochen an, lass es von einer HNO-Ärztin bzw. einem HNO-Arzt oder in der Phoniatrie abklären.</li>
      </ul>
      <p className="small muted">Die App stellt keine Diagnosen.</p>
      <button className="btn block" onClick={onClose}>
        Verstanden
      </button>
    </Modal>
  );
}
