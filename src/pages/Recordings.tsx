import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp, useStore } from '../app/state';
import type { PitchSummary, Recording } from '../data/types';
import { getOne, put, remove } from '../data/db';
import { AudioPlayer, Modal, TopBar, formatDate, formatDuration } from '../components/ui';
import { midiToName } from '../audio/music';
import { blobToWav, VoiceRecorder } from '../audio/recorder';
import { downloadBlob } from '../data/backup';
import { EXERCISES, getExercise } from '../training/exercises';
import { useMic } from '../app/hooks';
import { saveRecording } from '../training/persist';
import PitchReadout from '../components/PitchReadout';
import MicNotice from '../components/MicNotice';

export default function Recordings() {
  const { toast } = useApp();
  const [recs] = useStore<Recording>('recordings', (a, b) => b.date - a.date);
  const [filter, setFilter] = useState('');
  const [selecting, setSelecting] = useState(false);
  const [sel, setSel] = useState<string[]>([]);
  const [compare, setCompare] = useState<[Recording, Recording] | null>(null);
  const [editing, setEditing] = useState<Recording | null>(null);
  const [newOpen, setNewOpen] = useState(false);

  const shown = useMemo(() => recs.filter((r) => !filter || r.exerciseId === filter || (filter === 'frei' && !r.exerciseId)), [recs, filter]);
  const exerciseIds = [...new Set(recs.map((r) => r.exerciseId).filter(Boolean))] as string[];

  async function del(ids: string[]) {
    if (!ids.length) return;
    if (!confirm(ids.length === 1 ? 'Diese Aufnahme endgültig löschen?' : `${ids.length} Aufnahmen endgültig löschen?`)) return;
    await remove('recordingBlobs', ids);
    await remove('recordings', ids);
    setSel([]);
    setSelecting(false);
    toast('Gelöscht');
  }

  return (
    <div>
      <TopBar
        title="Aufnahmen"
        right={
          recs.length > 0 && (
            <button className="chip" onClick={() => { setSelecting(!selecting); setSel([]); }}>
              {selecting ? 'Fertig' : 'Auswählen'}
            </button>
          )
        }
      />
      <button className="btn block" style={{ marginBottom: 12 }} onClick={() => setNewOpen(true)}>
        ⏺ Neue Aufnahme
      </button>
      {recs.length > 0 && (
        <select value={filter} onChange={(e) => setFilter(e.target.value)} style={{ marginBottom: 12 }} aria-label="Nach Übung filtern">
          <option value="">Alle Aufnahmen ({recs.length})</option>
          <option value="frei">Ohne Übung (frei)</option>
          {exerciseIds.map((id) => (
            <option key={id} value={id}>
              {getExercise(id)?.title ?? id}
            </option>
          ))}
        </select>
      )}

      {selecting && (
        <div className="card hero row">
          <span className="grow small">{sel.length} ausgewählt</span>
          <button className="btn small" disabled={sel.length !== 2} onClick={() => setCompare([recs.find((r) => r.id === sel[0])!, recs.find((r) => r.id === sel[1])!].sort((a, b) => a.date - b.date) as [Recording, Recording])}>
            Vergleichen
          </button>
          <button className="btn small danger" disabled={!sel.length} onClick={() => void del(sel)}>
            Löschen
          </button>
          <button className="btn small secondary" onClick={() => setSel(shown.map((r) => r.id))}>
            Alle
          </button>
        </div>
      )}

      {recs.length === 0 && (
        <div className="card muted">
          Noch keine Aufnahmen. Nimm dich hier, im freien Training oder bei Übungen (Option „Gesang aufnehmen“) auf – so kannst du später hören, wie du dich entwickelst.
        </div>
      )}

      <div className="list">
        {shown.map((r) => (
          <RecordingItem
            key={r.id}
            r={r}
            selecting={selecting}
            selected={sel.includes(r.id)}
            onToggle={() => setSel(sel.includes(r.id) ? sel.filter((x) => x !== r.id) : [...sel, r.id])}
            onEdit={() => setEditing(r)}
            onDelete={() => void del([r.id])}
          />
        ))}
      </div>

      {recs.length > 0 && (
        <button className="btn ghost block" style={{ marginTop: 20 }} onClick={() => void del(recs.map((r) => r.id))}>
          🗑 Alle Aufnahmen löschen
        </button>
      )}

      {editing && <EditModal r={editing} onClose={() => setEditing(null)} />}
      {compare && <CompareModal a={compare[0]} b={compare[1]} onClose={() => setCompare(null)} />}
      {newOpen && <NewRecording onClose={() => setNewOpen(false)} />}
    </div>
  );
}

