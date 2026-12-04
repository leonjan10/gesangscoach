import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp, useStore } from '../app/state';
import type { Recording, UserSong } from '../data/types';
import { getOne, put, remove, uid } from '../data/db';
import { HealthModal, HealthStop, TopBar, formatDate } from '../components/ui';
import { SongEditor, parseMelody } from './Songs';
import { engine } from '../audio/engine';
import { PitchShifter } from '../audio/pitchShifter';
import { analyzeFilePitch, VoiceRecorder } from '../audio/recorder';
import { midiToName, percentile } from '../audio/music';
import { useMic, useWakeLock } from '../app/hooks';
import PitchChart from '../components/PitchChart';
import PitchReadout from '../components/PitchReadout';
import MicNotice from '../components/MicNotice';
import TaskRunner from '../components/TaskRunner';
import { TrackSvg } from './Recordings';
import { saveRecording } from '../training/persist';
import { go } from '../app/router';
import { applySkillUpdates } from '../training/coach';

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export default function SongDetail({ id }: { id: string }) {
  const { toast, profile, updateProfile } = useApp();
  const [songs, loaded] = useStore<UserSong>('songs');
  const song = songs.find((s) => s.id === id);
  const [recs] = useStore<Recording>('recordings', (a, b) => b.date - a.date);
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState<'player' | 'melody'>('player');
  const [health, setHealth] = useState(false);

  if (!loaded) return null;
  if (!song) return <TopBar title="Song nicht gefunden" backTo="songs" />;

  const songRecs = recs.filter((r) => r.songId === song.id);

  async function delSong() {
    if (!confirm(`„${song!.title}“ inklusive Audiodatei löschen? Aufnahmen bleiben erhalten.`)) return;
    await remove('songAudio', song!.id);
    await remove('songs', song!.id);
    go('songs');
  }

  return (
    <div>
      <TopBar title={song.title} backTo="songs" />
      <p className="muted" style={{ marginTop: -8 }}>
        <button className="chip" style={{ float: 'right' }} onClick={() => setEditing(true)}>
          ✏ Bearbeiten
        </button>
        {song.artist}
        {song.lowNote !== null && song.highNote !== null && ` · Umfang ${midiToName(song.lowNote)}–${midiToName(song.highNote)}`}
        {song.key && ` · ${song.key}`}
      </p>
      <div className="chips" style={{ marginBottom: 12 }}>
        <button className={`chip ${tab === 'player' ? 'on' : ''}`} onClick={() => setTab('player')}>
          🎧 Audio & Mitsingen
        </button>
        <button className={`chip ${tab === 'melody' ? 'on' : ''}`} onClick={() => setTab('melody')}>
          🎼 Melodie üben
        </button>
      </div>

      {tab === 'player' &&
        (song.hasAudio ? (
          <SongPlayer
            song={song}
            onRange={async (lo, hi) => {
              await put('songs', { ...song, lowNote: lo, highNote: hi, updatedAt: Date.now() });
              toast('Umfang übernommen');
            }}
          />
        ) : (
          <div className="card">
            <p>Zu diesem Song ist keine Audiodatei gespeichert.</p>
            <button className="btn" onClick={() => setEditing(true)}>
              Audiodatei hinzufügen
            </button>
          </div>
        ))}

      {tab === 'melody' && (
        <MelodyPractice
          song={song}
          onScore={(skills) => void updateProfile(applySkillUpdates(profile, skills, 0.1))}
        />
      )}

      {songRecs.length > 0 && (
        <div className="card" style={{ marginTop: 14 }}>
          <h3>Deine Aufnahmen zu diesem Song</h3>
          <div className="list">
            {songRecs.map((r) => (
              <div key={r.id} className="small">
                {r.name} · {formatDate(r.date, true)}
              </div>
            ))}
          </div>
          <a href="#/recordings" className="small">
            In „Aufnahmen“ anhören & vergleichen →
          </a>
        </div>
      )}
      {song.notes && <div className="card small">{song.notes}</div>}
      <button className="btn ghost block" style={{ marginTop: 16 }} onClick={() => void delSong()}>
        🗑 Song löschen
      </button>
      {editing && <SongEditor song={song} onClose={() => setEditing(false)} />}
      <HealthStop onStop={() => setHealth(true)} />
      {health && <HealthModal onClose={() => setHealth(false)} />}
    </div>
  );
}

