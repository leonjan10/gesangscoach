import { useState } from 'react';
import { useApp, useStore } from '../app/state';
import type { UserSong } from '../data/types';
import { put, uid } from '../data/db';
import { Modal, TopBar } from '../components/ui';
import { go } from '../app/router';
import { midiToName, nameToMidi } from '../audio/music';
import { GENRES } from '../songs/catalog';

export default function Songs() {
  const [songs] = useStore<UserSong>('songs', (a, b) => b.createdAt - a.createdAt);
  const [adding, setAdding] = useState(false);
  return (
    <div>
      <TopBar title="Meine Songs" />
      <div className="grid2" style={{ marginBottom: 14 }}>
        <button className="btn" onClick={() => setAdding(true)}>
          + Song hinzufügen
        </button>
        <button className="btn secondary" onClick={() => go('finder')}>
          🔎 Song-Finder
        </button>
      </div>
      <div className="card small muted">
        Importiere eigene Audiodateien (z. B. gekaufte Songs, Karaoke-/Instrumentalversionen oder eigene Aufnahmen). Die Dateien bleiben auf deinem Gerät. Die App lädt keine Musik aus dem Internet herunter.
      </div>
      {songs.length === 0 && <p className="muted">Noch keine Songs. Füge deinen ersten Lieblingssong hinzu – mit oder ohne Audiodatei.</p>}
      <div className="list">
        {songs.map((s) => (
          <button key={s.id} className="item" onClick={() => go(`song/${s.id}`)}>
            <span className="icon">{s.hasAudio ? '🎧' : '🎵'}</span>
            <div className="grow">
              <div className="title">{s.title}</div>
              <div className="small muted">
                {s.artist}
                {s.lowNote !== null && s.highNote !== null && ` · ${midiToName(s.lowNote)}–${midiToName(s.highNote)}`}
                {s.sections.length > 0 && ` · ${s.sections.length} Abschnitt(e)`}
              </div>
            </div>
            {s.liked && '♥'}
          </button>
        ))}
      </div>
      {adding && <SongEditor onClose={() => setAdding(false)} />}
    </div>
  );
}

export function SongEditor({ song, onClose, prefill }: { song?: UserSong; onClose: () => void; prefill?: Partial<UserSong> }) {
  const { toast } = useApp();
  const base = song ?? prefill;
  const [title, setTitle] = useState(base?.title ?? '');
  const [artist, setArtist] = useState(base?.artist ?? '');
  const [genres, setGenres] = useState<string[]>(base?.genres ?? []);
  const [low, setLow] = useState(base?.lowNote != null ? midiToName(base.lowNote) : '');
  const [high, setHigh] = useState(base?.highNote != null ? midiToName(base.highNote) : '');
  const [key, setKey] = useState(base?.key ?? '');
  const [melody, setMelody] = useState(base?.melody ?? '');
  const [notes, setNotes] = useState(base?.notes ?? '');
  const [file, setFile] = useState<File | null>(null);
  const [err, setErr] = useState('');

  async function save() {
    if (!title.trim()) return setErr('Bitte einen Titel eingeben.');
    const lowM = low.trim() ? nameToMidi(low) : null;
    const highM = high.trim() ? nameToMidi(high) : null;
    if ((low.trim() && lowM === null) || (high.trim() && highM === null)) return setErr('Töne bitte wie „A2“, „C#4“ oder „H3“ angeben.');
    if (file && file.size > 60 * 1024 * 1024) return setErr('Die Datei ist größer als 60 MB.');
    const id = song?.id ?? uid();
    const now = Date.now();
    if (file) await put('songAudio', { id, blob: file });
    const rec: UserSong = {
      id,
      updatedAt: now,
      title: title.trim(),
      artist: artist.trim(),
      genres,
      lowNote: lowM,
      highNote: highM,
      key: key.trim(),
      notes,
      liked: song?.liked ?? true,
      hasAudio: song?.hasAudio || !!file,
      audioName: file?.name ?? song?.audioName,
      sections: song?.sections ?? [],
      melody: melody.trim() || undefined,
      transpose: song?.transpose ?? 0,
      createdAt: song?.createdAt ?? now,
    };
    await put('songs', rec);
    toast(song ? 'Gespeichert' : 'Song hinzugefügt');
    onClose();
    if (!song) go(`song/${id}`);
  }

  return (
    <Modal onClose={onClose}>
      <h2>{song ? 'Song bearbeiten' : 'Song hinzufügen'}</h2>
      <label className="field">
        <span>Titel *</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label className="field">
        <span>Künstler</span>
        <input value={artist} onChange={(e) => setArtist(e.target.value)} />
      </label>
      <label className="field">
        <span>Audiodatei (optional, bleibt lokal){song?.audioName ? ` – aktuell: ${song.audioName}` : ''}</span>
        <input type="file" accept="audio/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </label>
      <div className="grid2">
        <label className="field">
          <span>Tiefster Ton (z. B. A2)</span>
          <input value={low} onChange={(e) => setLow(e.target.value)} placeholder="optional" />
        </label>
        <label className="field">
          <span>Höchster Ton (z. B. E4)</span>
          <input value={high} onChange={(e) => setHigh(e.target.value)} placeholder="optional" />
        </label>
      </div>
      <label className="field">
        <span>Tonart (optional)</span>
        <input value={key} onChange={(e) => setKey(e.target.value)} placeholder="z. B. G-Dur" />
      </label>
      <label className="field">
        <span>Referenzmelodie zum Üben (optional): Töne mit Dauer in Schlägen, z. B. „E4:1 G4:1 A4:2 -:1 G4:2“ (– = Pause)</span>
        <textarea rows={2} value={melody} onChange={(e) => setMelody(e.target.value)} />
      </label>
      <div className="field">
        <span className="small muted">Stil (für den Song-Finder)</span>
        <div className="chips" style={{ marginTop: 4 }}>
          {GENRES.map((g) => (
            <button key={g} className={`chip ${genres.includes(g) ? 'on' : ''}`} onClick={() => setGenres(genres.includes(g) ? genres.filter((x) => x !== g) : [...genres, g])}>
              {g}
            </button>
          ))}
        </div>
      </div>
      <label className="field">
        <span>Notizen</span>
        <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>
      {err && <div className="card bad small">{err}</div>}
      <div className="row">
        <button className="btn grow" onClick={() => void save()}>
          Speichern
        </button>
        <button className="btn ghost" onClick={onClose}>
          Abbrechen
        </button>
      </div>
    </Modal>
  );
}

/** Parse "E4:1 G4:1 A4:2 -:1" into sequence notes. Returns null + error on invalid input. */
export function parseMelody(text: string): { notes: { midi: number | null; beats: number }[]; error?: string } {
  const notes: { midi: number | null; beats: number }[] = [];
  for (const tok of text.trim().split(/\s+/).filter(Boolean)) {
    const [n, b] = tok.split(':');
    const beats = b ? Number(b.replace(',', '.')) : 1;
    if (!(beats > 0)) return { notes: [], error: `Ungültige Dauer in „${tok}“` };
    if (n === '-' || n === '_') notes.push({ midi: null, beats });
    else {
      const m = nameToMidi(n);
      if (m === null) return { notes: [], error: `Unbekannter Ton „${n}“` };
      notes.push({ midi: m, beats });
    }
  }
  return { notes };
}
