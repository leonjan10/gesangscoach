import { useEffect, useRef, useState } from 'react';
import { useApp } from '../app/state';
import { useMic, useWakeLock } from '../app/hooks';
import { HealthModal, HealthStop, TopBar } from '../components/ui';
import PitchChart, { type ChartTarget } from '../components/PitchChart';
import PitchReadout from '../components/PitchReadout';
import MicNotice from '../components/MicNotice';
import { midiToName } from '../audio/music';
import { playNote } from '../audio/synth';
import { rangeCtx } from '../training/coach';
import { VoiceRecorder } from '../audio/recorder';
import { saveRecording } from '../training/persist';
import { stableExtremes } from '../training/scoring';

const MODES = [
  { id: 'frei', title: 'Frei singen', text: 'Sing, was du willst – beobachte deinen Verlauf.' },
  { id: 'ton', title: 'Ton finden & halten', text: 'Tippe eine Taste: Der Ton wird gespielt und als Ziel angezeigt. Versuche, ihn ruhig zu halten.' },
  { id: 'hoch', title: 'Tief → hoch gleiten', text: 'Starte tief und gleite langsam nach oben – leise und locker.' },
  { id: 'runter', title: 'Hoch → tief gleiten', text: 'Starte in bequemer Höhe und gleite nach unten.' },
  { id: 'warm', title: 'Aufwärmen', text: 'Lippenflattern („brrr“) oder Summen auf „mm“, kleine Wellen auf und ab. 2–3 Minuten, ganz ohne Druck.' },
  { id: 'melodie', title: 'Eigene Melodie', text: 'Sing eine eigene Melodie oder einen Songausschnitt und schau dir den Verlauf an. Mit Aufnahme kannst du sie später anhören.' },
];

