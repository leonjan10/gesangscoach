import { useEffect, useMemo, useState } from 'react';
import { useApp, useStore } from '../app/state';
import type { SongFeedback, TasteProfile, UserSong } from '../data/types';
import { loadTaste, put, saveTaste } from '../data/db';
import { TopBar } from '../components/ui';
import { CATEGORY_LABELS, discoverArtists, recommendSongs, type FitCategory, type SongCandidate } from '../songs/finder';
import { ARTISTS, DEMAND_LABELS, GENRES } from '../songs/catalog';
import { defaultRange } from '../training/coach';
import { SongEditor } from './Songs';
import { midiToName } from '../audio/music';

const ORDER: FitCategory[] = ['passt', 'machbar', 'schwaechen', 'ziel'];

export default function Finder() {
  const { profile, toast } = useApp();
  const [taste, setTaste] = useState<TasteProfile | null>(null);
  const [feedback] = useStore<SongFeedback>('songFeedback');
  const [userSongs] = useStore<UserSong>('songs');
  const [artistInput, setArtistInput] = useState('');
  const [addPrefill, setAddPrefill] = useState<Partial<UserSong> | null>(null);
  const [showTaste, setShowTaste] = useState(false);

  useEffect(() => {
    void loadTaste().then(setTaste);
  }, []);

  const update = async (t: TasteProfile) => {
    setTaste(t);
    await saveTaste(t);
  };

  const recs = useMemo(() => {
    if (!taste) return [];
    const liked = new Set(feedback.filter((f) => f.rating === 1).map((f) => f.songId));
    const disliked = new Set(feedback.filter((f) => f.rating === -1).map((f) => f.songId));
    const userArtists = userSongs.filter((s) => s.liked && s.artist).map((s) => s.artist);
    const userGenres = userSongs.flatMap((s) => s.genres);
    const extra: SongCandidate[] = userSongs
      .filter((s) => s.lowNote !== null && s.highNote !== null)
      .map((s) => ({ id: 'user-' + s.id, title: s.title, artist: s.artist, tags: s.genres, low: s.lowNote!, high: s.highNote!, demands: [], difficulty: 3, estimated: false, isUserSong: true }));
    return recommendSongs(
      profile,
      { artists: [...taste.artists, ...userArtists], genres: [...taste.genres, ...userGenres], liked, disliked },
      defaultRange(profile.voiceCategory),
      extra,
    );
  }, [taste, feedback, userSongs, profile]);

  const discover = useMemo(() => (taste ? discoverArtists([...taste.artists, ...userSongs.map((s) => s.artist)]).slice(0, 6) : []), [taste, userSongs]);

  async function rate(songId: string, rating: -1 | 0 | 1) {
    const cur = feedback.find((f) => f.songId === songId);
    await put('songFeedback', { id: songId, songId, rating, status: cur?.status ?? 'neu', updatedAt: Date.now() });
    if (rating === -1) toast('Wird nicht mehr vorgeschlagen');
  }

  if (!taste) return null;
  const noProfile = profile.range.comfortLow === null;

  return (
    <div>
      <TopBar title="Song-Finder" backTo="songs" />
      {noProfile && <div className="card warn small">Noch kein gemessener Stimmumfang – die Vorschläge nutzen vorerst einen Standardbereich. Mach den Stimmtest für passendere Ergebnisse.</div>}
      <div className="card small muted">
        Vorschläge aus einem eingebauten Startkatalog plus deinen eigenen Songs. Umfänge der Katalogsongs sind <b>Schätzungen</b> (Hauptstimme, Originaltonart). Es gibt <b>keine Live-Charts oder Popularitätsdaten</b> – dafür bräuchte es einen externen Dienst. Mit 👍/👎 lernt der Finder deinen Geschmack.
      </div>

      <details className="card" open={showTaste} onToggle={(e) => setShowTaste((e.target as HTMLDetailsElement).open)} style={{ padding: '8px 16px' }}>
        <summary>Mein Musikgeschmack ({taste.artists.length} Künstler, {taste.genres.length} Stile)</summary>
        <b className="small">Künstler</b>
        <div className="chips" style={{ margin: '6px 0' }}>
          {taste.artists.map((a) => (
            <button key={a} className="chip on" onClick={() => void update({ ...taste, artists: taste.artists.filter((x) => x !== a) })}>
              {a} ✕
            </button>
          ))}
        </div>
        <div className="row">
          <input list="artists" className="grow" style={{ width: 'auto' }} value={artistInput} onChange={(e) => setArtistInput(e.target.value)} placeholder="Künstler hinzufügen" />
          <datalist id="artists">
            {ARTISTS.map((a) => (
              <option key={a.name} value={a.name} />
            ))}
          </datalist>
          <button
            className="btn small"
            disabled={!artistInput.trim()}
            onClick={() => {
              void update({ ...taste, artists: [...new Set([...taste.artists, artistInput.trim()])] });
              setArtistInput('');
            }}
          >
            +
          </button>
        </div>
        <b className="small" style={{ display: 'block', marginTop: 10 }}>
          Stile
        </b>
        <div className="chips" style={{ marginTop: 6 }}>
          {GENRES.map((g) => (
            <button key={g} className={`chip ${taste.genres.includes(g) ? 'on' : ''}`} onClick={() => void update({ ...taste, genres: taste.genres.includes(g) ? taste.genres.filter((x) => x !== g) : [...taste.genres, g] })}>
              {g}
            </button>
          ))}
        </div>
        <p className="small muted" style={{ marginTop: 8 }}>Künstler, die nicht im Katalog sind, wirken über deine eigenen Songs und deren Stile.</p>
      </details>

      {discover.length > 0 && (
        <div className="card">
          <h3>Neue Künstler entdecken</h3>
          <div className="list">
            {discover.map((d) => (
              <div key={d.name} className="row between">
                <span>
                  <b>{d.name}</b>
                  <span className="small muted"> – ähnlich wie {d.because.join(', ')}</span>
                </span>
                <button className="chip" onClick={() => void update({ ...taste, artists: [...taste.artists, d.name] })}>
                  + mag ich
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {ORDER.map((cat) => {
        const list = recs.filter((r) => r.category === cat).slice(0, 8);
        if (!list.length) return null;
        return (
          <div key={cat} style={{ marginBottom: 16 }}>
            <h2 style={{ marginBottom: 2 }}>{CATEGORY_LABELS[cat].title}</h2>
            <p className="small muted">{CATEGORY_LABELS[cat].text}</p>
            <div className="list">
              {list.map((r) => {
                const fb = feedback.find((f) => f.songId === r.song.id);
                return (
                  <div key={r.song.id} className="item" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                    <div className="row between" style={{ flexWrap: 'nowrap' }}>
                      <div>
                        <div className="title">
                          {r.song.title} {r.song.isUserSong && <span className="badge measured">dein Song</span>}
                        </div>
                        <div className="small muted">
                          {r.song.artist} · {midiToName(r.song.low)}–{midiToName(r.song.high)}
                          {r.song.estimated && ' (geschätzt)'}
                        </div>
                      </div>
                      {!r.song.isUserSong && (
                        <div className="row" style={{ flexWrap: 'nowrap', gap: 4 }}>
                          <button className={`chip ${fb?.rating === 1 ? 'on' : ''}`} onClick={() => void rate(r.song.id, fb?.rating === 1 ? 0 : 1)} aria-label="Gefällt mir">
                            👍
                          </button>
                          <button className="chip" onClick={() => void rate(r.song.id, -1)} aria-label="Gefällt mir nicht">
                            👎
                          </button>
                        </div>
                      )}
                    </div>
                    <ul className="small" style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                      {r.reasons.map((x) => (
                        <li key={x}>{x}</li>
                      ))}
                    </ul>
                    {r.song.demands.length > 0 && (
                      <div className="chips" style={{ marginTop: 6 }}>
                        {r.song.demands.map((d) => (
                          <span key={d} className="badge">
                            {DEMAND_LABELS[d]}
                          </span>
                        ))}
                      </div>
                    )}
                    {!r.song.isUserSong && (
                      <button
                        className="chip"
                        style={{ marginTop: 8, alignSelf: 'flex-start' }}
                        onClick={() => setAddPrefill({ title: r.song.title, artist: r.song.artist, genres: r.song.tags.filter((t) => GENRES.includes(t)), lowNote: r.song.low, highNote: r.song.high, notes: 'Umfang aus dem Katalog (geschätzt).' })}
                      >
                        + Zu meinen Songs (mit eigener Audiodatei)
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
      {recs.length === 0 && <p className="muted">Keine passenden Vorschläge – füge Künstler oder Stile hinzu.</p>}
      {addPrefill && <SongEditor prefill={addPrefill} onClose={() => setAddPrefill(null)} />}
    </div>
  );
}
