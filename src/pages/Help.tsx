import { TopBar } from '../components/ui';

export default function Help() {
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches;
  return (
    <div>
      <TopBar title="Hilfe" backTo="more" />
      <div className="card">
        <h3>📱 Als App auf Android installieren</h3>
        {standalone ? (
          <p className="good">Die App läuft bereits als installierte App. 👍</p>
        ) : (
          <ol style={{ paddingLeft: 20, margin: 0 }}>
            <li>Diese Seite in <b>Chrome</b> über die <b>https://</b>-Adresse öffnen.</li>
            <li>Menü ⋮ oben rechts → <b>„App installieren“</b> bzw. „Zum Startbildschirm hinzufügen“.</li>
            <li>Danach startet der Gesangscoach über das Symbol wie eine normale App – auch offline.</li>
          </ol>
        )}
        <p className="small muted" style={{ marginTop: 8 }}>
          Mikrofon und Installation funktionieren nur über HTTPS (oder localhost). Verbindung gerade: {window.isSecureContext ? '✓ sicher' : '✗ unsicher'}.
        </p>
      </div>

      <div className="card">
        <h3>🎤 Gute Messwerte bekommen</h3>
        <ul style={{ paddingLeft: 18, margin: 0 }}>
          <li>Ruhiger Raum, Handy 20–40 cm vor dem Mund.</li>
          <li>Bei Übungen mit Begleitung und beim Mitsingen von Songs: Kopfhörer (kabelgebunden ist am latenzärmsten, Bluetooth verzögert hörbar).</li>
          <li>Auf Vokalen singen („a“, „u“, „o“) – Konsonanten und Hauchen haben keine klare Tonhöhe.</li>
          <li>Wenn keine Tonhöhe erscheint: Empfindlichkeit in den Einstellungen erhöhen.</li>
        </ul>
      </div>

      <div className="card">
        <h3>🔒 Datenschutz</h3>
        <p className="small">Alles wird nur in diesem Browser auf diesem Gerät gespeichert (IndexedDB). Es gibt keinen Server, kein Konto, keine Übertragung von Aufnahmen. Wenn du Browserdaten für diese Seite löschst oder die App deinstallierst, sind die Daten weg – mach deshalb regelmäßig ein Backup (Einstellungen → Backup) und speichere die ZIP-Datei z. B. auf deinem PC.</p>
      </div>

      <div className="card">
        <h3>⚠ Was die App kann – und was nicht</h3>
        <ul className="small" style={{ paddingLeft: 18, margin: 0 }}>
          <li><b>Gut messbar:</b> Tonhöhe (Genauigkeit einige Cent), Stabilität, Umfang, Haltedauer, Timing von Einsätzen.</li>
          <li><b>Nur grob:</b> Lautstärke/Dynamik (Handy-Mikrofone regeln und filtern), Registerübergänge (erkannt nur als Sprung im Tonverlauf).</li>
          <li><b>Nicht messbar:</b> Klangfarbe, Gesangstechnik, Ausdruck, Stimmgesundheit – dafür gibt es die Selbsteinschätzung. Die Stimmlage ist immer eine Schätzung.</li>
          <li><b>Song-Melodien</b> können nur aus einstimmigem Audio (A-cappella, eigene Aufnahmen) zuverlässig erkannt werden, nicht aus fertig gemischten Songs.</li>
          <li><b>Song-Finder:</b> eingebauter Katalog mit geschätzten Umfängen, keine Live-Charts.</li>
          <li>Android pausiert das Mikrofon, wenn die App in den Hintergrund geht oder der Bildschirm gesperrt wird. Die App zeigt das an und setzt beim Zurückkehren fort.</li>
        </ul>
      </div>

      <div className="card">
        <h3>❤ Stimmgesundheit</h3>
        <p className="small">Kurz und regelmäßig (10–20 Minuten) ist besser als selten und lange. Vorher aufwärmen, viel Wasser trinken. Bei Schmerzen, Heiserkeit oder Enge sofort aufhören. Hält Heiserkeit länger als zwei Wochen an, gehört das in ärztliche Hände (HNO/Phoniatrie). Die App stellt keine Diagnosen.</p>
      </div>
    </div>
  );
}