function useBlobUrl(id: string, enabled: boolean) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let u: string | null = null;
    void getOne('recordingBlobs', id).then((b) => {
      if (b) {
        u = URL.createObjectURL(b.blob);
        setUrl(u);
      }
    });
    return () => {
      if (u) URL.revokeObjectURL(u);
    };
  }, [id, enabled]);
  return url;
}

function SummaryLine({ s }: { s: PitchSummary }) {
  if (s.lowest === null) return <span className="small muted">Kaum Gesang erkannt</span>;
  return (
    <span className="small muted">
      {midiToName(Math.round(s.lowest))}–{midiToName(Math.round(s.highest!))}
      {s.meanCentsToNearest !== null && ` · Intonation ±${Math.round(s.meanCentsToNearest)} ct`}
      {s.stabilityCents !== null && ` · Schwankung ${Math.round(s.stabilityCents)} ct`}
    </span>
  );
}

function RecordingItem({ r, selecting, selected, onToggle, onEdit, onDelete }: { r: Recording; selecting: boolean; selected: boolean; onToggle: () => void; onEdit: () => void; onDelete: () => void }) {
  const [open, setOpen] = useState(false);
  const url = useBlobUrl(r.id, open);
  const { toast } = useApp();

  async function exportAs(kind: 'wav' | 'orig') {
    const b = await getOne('recordingBlobs', r.id);
    if (!b) return toast('Audiodaten fehlen');
    const safe = r.name.replace(/[^\wäöüÄÖÜß -]+/g, '').slice(0, 40) || 'aufnahme';
    if (kind === 'orig') downloadBlob(b.blob, `${safe}.${b.blob.type.includes('mp4') ? 'm4a' : b.blob.type.includes('ogg') ? 'ogg' : 'webm'}`);
    else {
      try {
        downloadBlob(await blobToWav(b.blob), `${safe}.wav`);
      } catch {
        toast('WAV-Umwandlung fehlgeschlagen');
      }
    }
  }

  return (
    <div className="item" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
      <div className="row" style={{ flexWrap: 'nowrap' }} onClick={selecting ? onToggle : () => setOpen(!open)}>
        {selecting ? <input type="checkbox" checked={selected} onChange={onToggle} onClick={(e) => e.stopPropagation()} /> : <span className="icon">{open ? '▾' : '▶'}</span>}
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="title" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {r.name}
          </div>
          <div className="small muted">
            {formatDate(r.date, true)} · {formatDuration(r.durationSec)}
            {r.score !== undefined && ` · ${r.score} Pkt.`}
          </div>
          <SummaryLine s={r.summary} />
        </div>
      </div>
      {open && !selecting && (
        <div style={{ marginTop: 10 }}>
          {url ? <AudioPlayer src={url} /> : <p className="small muted">Lade Audio …</p>}
          <TrackSvg tracks={[r.pitchTrack]} />
          <div className="chips" style={{ marginTop: 8 }}>
            <button className="chip" onClick={onEdit}>
              ✏ Umbenennen
            </button>
            <button className="chip" onClick={() => void exportAs('wav')}>
              ⬇ WAV
            </button>
            <button className="chip" onClick={() => void exportAs('orig')}>
              ⬇ Original
            </button>
            <button className="chip" onClick={onDelete}>
              🗑 Löschen
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Pitch tracks (50 ms per point) as lines, for visual comparison. */
export function TrackSvg({ tracks, colors = ['var(--accent2)', 'var(--accent)'] }: { tracks: (number | null)[][]; colors?: string[] }) {
  const all = tracks.flat().filter((v): v is number => v !== null);
  if (all.length < 3) return null;
  const lo = Math.floor(Math.min(...all)) - 1;
  const hi = Math.ceil(Math.max(...all)) + 1;
  const w = 320;
  const h = 110;
  const maxLen = Math.max(...tracks.map((t) => t.length));
  const y = (m: number) => h - 4 - ((m - lo) / (hi - lo)) * (h - 8);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: h, marginTop: 8, background: 'var(--bg2)', borderRadius: 12 }} role="img" aria-label="Tonhöhenverlauf">
      {Array.from({ length: hi - lo + 1 }, (_, i) => lo + i)
        .filter((m) => m % 12 === 0 || m % 12 === 7)
        .map((m) => (
          <g key={m}>
            <line x1={0} x2={w} y1={y(m)} y2={y(m)} stroke="var(--line)" />
            <text x={2} y={y(m) - 2} fontSize="9" fill="var(--muted)">
              {midiToName(m)}
            </text>
          </g>
        ))}
      {tracks.map((t, ti) => {
        const segs: string[] = [];
        let cur = '';
        t.forEach((m, i) => {
          if (m === null) {
            if (cur) segs.push(cur);
            cur = '';
          } else cur += `${cur ? 'L' : 'M'}${((i / Math.max(1, maxLen - 1)) * w).toFixed(1)},${y(m).toFixed(1)} `;
        });
        if (cur) segs.push(cur);
        return <path key={ti} d={segs.join(' ')} fill="none" stroke={colors[ti % colors.length]} strokeWidth={1.8} opacity={0.9} />;
      })}
    </svg>
  );
}

function EditModal({ r, onClose }: { r: Recording; onClose: () => void }) {
  const [name, setName] = useState(r.name);
  const [ex, setEx] = useState(r.exerciseId ?? '');
  return (
    <Modal onClose={onClose}>
      <h2>Aufnahme bearbeiten</h2>
      <label className="field">
        <span>Name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="field">
        <span>Zugehörige Übung</span>
        <select value={ex} onChange={(e) => setEx(e.target.value)}>
          <option value="">– keine –</option>
          {EXERCISES.map((e) => (
            <option key={e.id} value={e.id}>
              {e.title}
            </option>
          ))}
        </select>
      </label>
      <div className="row">
        <button className="btn grow" onClick={() => void put('recordings', { ...r, name: name.trim() || r.name, exerciseId: ex || undefined, updatedAt: Date.now() }).then(onClose)}>
          Speichern
        </button>
        <button className="btn ghost" onClick={onClose}>
          Abbrechen
        </button>
      </div>
    </Modal>
  );
}

function CompareModal({ a, b, onClose }: { a: Recording; b: Recording; onClose: () => void }) {
  const ua = useBlobUrl(a.id, true);
  const ub = useBlobUrl(b.id, true);
  const days = Math.round((b.date - a.date) / 86400e3);
  const row = (label: string, va: number | null | undefined, vb: number | null | undefined, fmt: (v: number) => string, lowerIsBetter = false) => {
    const d = va != null && vb != null ? vb - va : null;
    const better = d === null ? null : lowerIsBetter ? d < 0 : d > 0;
    return (
      <tr>
        <td>{label}</td>
        <td>{va != null ? fmt(va) : '–'}</td>
        <td>{vb != null ? fmt(vb) : '–'}</td>
        <td className={better === null || Math.abs(d!) < 1e-9 ? '' : better ? 'good' : 'badc'}>{d === null ? '' : better ? '▲' : '▼'}</td>
      </tr>
    );
  };
  return (
    <Modal onClose={onClose}>
      <h2>Vergleich</h2>
      <p className="small muted">
        {days > 0 ? `${days} Tage Abstand. ` : ''}Grün = ältere, Lila = neuere Aufnahme.
      </p>
      <div className="stack">
        <div>
          <b className="small" style={{ color: 'var(--accent2)' }}>
            {a.name} · {formatDate(a.date)}
          </b>
          {ua && <AudioPlayer src={ua} />}
        </div>
        <div>
          <b className="small" style={{ color: 'var(--accent)' }}>
            {b.name} · {formatDate(b.date)}
          </b>
          {ub && <AudioPlayer src={ub} />}
        </div>
      </div>
      <TrackSvg tracks={[a.pitchTrack, b.pitchTrack]} />
      <table style={{ marginTop: 10 }}>
        <thead>
          <tr>
            <th>Messwert</th>
            <th>älter</th>
            <th>neuer</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {row('Punkte (Übung)', a.score, b.score, (v) => String(v))}
          {row('Intonation (Abw.)', a.summary.meanCentsToNearest, b.summary.meanCentsToNearest, (v) => `±${Math.round(v)} ct`, true)}
          {row('Schwankung', a.summary.stabilityCents, b.summary.stabilityCents, (v) => `${Math.round(v)} ct`, true)}
          {row('Umfang (Halbtöne)', a.summary.highest !== null ? a.summary.highest - a.summary.lowest! : null, b.summary.highest !== null ? b.summary.highest - b.summary.lowest! : null, (v) => String(Math.round(v)))}
          {row('Anteil gesungen', a.summary.voicedRatio * 100, b.summary.voicedRatio * 100, (v) => `${Math.round(v)} %`)}
        </tbody>
      </table>
      <p className="small muted">„Intonation“ misst, wie nah gehaltene Töne an der nächsten Halbtonstufe liegen – bei freiem Gesang ein grober Anhaltspunkt.</p>
      <button className="btn block secondary" onClick={onClose}>
        Schließen
      </button>
    </Modal>
  );
}

function NewRecording({ onClose }: { onClose: () => void }) {
  const { toast } = useApp();
  const mic = useMic(600);
  const [rec, setRec] = useState<VoiceRecorder | null>(null);
  const [name, setName] = useState(`Aufnahme ${formatDate(Date.now(), true)}`);
  const [ex, setEx] = useState('');
  const [secs, setSecs] = useState(0);
  const t = useRef<number | null>(null);

  async function start() {
    const ok = await mic.start();
    if (!ok) return;
    const r = new VoiceRecorder();
    try {
      r.start();
    } catch (e) {
      return toast((e as Error).message);
    }
    setRec(r);
    const t0 = Date.now();
    t.current = window.setInterval(() => setSecs((Date.now() - t0) / 1000), 250);
  }
  async function stop() {
    if (!rec) return;
    if (t.current) clearInterval(t.current);
    const res = await rec.stop();
    setRec(null);
    mic.stop();
    await saveRecording(res, { name: name.trim() || 'Aufnahme', exerciseId: ex || undefined });
    toast('Aufnahme gespeichert');
    onClose();
  }
  useEffect(() => () => {
    if (t.current) clearInterval(t.current);
  }, []);

  return (
    <Modal onClose={() => !rec && onClose()}>
      <h2>Neue Aufnahme</h2>
      {!VoiceRecorder.isSupported() && <div className="card bad small">Dieser Browser unterstützt keine Aufnahmen (MediaRecorder fehlt).</div>}
      <label className="field">
        <span>Name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="field">
        <span>Übung zuordnen (optional, für Vergleiche)</span>
        <select value={ex} onChange={(e) => setEx(e.target.value)}>
          <option value="">– keine –</option>
          {EXERCISES.map((e) => (
            <option key={e.id} value={e.id}>
              {e.title}
            </option>
          ))}
        </select>
      </label>
      <MicNotice state={mic.state} error={mic.error} />
      <div className="pitchbox" style={{ marginBottom: 12 }}>
        <PitchReadout latest={mic.latest} state={mic.state} />
      </div>
      {!rec ? (
        <button className="btn block big" onClick={() => void start()}>
          ⏺ Aufnahme starten
        </button>
      ) : (
        <button className="btn danger block big" onClick={() => void stop()}>
          ⏹ Stopp & speichern ({formatDuration(secs)})
        </button>
      )}
    </Modal>
  );
}
