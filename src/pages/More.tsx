import { TopBar } from '../components/ui';

const ITEMS = [
  ['#/profile', '🧬', 'Stimmprofil', 'Umfang, Stimmlage, Fähigkeiten, Tests'],
  ['#/progress', '📈', 'Fortschritt', 'Entwicklung über die Zeit'],
  ['#/finder', '🔎', 'Song-Finder', 'Songs, die zu dir passen'],
  ['#/theory', '📚', 'Musiktheorie', 'Optional: Grundlagen mit Hörbeispielen'],
  ['#/settings', '⚙', 'Einstellungen', 'Klang, Analyse, Backup, Daten löschen'],
  ['#/help', '❓', 'Hilfe & Installation', 'Handy-Installation, Tipps, Grenzen der App'],
];

export default function More() {
  return (
    <div>
      <TopBar title="Mehr" />
      <div className="list">
        {ITEMS.map(([href, icon, title, sub]) => (
          <a key={href} className="item" href={href}>
            <span className="icon">{icon}</span>
            <div className="grow">
              <div className="title">{title}</div>
              <div className="small muted">{sub}</div>
            </div>
          </a>
        ))}
      </div>
      <p className="small muted center" style={{ marginTop: 24 }}>
        Gesangscoach 1.0 · alle Daten lokal auf diesem Gerät
      </p>
    </div>
  );
}
