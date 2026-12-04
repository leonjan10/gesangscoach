import { useRef, useState } from 'react';
import { useMic, useWakeLock } from '../app/hooks';
import { useApp } from '../app/state';
import PitchChart from './PitchChart';
import PitchReadout from './PitchReadout';
import MicNotice from './MicNotice';
import type { Frame } from '../training/scoring';
import { playNote } from '../audio/synth';
import { midiToName } from '../audio/music';

/**
 * Open-ended singing capture with live chart ("Start" … "Fertig").
 * Returns frames relative to the start.
 */
export default function FreeCapture({
  onDone,
  maxSec = 30,
  startLabel = 'Start',
  refNote,
}: {
  onDone: (frames: Frame[]) => void;
  maxSec?: number;
  startLabel?: string;
  refNote?: number | null;
}) {
  const { settings } = useApp();
  const mic = useMic(maxSec + 5);
  const [active, setActive] = useState(false);
  const startRef = useRef(0);
  const timer = useRef<number | null>(null);
  useWakeLock(active);

  async function start() {
    const ok = await mic.start();
    if (!ok) return;
    mic.clear();
    startRef.current = performance.now();
    setActive(true);
    timer.current = window.setTimeout(stop, maxSec * 1000);
  }

  function stop() {
    if (timer.current) clearTimeout(timer.current);
    const s = startRef.current;
    const frames = mic.framesRef.current.filter((f) => f.at >= s).map((f) => ({ t: (f.at - s) / 1000, midi: f.midi, db: f.db }));
    setActive(false);
    mic.stop();
    onDone(frames);
  }

  return (
    <div className="stack">
      <MicNotice state={mic.state} error={mic.error} />
      <div className="pitchbox">
        <PitchReadout latest={mic.latest} state={mic.state} tolerance={settings.toleranceCents} />
        <PitchChart framesRef={mic.framesRef} windowSec={8} height={220} />
      </div>
      <div className="row">
        {refNote != null && (
          <button className="btn secondary" onClick={() => playNote(refNote, 0, 1.2)}>
            🔊 {midiToName(refNote)}
          </button>
        )}
        {!active ? (
          <button className="btn grow big" onClick={start}>
            ▶ {startLabel}
          </button>
        ) : (
          <button className="btn teal grow big" onClick={stop}>
            ✓ Fertig
          </button>
        )}
      </div>
    </div>
  );
}
