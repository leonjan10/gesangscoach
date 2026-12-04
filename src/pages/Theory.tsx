import { useState } from 'react';
import { TopBar } from '../components/ui';
import { playChord, playNote, playSequence, click } from '../audio/synth';
import { INTERVALS, SCALES, midiToName } from '../audio/music';
import { engine } from '../audio/engine';
import { go } from '../app/router';

interface Example {
  label: string;
  play: () => void;
}
interface Topic {
  id: string;
  title: string;
  icon: string;
  text: string[];
  examples: Example[];
  quiz?: 'interval' | 'direction' | 'majorminor';
}

const seq = (m: number[], bpm = 100, beats = 1) => playSequence(m.map((x) => ({ midi: x, beats })), bpm);
const scale = (root: number, steps: number[]) => seq(steps.map((s) => root + s), 120);
const metro = (bpm: number, n = 8) => {
  const t = engine.getContext().currentTime + 0.1;
  for (let i = 0; i < n; i++) click(t + (i * 60) / bpm, i % 4 === 0);
};

const TOPICS: Topic[] = [
  {
    id: 'pitch',
    title: 'Tonhöhe',
    icon: '📶',
    text: [
      'Die Tonhöhe hängt davon ab, wie schnell etwas schwingt – bei dir sind es die Stimmlippen. Schnellere Schwingung = höherer Ton. Der Kammerton A4 schwingt 440-mal pro Sekunde (440 Hz).',
      'Eine Oktave höher bedeutet doppelte Frequenz. Dazwischen liegen 12 Halbtöne. Ein Halbton ist in 100 Cent unterteilt – die App zeigt dir Abweichungen in Cent. ±20–30 Cent hört man kaum, ab ±50 Cent klingt es deutlich schief.',
    ],
    examples: [
      { label: 'A4 (440 Hz)', play: () => playNote(69, 0, 1.2) },
      { label: 'A3 – eine Oktave tiefer', play: () => playNote(57, 0, 1.2) },
      { label: 'Ton + leicht verstimmt', play: () => seq([69, 69.3], 60, 1.5) },
    ],
    quiz: 'direction',
  },
  {
    id: 'notes',
    title: 'Noten & Notennamen',
    icon: '🎼',
    text: [
      'Die Stammtöne heißen C D E F G A H (international: B statt H). Mit # (Kreuz) wird ein Ton einen Halbton erhöht (C → C#), mit b (Be) erniedrigt (E → Eb).',
      'Die Zahl hinter dem Namen ist die Oktave: C4 ist das „mittlere C“ am Klavier. Tiefe Männerstimmen bewegen sich oft um C3, hohe Frauenstimmen um C5.',
    ],
    examples: [
      { label: 'C4 D4 E4 F4 G4 A4 H4 C5', play: () => scale(60, SCALES.major.steps) },
      { label: 'C4 → C#4', play: () => seq([60, 61], 60, 1.5) },
    ],
  },
  {
    id: 'scales',
    title: 'Tonleitern',
    icon: '🪜',
    text: [
      'Eine Tonleiter ist eine Folge von Tönen in einem festen Muster aus Ganz- und Halbtonschritten. Die Dur-Tonleiter: Ganz-Ganz-Halb-Ganz-Ganz-Ganz-Halb.',
      'Die Pentatonik (5 Töne) kommt in Pop und Rap ständig vor – sie klingt fast immer „richtig“ und eignet sich super für eigene Melodien.',
    ],
    examples: [
      { label: 'C-Dur', play: () => scale(60, SCALES.major.steps) },
      { label: 'A-Moll', play: () => scale(57, SCALES.minor.steps) },
      { label: 'C-Dur-Pentatonik', play: () => scale(60, SCALES.pentatonic.steps) },
    ],
  },
  {
    id: 'intervals',
    title: 'Intervalle',
    icon: '↕️',
    text: [
      'Ein Intervall ist der Abstand zwischen zwei Tönen. Merkhilfen mit Liedanfängen helfen: Quarte = „Oh Tannenbaum“, Quinte = „Morgen kommt der Weihnachtsmann“ (Sprung am Anfang), Oktave = „Somewhere over the Rainbow“ („Some-where“).',
      'Wer Intervalle sicher hört und singt, trifft Melodien viel leichter. Übe sie im Quiz unten und in der Übung „Zwei Töne nachsingen“.',
    ],
    examples: INTERVALS.filter((i) => [2, 3, 4, 5, 7, 12].includes(i.semitones)).map((i) => ({ label: i.name, play: () => seq([60, 60 + i.semitones], 70, 1.2) })),
    quiz: 'interval',
  },
  {
    id: 'majorminor',
    title: 'Dur & Moll',
    icon: '🌗',
    text: [
      'Dur klingt meist hell und offen, Moll eher traurig, nachdenklich oder dunkel. Der Unterschied liegt vor allem in der Terz: große Terz (4 Halbtöne) = Dur, kleine Terz (3 Halbtöne) = Moll.',
      'Viele emotionale Pop-Balladen und Deep-Rap-Tracks stehen in Moll.',
    ],
    examples: [
      { label: 'C-Dur-Akkord', play: () => playChord([60, 64, 67]) },
      { label: 'C-Moll-Akkord', play: () => playChord([60, 63, 67]) },
    ],
    quiz: 'majorminor',
  },
  {
    id: 'keys',
    title: 'Tonarten & Transponieren',
    icon: '🔑',
    text: [
      'Die Tonart sagt, auf welchem Grundton ein Stück aufbaut (z. B. G-Dur). Dieselbe Melodie kann in jeder Tonart gesungen werden – sie klingt gleich, nur höher oder tiefer. Das nennt man Transponieren.',
      'Für dich wichtig: Wenn ein Song zu hoch ist, transponiere ihn ein paar Halbtöne nach unten. Der Song-Finder und der Song-Player machen das für dich.',
    ],
    examples: [
      { label: 'Melodie in C', play: () => seq([60, 62, 64, 67, 64], 110) },
      { label: 'Gleiche Melodie in F', play: () => seq([65, 67, 69, 72, 69], 110) },
    ],
  },
  {
    id: 'rhythm',
    title: 'Rhythmus & Takt',
    icon: '🥁',
    text: [
      'Der Puls (Beat) ist der gleichmäßige Herzschlag der Musik, gemessen in BPM (Schläge pro Minute). Die meisten Songs haben 4 Schläge pro Takt.',
      'Rhythmus ist, wie Töne auf diesen Puls verteilt sind – lang, kurz, auf dem Schlag oder dazwischen. Im Rap ist der „Flow“ genau das: Silben rhythmisch präzise auf den Beat setzen.',
    ],
    examples: [
      { label: 'Metronom 80 BPM', play: () => metro(80) },
      { label: 'Metronom 120 BPM', play: () => metro(120) },
    ],
  },
  {
    id: 'melody',
    title: 'Melodie',
    icon: '〰️',
    text: [
      'Eine Melodie ist eine Folge von Tönen mit Rhythmus. Sie bewegt sich in Schritten (benachbarte Töne) oder Sprüngen (größere Intervalle). Schritte sind leichter zu singen.',
      'Tipp beim Lernen eines Songs: Erst die Richtung erkennen (hoch/runter/gleich), dann die genauen Töne. Das Pitch-Diagramm zeigt dir die Form deiner Melodie.',
    ],
    examples: [{ label: 'Schritt-Melodie', play: () => seq([60, 62, 64, 65, 64, 62, 60], 110) }, { label: 'Sprung-Melodie', play: () => seq([60, 67, 64, 72, 67], 90) }],
  },
  {
    id: 'harmony',
    title: 'Harmonien & Akkorde',
    icon: '🎹',
    text: [
      'Ein Akkord sind mehrere gleichzeitig klingende Töne. Die meisten Pop-Songs nutzen nur 3–4 Akkorde, z. B. die berühmte Folge I–V–vi–IV (in C: C – G – Am – F).',
      'Wenn du über Akkorde singst, „passen“ die Töne des Akkords besonders gut – deshalb fühlen sich manche Melodietöne stabiler an als andere.',
    ],
    examples: [
      {
        label: 'C – G – Am – F',
        play: () => {
          const t = engine.getContext().currentTime + 0.1;
          [[48, 60, 64, 67], [43, 59, 62, 67], [45, 57, 60, 64], [41, 57, 60, 65]].forEach((c, i) => playChord(c, t + i * 1.2, 1.1));
        },
      },
    ],
  },
];

