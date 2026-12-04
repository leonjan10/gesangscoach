import { useState } from 'react';
import { useApp } from '../app/state';
import { go } from '../app/router';
import { loadTaste, saveTaste } from '../data/db';
import { DEFAULT_TASTE, GENRES } from '../songs/catalog';
import { useMic } from '../app/hooks';
import PitchReadout from '../components/PitchReadout';
import MicNotice from '../components/MicNotice';

const GOALS = ['Töne sicher treffen', 'Höher singen können', 'Stabiler & ruhiger singen', 'Lieblingssongs gut singen', 'Mehr Ausdruck', 'Besseres Gehör', 'Mehr Selbstvertrauen'];

export default function Onboarding() {
  const { settings, updateSettings, profile, updateProfile } = useApp();
  const [step, setStep] = useState(0);
  const [name, setName] = useState(settings.name);
  const [cat, setCat] = useState<'tief' | 'hoch' | 'unbekannt'>(settings.voiceCategory);
  const [goals, setGoals] = useState<string[]>(profile.goals);
  const [genres, setGenres] = useState<string[]>(DEFAULT_TASTE.genres);
  const mic = useMic();

  const toggle = (arr: string[], v: string, set: (a: string[]) => void) => set(arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

  async function finish(toTest: boolean) {
    mic.stop();
    await updateSettings({ name: name.trim(), voiceCategory: cat, onboardingDone: true });
    await updateProfile({ ...profile, goals, voiceCategory: cat });
    const t = await loadTaste();
    await saveTaste({ ...t, artists: t.artists.length ? t.artists : DEFAULT_TASTE.artists, genres });
    go(toTest ? 'test' : '');
  }

  const steps = [
    <div key="0">
      <h1>Willkommen beim Gesangscoach 🎤</h1>
      <p>Diese App begleitet dich beim Singenlernen: Sie hört dir zu, zeigt dir live, ob du den Ton triffst, lernt deine Stimme kennen und passt dein Training an.</p>
      <div className="card small">
        🔒 <b>Privat:</b> Alle Aufnahmen und Daten bleiben auf diesem Gerät. Es gibt kein Konto und keine Cloud. Sichere deine Daten regelmäßig über <i>Einstellungen → Backup</i>.
      </div>
      <label className="field">
        <span>Wie sollen wir dich nennen? (optional)</span>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" />
      </label>
    </div>,
    <div key="1">
      <h2>Deine Stimme grob eingeordnet</h2>
      <p className="muted">Das hilft nur beim Startbereich der Übungen und bei der Benennung der Stimmlage. Der Stimmtest misst danach genau.</p>
      <div className="list">
        {[
          ['tief', 'Eher tiefe Stimme', 'z. B. typische Männerstimme (Bass, Bariton, Tenor)'],
          ['hoch', 'Eher hohe Stimme', 'z. B. typische Frauen- oder Kinderstimme (Alt, Mezzo, Sopran)'],
          ['unbekannt', 'Weiß ich nicht', 'Wir starten in der Mitte'],
        ].map(([v, t, d]) => (
          <button key={v} className={`item ${cat === v ? 'chip on' : ''}`} style={{ borderRadius: 16 }} onClick={() => setCat(v as typeof cat)}>
            <div className="grow">
              <div className="title">{t}</div>
              <div className="small muted">{d}</div>
            </div>
            {cat === v && '✓'}
          </button>
        ))}
      </div>
    </div>,
    <div key="2">
      <h2>Was möchtest du erreichen?</h2>
      <div className="chips">
        {GOALS.map((g) => (
          <button key={g} className={`chip ${goals.includes(g) ? 'on' : ''}`} onClick={() => toggle(goals, g, setGoals)}>
            {g}
          </button>
        ))}
      </div>
      <h2 style={{ marginTop: 18 }}>Welche Musik magst du?</h2>
      <p className="small muted">Für den Song-Finder. Kannst du später jederzeit ändern und um Lieblingskünstler ergänzen.</p>
      <div className="chips">
        {GENRES.map((g) => (
          <button key={g} className={`chip ${genres.includes(g) ? 'on' : ''}`} onClick={() => toggle(genres, g, setGenres)}>
            {g}
          </button>
        ))}
      </div>
    </div>,
    <div key="3">
      <h2>Mikrofon-Check</h2>
      <p>Tippe auf „Mikrofon testen“ und erlaube den Zugriff. Sing dann einen bequemen Ton auf „aaa“.</p>
      <MicNotice state={mic.state} error={mic.error} />
      <div className="pitchbox" style={{ marginBottom: 12 }}>
        <PitchReadout latest={mic.latest} state={mic.state} />
      </div>
      {!mic.running ? (
        <button className="btn block" onClick={() => void mic.start()}>
          🎙 Mikrofon testen
        </button>
      ) : (
        <p className="small muted">Siehst du einen Notennamen, funktioniert alles. Tipp: ruhiger Raum, Handy ca. 20–40 cm vor dem Mund, Kopfhörer für Übungen mit Begleitung.</p>
      )}
      <div className="card warn small" style={{ marginTop: 12 }}>
        <b>Stimmgesundheit:</b> Sing nie mit Gewalt oder gegen Schmerzen. Der rote Knopf „✋ Schmerz / heiser“ ist bei allen Übungen sichtbar – nutze ihn ohne zu zögern.
      </div>
    </div>,
  ];

  return (
    <div style={{ paddingTop: 10 }}>
      <div className="steps">
        {steps.map((_, i) => (
          <span key={i} className={i < step ? 'done' : i === step ? 'cur' : ''} />
        ))}
      </div>
      {steps[step]}
      <div className="row" style={{ marginTop: 18 }}>
        {step > 0 && (
          <button className="btn secondary" onClick={() => setStep(step - 1)}>
            Zurück
          </button>
        )}
        {step < steps.length - 1 ? (
          <button className="btn grow" onClick={() => setStep(step + 1)}>
            Weiter
          </button>
        ) : (
          <>
            <button className="btn grow" onClick={() => void finish(true)}>
              Stimmtest starten
            </button>
            <button className="btn ghost" onClick={() => void finish(false)}>
              Später
            </button>
          </>
        )}
      </div>
    </div>
  );
}