export default function FreeTraining() {
  const { profile, settings, toast } = useApp();
  const mic = useMic(120);
  const [mode, setMode] = useState('frei');
  const [target, setTarget] = useState<number | null>(null);
  const targetsRef = useRef<ChartTarget[]>([]);
  const [stats, setStats] = useState<{ low: number | null; high: number | null; hold: number }>({ low: null, high: null, hold: 0 });
  const [recording, setRecording] = useState(false);
  const recRef = useRef<VoiceRecorder | null>(null);
  const [health, setHealth] = useState(false);
  const r = rangeCtx(profile);
  useWakeLock(mic.running);

  // continuous target band
  useEffect(() => {
    targetsRef.current = target === null ? [] : [{ midi: target, startAt: performance.now() - 60000, endAt: performance.now() + 3600e3 }];
  }, [target]);

  // session stats (stable extremes + current hold duration), 4x per second
  useEffect(() => {
    if (!mic.running) return;
    const id = setInterval(() => {
      const fr = mic.framesRef.current;
      if (!fr.length) return;
      const t0 = fr[0].at;
      const frames = fr.map((f) => ({ t: (f.at - t0) / 1000, midi: f.midi, db: f.db }));
      const ex = stableExtremes(frames, 0.3);
      // current hold: how long the latest voiced run stayed within ±0.5 semitone
      let hold = 0;
      const last = fr[fr.length - 1];
      if (last.midi !== null) {
        let i = fr.length - 1;
        while (i > 0 && fr[i - 1].midi !== null && Math.abs(fr[i - 1].midi! - last.midi) < 0.5) i--;
        hold = (last.at - fr[i].at) / 1000;
      }
      setStats({ low: ex.low, high: ex.high, hold });
    }, 250);
    return () => clearInterval(id);
  }, [mic.running, mic.framesRef]);

  async function toggleRecord() {
    if (!recording) {
      const ok = await mic.start();
      if (!ok) return;
      recRef.current = new VoiceRecorder();
      try {
        recRef.current.start();
        setRecording(true);
      } catch (e) {
        toast('Aufnahme nicht möglich: ' + (e as Error).message);
      }
    } else {
      const res = await recRef.current!.stop();
      recRef.current = null;
      setRecording(false);
      const m = MODES.find((x) => x.id === mode)!;
      await saveRecording(res, { name: `Freies Training – ${m.title}` });
      toast('Aufnahme gespeichert (siehe „Aufnahmen“)');
    }
  }

  useEffect(() => () => recRef.current?.cancel(), []);

  const keys: number[] = [];
  for (let m = r.low - 5; m <= r.high + 5; m++) keys.push(m);
  const cur = MODES.find((m) => m.id === mode)!;

  return (
    <div>
      <TopBar title="Freies Training" backTo="training" />
      <div className="chips" style={{ marginBottom: 10 }}>
        {MODES.map((m) => (
          <button key={m.id} className={`chip ${mode === m.id ? 'on' : ''}`} onClick={() => setMode(m.id)}>
            {m.title}
          </button>
        ))}
      </div>
      <p className="small muted">{cur.text}</p>
      <MicNotice state={mic.state} error={mic.error} />
      <div className="pitchbox">
        <PitchReadout latest={mic.latest} target={target} tolerance={settings.toleranceCents} state={mic.state} />
        <PitchChart framesRef={mic.framesRef} targetsRef={targetsRef} windowSec={8} height={280} />
      </div>

      <div className="grid2" style={{ margin: '10px 0' }}>
        <div className="stat">
          <div className="v">{stats.low !== null ? `${midiToName(Math.round(stats.low))} – ${midiToName(Math.round(stats.high!))}` : '–'}</div>
          <div className="l">Umfang in dieser Sitzung</div>
        </div>
        <div className="stat">
          <div className="v">{stats.hold.toFixed(1)} s</div>
          <div className="l">aktueller Ton gehalten</div>
        </div>
      </div>

      {(mode === 'ton' || mode === 'frei') && (
        <div className="card">
          <div className="row between">
            <b>Zielton {target !== null ? midiToName(target) : '(keiner)'}</b>
            {target !== null && (
              <button className="chip" onClick={() => setTarget(null)}>
                Ziel entfernen
              </button>
            )}
          </div>
          <div className="piano" style={{ marginTop: 8 }}>
            {keys.map((m) => {
              const black = [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12);
              return (
                <button
                  key={m}
                  className={`${black ? 'black' : ''} ${target === m ? 'on' : ''} ${m >= r.low && m <= r.high ? 'comfort' : ''}`}
                  onClick={() => {
                    playNote(m, 0, 1.2);
                    setTarget(m);
                  }}
                  aria-label={midiToName(m)}
                >
                  {midiToName(m)}
                </button>
              );
            })}
          </div>
          <p className="small muted" style={{ marginTop: 6 }}>
            Grün unterstrichen = dein bequemer Bereich laut Profil ({midiToName(r.low)}–{midiToName(r.high)}).
          </p>
        </div>
      )}

      <div className="row" style={{ marginTop: 10 }}>
        {!mic.running ? (
          <button className="btn grow big" onClick={() => void mic.start()}>
            🎙 Mikrofon an
          </button>
        ) : (
          <button className="btn secondary grow big" onClick={() => (recording ? void toggleRecord().then(mic.stop) : mic.stop())}>
            ⏹ Stopp
          </button>
        )}
        <button className={`btn ${recording ? 'danger' : 'secondary'}`} onClick={() => void toggleRecord()}>
          {recording ? '⏺ Aufnahme beenden' : '⏺ Aufnehmen'}
        </button>
      </div>
      {mic.running && (
        <button className="chip" style={{ marginTop: 10 }} onClick={mic.clear}>
          Verlauf leeren
        </button>
      )}
      {mic.running && <HealthStop onStop={() => setHealth(true)} />}
      {health && (
        <HealthModal
          onClose={() => {
            setHealth(false);
            mic.stop();
          }}
        />
      )}
    </div>
  );
}