function SongPlayer({ song, onRange }: { song: UserSong; onRange: (lo: number, hi: number) => void }) {
  const { toast, settings } = useApp();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const blobRef = useRef<Blob | null>(null);
  const graph = useRef<{ src: MediaElementAudioSourceNode; shifter: PitchShifter; dry: GainNode; wet: GainNode } | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [dur, setDur] = useState(0);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [semis, setSemis] = useState(song.transpose ?? 0);
  const [a, setA] = useState<number | null>(null);
  const [b, setB] = useState<number | null>(null);
  const [loop, setLoop] = useState(false);
  const [singAlong, setSingAlong] = useState(false);
  const [analysis, setAnalysis] = useState<{ track: (number | null)[]; voicedRatio: number } | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const recRef = useRef<VoiceRecorder | null>(null);
  const [recording, setRecording] = useState(false);
  const mic = useMic(30);
  useWakeLock(playing);

  useEffect(() => {
    let u: string | null = null;
    void getOne('songAudio', song.id).then((r) => {
      if (!r) return;
      blobRef.current = r.blob;
      u = URL.createObjectURL(r.blob);
      setUrl(u);
    });
    return () => {
      if (u) URL.revokeObjectURL(u);
      graph.current?.shifter.dispose();
      recRef.current?.cancel();
    };
  }, [song.id]);

  // build the audio graph once the element exists
  function ensureGraph() {
    const el = audioRef.current;
    if (!el || graph.current) return;
    const ctx = engine.getContext();
    const src = ctx.createMediaElementSource(el);
    const shifter = new PitchShifter(ctx);
    const dry = ctx.createGain();
    const wet = ctx.createGain();
    src.connect(dry).connect(ctx.destination);
    src.connect(shifter.input);
    shifter.output.connect(wet).connect(ctx.destination);
    graph.current = { src, shifter, dry, wet };
    applyShift(semis);
  }

  function applyShift(s: number) {
    const g = graph.current;
    if (!g) return;
    g.shifter.setSemitones(s);
    g.dry.gain.value = s === 0 ? 1 : 0;
    g.wet.gain.value = s === 0 ? 0 : 1;
  }

  useEffect(() => {
    applyShift(semis);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [semis]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.playbackRate = speed;
    (el as HTMLAudioElement & { preservesPitch: boolean }).preservesPitch = true;
  }, [speed, url]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    const on = () => {
      setT(el.currentTime);
      if (loop && a !== null && b !== null && el.currentTime >= b) el.currentTime = a;
    };
    el.addEventListener('timeupdate', on);
    return () => el.removeEventListener('timeupdate', on);
  }, [loop, a, b, url]);

  async function toggle() {
    const el = audioRef.current;
    if (!el) return;
    ensureGraph();
    await engine.getContext().resume();
    if (el.paused) {
      if (loop && a !== null && (el.currentTime < a || (b !== null && el.currentTime >= b))) el.currentTime = a;
      await el.play();
      setPlaying(true);
    } else {
      el.pause();
      setPlaying(false);
    }
  }

  async function saveSection() {
    if (a === null || b === null) return;
    const name = prompt('Name des Abschnitts (z. B. „Refrain“):', `Abschnitt ${song.sections.length + 1}`);
    if (!name) return;
    await put('songs', { ...song, sections: [...song.sections, { id: uid(), name, start: a, end: b }], updatedAt: Date.now() });
    toast('Abschnitt gespeichert');
  }

  async function analyze() {
    if (!blobRef.current) return;
    setProgress(0);
    try {
      const r = await analyzeFilePitch(blobRef.current, a ?? 0, b ?? undefined, setProgress);
      setAnalysis(r);
    } catch (e) {
      toast('Analyse fehlgeschlagen: ' + (e as Error).message);
    }
    setProgress(null);
  }

  async function toggleSing() {
    if (!singAlong) {
      const ok = await mic.start();
      if (ok) setSingAlong(true);
    } else {
      if (recording) await toggleRec();
      mic.stop();
      setSingAlong(false);
    }
  }

  async function toggleRec() {
    if (!recording) {
      recRef.current = new VoiceRecorder();
      try {
        recRef.current.start();
        setRecording(true);
      } catch (e) {
        toast((e as Error).message);
      }
    } else {
      const r = await recRef.current!.stop();
      recRef.current = null;
      setRecording(false);
      await saveRecording(r, { name: `${song.title} – mitgesungen`, songId: song.id });
      toast('Aufnahme gespeichert');
    }
  }

  const analysisStats = useMemo(() => {
    if (!analysis) return null;
    const v = analysis.track.filter((x): x is number => x !== null);
    if (v.length < 10) return null;
    return { lo: Math.round(percentile(v, 3)), hi: Math.round(percentile(v, 97)) };
  }, [analysis]);

  return (
    <div className="stack">
      {url && <audio ref={audioRef} src={url} preload="metadata" onLoadedMetadata={(e) => setDur(e.currentTarget.duration)} onEnded={() => setPlaying(false)} />}
      <div className="card">
        <input type="range" min={0} max={dur || 1} step={0.1} value={t} onChange={(e) => audioRef.current && (audioRef.current.currentTime = Number(e.target.value))} aria-label="Position" />
        <div className="row between small muted">
          <span>{fmt(t)}</span>
          <span>
            {a !== null && `A ${fmt(a)}`} {b !== null && `B ${fmt(b)}`}
          </span>
          <span>{fmt(dur)}</span>
        </div>
        <div className="row" style={{ marginTop: 8 }}>
          <button className="btn secondary" onClick={() => audioRef.current && (audioRef.current.currentTime = Math.max(0, t - 5))} aria-label="5 Sekunden zurück">
            ⏪
          </button>
          <button className="btn grow big" onClick={() => void toggle()} disabled={!url}>
            {playing ? '⏸ Pause' : '▶ Abspielen'}
          </button>
          <button className="btn secondary" onClick={() => audioRef.current && (audioRef.current.currentTime = Math.min(dur, t + 5))} aria-label="5 Sekunden vor">
            ⏩
          </button>
        </div>
        <div className="chips" style={{ marginTop: 10 }}>
          <button className="chip" onClick={() => setA(t)}>
            A setzen
          </button>
          <button className="chip" onClick={() => setB(t > (a ?? 0) ? t : null)}>
            B setzen
          </button>
          <button className={`chip ${loop ? 'on' : ''}`} disabled={a === null || b === null} onClick={() => setLoop(!loop)}>
            🔁 A–B wiederholen
          </button>
          <button className="chip" disabled={a === null || b === null} onClick={() => void saveSection()}>
            💾 Abschnitt merken
          </button>
          {(a !== null || b !== null) && (
            <button className="chip" onClick={() => { setA(null); setB(null); setLoop(false); }}>
              ✕
            </button>
          )}
        </div>
        {song.sections.length > 0 && (
          <div className="chips" style={{ marginTop: 10 }}>
            {song.sections.map((s) => (
              <button
                key={s.id}
                className="chip"
                onClick={() => {
                  setA(s.start);
                  setB(s.end);
                  setLoop(true);
                  if (audioRef.current) audioRef.current.currentTime = s.start;
                }}
              >
                ▶ {s.name}
              </button>
            ))}
            <button className="chip" onClick={() => void put('songs', { ...song, sections: [], updatedAt: Date.now() })}>
              Abschnitte löschen
            </button>
          </div>
        )}
        <label className="field" style={{ marginTop: 12 }}>
          <span>Tempo: {Math.round(speed * 100)} % (Tonhöhe bleibt gleich)</span>
          <input type="range" min={0.5} max={1.25} step={0.05} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} />
        </label>
        <label className="field">
          <span>
            Tonart: {semis > 0 ? '+' : ''}
            {semis} Halbtöne (Tempo bleibt gleich)
          </span>
          <input
            type="range"
            min={-6}
            max={6}
            step={1}
            value={semis}
            onChange={(e) => {
              const v = Number(e.target.value);
              setSemis(v);
              void put('songs', { ...song, transpose: v, updatedAt: Date.now() });
            }}
          />
        </label>
        <p className="small muted">Transponieren in Echtzeit: Bei großen Verschiebungen klingt es etwas „schwebend“ – zum Üben reicht es gut.</p>
      </div>

      <div className="card">
        <div className="row between">
          <b>Mitsingen mit Live-Analyse</b>
          <button className={`btn small ${singAlong ? 'secondary' : ''}`} onClick={() => void toggleSing()}>
            {singAlong ? 'Mikro aus' : '🎙 Mikro an'}
          </button>
        </div>
        <p className="small muted">Nutze Kopfhörer – sonst hört das Mikrofon den Song mit und die Anzeige wird ungenau.</p>
        {singAlong && (
          <>
            <MicNotice state={mic.state} error={mic.error} />
            <div className="pitchbox">
              <PitchReadout latest={mic.latest} state={mic.state} tolerance={settings.toleranceCents} />
              <PitchChart framesRef={mic.framesRef} windowSec={8} height={220} />
            </div>
            <button className={`btn block ${recording ? 'danger' : 'secondary'}`} style={{ marginTop: 10 }} onClick={() => void toggleRec()}>
              {recording ? '⏹ Aufnahme speichern' : '⏺ Meinen Gesang aufnehmen'}
            </button>
          </>
        )}
      </div>

      <div className="card">
        <b>Gesangslinie analysieren</b>
        <p className="small muted">
          Ermittelt den Tonhöhenverlauf {a !== null && b !== null ? 'des A–B-Abschnitts' : 'der ganzen Datei'}. Funktioniert zuverlässig nur bei <b>einstimmigem Material</b> (A-cappella, isolierte Gesangsspur, deine eigene Aufnahme). Bei kompletten Songs mit Instrumenten ist eine echte Melodie-Extraktion lokal nicht zuverlässig möglich – dann gib die Melodie lieber unter „Melodie üben“ ein.
        </p>
        <button className="btn secondary block" disabled={progress !== null} onClick={() => void analyze()}>
          {progress !== null ? `Analysiere … ${Math.round(progress * 100)} %` : '📈 Analysieren'}
        </button>
        {analysis && (
          <>
            <TrackSvg tracks={[analysis.track]} />
            <p className="small">
              Erkannter Ton in {Math.round(analysis.voicedRatio * 100)} % der Zeit.{' '}
              {analysis.voicedRatio < 0.35 ? <span className="warnc">Wenig eindeutige Tonhöhe – das Ergebnis ist vermutlich unzuverlässig.</span> : null}
            </p>
            {analysisStats && (
              <div className="row between">
                <span>
                  Umfang ca. {midiToName(analysisStats.lo)} – {midiToName(analysisStats.hi)}
                </span>
                <button className="btn small" onClick={() => onRange(analysisStats.lo, analysisStats.hi)}>
                  Als Song-Umfang übernehmen
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function MelodyPractice({ song, onScore }: { song: UserSong; onScore: (s: Partial<Record<import('../data/types').SkillKey, number>>) => void }) {
  const [text, setText] = useState(song.melody ?? '');
  const [bpm, setBpm] = useState(80);
  const [shift, setShift] = useState(song.transpose ?? 0);
  const [run, setRun] = useState(0);
  const parsed = useMemo(() => parseMelody(text), [text]);
  const task = useMemo(
    () => ({
      notes: parsed.notes.map((n) => ({ ...n, midi: n.midi === null ? null : n.midi + shift })),
      bpm,
      listenFirst: true,
      guide: false,
      description: `${song.title}: eingegebene Melodie`,
    }),
    [parsed, bpm, shift, song.title],
  );
  return (
    <div className="stack">
      <p className="small muted">
        Gib die Melodie (oder einen Ausschnitt) als Töne ein, z. B. aus Noten oder nach Gehör am Klavier unten bei „Freies Training“. Die App spielt sie vor, du singst nach und bekommst Ton-für-Ton-Feedback.
      </p>
      <label className="field">
        <span>Melodie (Ton:Schläge, „-“ = Pause)</span>
        <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="z. B. E4:1 G4:1 A4:2 G4:1 E4:3" />
      </label>
      {parsed.error && <div className="card bad small">{parsed.error}</div>}
      <div className="grid2">
        <label className="field">
          <span>Tempo {bpm} BPM</span>
          <input type="range" min={50} max={140} value={bpm} onChange={(e) => setBpm(Number(e.target.value))} />
        </label>
        <label className="field">
          <span>Transponieren {shift > 0 ? '+' : ''}{shift}</span>
          <input type="range" min={-12} max={12} value={shift} onChange={(e) => setShift(Number(e.target.value))} />
        </label>
      </div>
      {text !== (song.melody ?? '') && !parsed.error && (
        <button className="btn small secondary" onClick={() => void put('songs', { ...song, melody: text, updatedAt: Date.now() })}>
          Melodie beim Song speichern
        </button>
      )}
      {!parsed.error && parsed.notes.some((n) => n.midi !== null) ? (
        <TaskRunner
          key={run + text + bpm + shift}
          task={task}
          kind="melody"
          skills={['accuracy', 'ear']}
          record
          onResult={(r) => {
            onScore(r.skills);
            if (r.recording && r.recording.blob.size > 0) void saveRecording(r.recording, { name: `${song.title} – Melodie`, songId: song.id, score: r.score });
          }}
        />
      ) : (
        <p className="muted small">Noch keine Melodie eingegeben.</p>
      )}
      <button className="chip" onClick={() => setRun(run + 1)}>
        Zurücksetzen
      </button>
    </div>
  );
}