export default function Theory({ topic }: { topic?: string }) {
  const t = TOPICS.find((x) => x.id === topic);
  if (!t)
    return (
      <div>
        <TopBar title="Musiktheorie" backTo="more" />
        <p className="muted">Optional – kurze Grundlagen mit Hörbeispielen, die dein Singen unterstützen.</p>
        <div className="list">
          {TOPICS.map((x) => (
            <button key={x.id} className="item" onClick={() => go(`theory/${x.id}`)}>
              <span className="icon">{x.icon}</span>
              <div className="grow title">{x.title}</div>
              {x.quiz && <span className="badge">Quiz</span>}
            </button>
          ))}
        </div>
      </div>
    );
  return (
    <div>
      <TopBar title={t.title} backTo="theory" />
      {t.text.map((p, i) => (
        <p key={i}>{p}</p>
      ))}
      <div className="card">
        <h3>Hörbeispiele</h3>
        <div className="chips">
          {t.examples.map((e) => (
            <button key={e.label} className="chip" onClick={e.play}>
              🔊 {e.label}
            </button>
          ))}
        </div>
      </div>
      {t.quiz && <Quiz kind={t.quiz} />}
    </div>
  );
}

function Quiz({ kind }: { kind: 'interval' | 'direction' | 'majorminor' }) {
  const make = () => {
    const root = 55 + Math.floor(Math.random() * 10);
    if (kind === 'direction') {
      const d = [-3, -2, -1, 1, 2, 3][Math.floor(Math.random() * 6)];
      return { root, value: d > 0 ? 'höher' : 'tiefer', options: ['höher', 'tiefer'], play: () => seq([root, root + d], 70, 1.2) };
    }
    if (kind === 'majorminor') {
      const minor = Math.random() < 0.5;
      return { root, value: minor ? 'Moll' : 'Dur', options: ['Dur', 'Moll'], play: () => playChord([root, root + (minor ? 3 : 4), root + 7]) };
    }
    const pool = [2, 3, 4, 5, 7, 12];
    const s = pool[Math.floor(Math.random() * pool.length)];
    return { root, value: INTERVALS[s].name, options: pool.map((p) => INTERVALS[p].name), play: () => seq([root, root + s], 70, 1.2) };
  };
  const [q, setQ] = useState(make);
  const [answer, setAnswer] = useState<string | null>(null);
  const [score, setScore] = useState({ ok: 0, n: 0 });
  return (
    <div className="card hero">
      <h3>Hör-Quiz</h3>
      <p className="small muted">
        {kind === 'direction' ? 'Ist der zweite Ton höher oder tiefer?' : kind === 'majorminor' ? 'Dur oder Moll?' : 'Welches Intervall hörst du?'} · Richtig: {score.ok}/{score.n}
      </p>
      <button className="btn secondary block" onClick={q.play}>
        🔊 Abspielen
      </button>
      <div className="chips" style={{ marginTop: 10 }}>
        {q.options.map((o) => (
          <button
            key={o}
            className={`chip ${answer && o === q.value ? 'on' : ''}`}
            disabled={!!answer}
            onClick={() => {
              setAnswer(o);
              setScore((s) => ({ ok: s.ok + (o === q.value ? 1 : 0), n: s.n + 1 }));
            }}
          >
            {o}
          </button>
        ))}
      </div>
      {answer && (
        <div style={{ marginTop: 10 }}>
          <b className={answer === q.value ? 'good' : 'badc'}>{answer === q.value ? '✓ Richtig!' : `✗ Es war: ${q.value}`}</b>{' '}
          <span className="small muted">(Grundton {midiToName(q.root)})</span>
          <button
            className="btn small block"
            style={{ marginTop: 8 }}
            onClick={() => {
              const n = make();
              setQ(n);
              setAnswer(null);
              n.play();
            }}
          >
            Nächste Frage
          </button>
        </div>
      )}
    </div>
  );
}
