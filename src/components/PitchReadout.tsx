import type { ReactNode } from 'react';
import type { PitchFrame, MicState } from '../audio/engine';
import { midiToName } from '../audio/music';

interface Props {
  latest: PitchFrame | null;
  target?: number | null;
  tolerance?: number;
  state: MicState;
}

/** Big note + cents readout. Shows an honest message when no reliable pitch exists. */
export default function PitchReadout({ latest, target = null, tolerance = 30, state }: Props) {
  const level = latest ? Math.max(0, Math.min(100, ((latest.db + 60) / 55) * 100)) : 0;
  let main: ReactNode = <span className="hint">{state === 'running' ? 'Bereit – sing einen Ton' : 'Mikrofon aus'}</span>;
  let right: ReactNode = null;

  if (state === 'running' && latest) {
    if (latest.midi !== null) {
      const m = latest.midi;
      const ref = target ?? Math.round(m);
      const cents = Math.round((m - ref) * 100);
      const abs = Math.abs(cents);
      const cls = abs <= tolerance ? 'good' : abs <= 60 ? 'warnc' : 'badc';
      main = <span className="note">{midiToName(Math.round(m))}</span>;
      if (target !== null && Math.abs(m - target) > 1.5) {
        right = (
          <span className={`cents badc`}>
            {m > target ? '▼ tiefer' : '▲ höher'} · Ziel {midiToName(target)}
          </span>
        );
      } else {
        right = (
          <span className={`cents ${cls}`}>
            {abs <= tolerance ? '✓ ' : cents > 0 ? '▼ ' : '▲ '}
            {cents > 0 ? '+' : ''}
            {cents} ct{target !== null ? '' : ''}
          </span>
        );
      }
    } else if (latest.db < -50) {
      main = <span className="hint">Kein Ton erkannt – etwas lauter oder näher ans Mikrofon</span>;
    } else {
      main = <span className="hint">Ton nicht eindeutig erkennbar (Geräusch, Hauchen oder Sprechen?)</span>;
    }
  }

  return (
    <>
      <div className="readout" aria-live="polite">
        {main}
        {right}
      </div>
      <div className="level" title="Lautstärke">
        <span style={{ width: `${level}%` }} />
      </div>
    </>
  );
}
