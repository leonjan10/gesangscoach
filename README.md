# Gesangscoach 🎤

Persönliche, KI-freie (regelbasierte) Gesangstrainings-App mit Live-Tonhöhenanalyse.
Läuft als **Progressive Web App** im Browser – optimiert für **Chrome auf Android**, nutzbar am PC.
**Alle Daten bleiben lokal auf dem Gerät.** Keine Registrierung, kein Server, keine laufenden Kosten.

---

## Inhalt

1. [Funktionen](#1-funktionen)
2. [Am PC ausführen](#2-am-pc-ausführen)
3. [Auf dem Android-Smartphone installieren](#3-auf-dem-android-smartphone-installieren)
4. [Backup & Wiederherstellung](#4-backup--wiederherstellung)
5. [Architektur & Technologie-Entscheidungen](#5-architektur--technologie-entscheidungen)
6. [Projektstruktur](#6-projektstruktur)
7. [Teststatus](#7-teststatus)
8. [Bekannte Einschränkungen](#8-bekannte-einschränkungen)
9. [Die App erweitern](#9-die-app-erweitern)

---

## 1. Funktionen

| Bereich | Was es kann |
|---|---|
| **Live-Pitch-Analyse** | YIN-Tonhöhenerkennung (~40×/s), Notenname + Cent-Abweichung, scrollendes Diagramm mit Zielton-Balken und Toleranzband, Farbcodierung (grün/orange/rot), ehrliche Meldung bei unsicherer Erkennung („kein Ton“ / „nicht eindeutig“). |
| **Stimmtest** (~22 min) | 13 Teile: Mittellage, tiefster/höchster Ton (gleiten, nur *gehaltene* Töne zählen), bequemer Bereich (Ton-für-Ton mit deiner Bewertung „leicht/geht/anstrengend“), Töne nachsingen, Halten, Intervalle, Melodien, Atem, Beweglichkeit, Rhythmus, Dynamik, Selbsteinschätzung. Jeder Teil überspringbar, Abbruch jederzeit. Ergebnis: Niveau, Stärken, Schwächen, Stimmlage (Schätzung), Umfang-Grafik, passende Übungen, 4-Wochen-Plan, Vergleich mit dem letzten Test. |
| **Stimmprofil** | Umfang (bequem vs. gerade erreichbar), Stimmlage mit Sicherheitsangabe, mögliche Registerwechsel, 9 Fähigkeitswerte mit Kennzeichnung *gemessen* / *geschätzt* / *subjektiv*, Ziele, Test-Historie. Wird durch jede Übung fortgeschrieben. |
| **Freies Training** | Frei singen, Ton finden & halten (Klaviatur, bequemer Bereich markiert), Glissandi, Aufwärmen, eigene Melodie; Sitzungs-Umfang und Haltedauer live; Aufnahme. |
| **Geführte Übungen** | 15 Übungen (Summen, Einzelton, Intervalle, Fünfton-/Oktav-Tonleiter, Dreiklang, Melodie-Echo, Zufallsmelodien, Halten, An-/Abschwellen, Sirene, Läufe, Sprünge, Rhythmus, frei). Je 1–5 Stufen, automatische Stufenanpassung, Tonart wählbar, Tempo, Transposition, „Neue Variante“. Ablauf: anhören → einzählen → singen → Ton-für-Ton-Feedback (getroffen / zu hoch / zu tief / instabil / Oktave verschoben / daneben). |
| **Begleiter** | Klavier-, Sinus- und Synth-Klang per Web Audio (offline), Metronom, Tonleitern, Intervalle, Akkorde. |
| **Trainingssystem** | Tägliche Empfehlungen aus Profil, Schwächen, Verlauf und Zielen; Einheiten 10/20/30 min oder selbst zusammengestellt; überspringen / „später“ – nichts verschwindet; keine Streaks, keine Strafen; Stimmgefühl nach der Einheit → Schonungs-/Pausenhinweise. |
| **Aufnahmen** | Aufnehmen, abspielen, nach Übung filtern, umbenennen, Übung zuordnen, einzeln/mehrere/alle löschen, **Vergleich zweier Aufnahmen** (beide anhören + Tonhöhenkurven übereinander + Messwerte), Export als WAV oder Original (WebM/Opus). |
| **Songs** | Eigene Audiodateien importieren, A–B-Schleife, Abschnitte speichern, Tempo (Tonhöhe bleibt), **Transponieren in Echtzeit** (Tempo bleibt), Mitsingen mit Live-Analyse, Aufnahme, Gesangslinien-Analyse (für einstimmiges Audio), Referenzmelodie eingeben und nachsingen mit Bewertung. |
| **Song-Finder** | Lokaler Katalog (~55 Songs: emotionaler Pop, Ed Sheeran, Calum Scott, Deutschpop, russischer Deep/Melodic Rap …) + eigene Songs. Kombiniert Geschmack (Künstler, ähnliche Künstler, Stile, 👍/👎) und Stimme (bester Transpositionsvorschlag inkl. Oktave). Kategorien: *passt gut / mit Übung machbar / trainiert Schwächen / langfristiges Ziel*, jeweils mit Begründung. „Neue Künstler entdecken“. |
| **Fortschritt** | Fähigkeit im Wochenverlauf, Übungsminuten, Umfang je Stimmtest, Übungen Anfang vs. zuletzt. |
| **Musiktheorie** | 9 Themen mit Hörbeispielen (Tonhöhe, Noten, Tonleitern, Intervalle, Dur/Moll, Tonarten, Rhythmus, Melodie, Harmonien) + Hör-Quiz. |
| **Daten** | Backup (alles / nur Daten / nur Aufnahmen) als ZIP, Wiederherstellen (ersetzen oder zusammenführen), verständliche Fehlermeldungen, getrennt löschbar: Aufnahmen, Analysen, Verlauf, Songs, kompletter Reset. |
| **Stimmgesundheit** | Roter „✋ Schmerz / heiser“-Knopf bei allen Sing-Seiten, keine Extremtöne erzwungen (Übungen bleiben im bequemen Bereich ±2), Pausenhinweis nach Schmerz/Heiserkeit/>45 min, keine Diagnosen. |

---

## 2. Am PC ausführen

Voraussetzung: **Node.js LTS** (ist installiert; sonst `winget install OpenJS.NodeJS.LTS`).

```powershell
cd D:\Claude\gesangscoach
npm install
npm run dev
```

Dann im Browser **http://localhost:5173** öffnen. `localhost` gilt als sicherer Kontext → Mikrofon funktioniert.

Weitere Befehle:

| Befehl | Zweck |
|---|---|
| `npm test` | Unit-Tests (Tonhöhenerkennung, Bewertung, Coach, Song-Finder, Backup) |
| `npm run build` | Produktions-Build nach `dist/` (inkl. Service Worker) |
| `npm run preview` | Produktions-Build lokal testen (http://localhost:4173) |
| `node scripts/make-icons.mjs` | App-Icons neu erzeugen |

**Testmodus ohne Mikrofon:** `http://localhost:5173/?testsignal=1` analysiert ein synthetisches Signal statt des Mikrofons.
`?testsignal=follow` simuliert einen „virtuellen Sänger“, der jeden gespielten Ton 120 ms verspätet und 8 Cent zu hoch nachsingt – damit lässt sich die Bewertung Ende-zu-Ende prüfen.

---

## 3. Auf dem Android-Smartphone installieren

Mikrofon und App-Installation verlangen in Chrome **HTTPS**. Die App ist eine reine statische Website – sie kann kostenlos gehostet werden. **Deine Trainingsdaten werden dabei nie hochgeladen**; der Server liefert nur die App-Dateien aus, alles andere bleibt in IndexedDB auf dem Handy.

### Empfohlen: GitHub Pages (kostenlos, dauerhaft)

1. Kostenloses Konto auf github.com anlegen.
2. Neues Repository anlegen (z. B. `gesangscoach`, darf privat sein – Pages für private Repos erfordert allerdings ein kostenpflichtiges GitHub-Abo; **öffentlich ist kostenlos**. Der Code enthält keine persönlichen Daten).
3. Projekt hochladen:
   ```powershell
   cd D:\Claude\gesangscoach
   git init
   git add .
   git commit -m "Gesangscoach"
   git branch -M main
   git remote add origin https://github.com/DEIN-NAME/gesangscoach.git
   git push -u origin main
   ```
4. Auf GitHub: **Settings → Pages → Source: „GitHub Actions“**. Der mitgelieferte Workflow `.github/workflows/deploy.yml` testet, baut und veröffentlicht automatisch bei jedem Push.
5. Nach 1–2 Minuten ist die App unter `https://DEIN-NAME.github.io/gesangscoach/` erreichbar.

### Auf dem Handy installieren

1. Die HTTPS-Adresse in **Chrome** öffnen.
2. Menü **⋮ → „App installieren“** (oder „Zum Startbildschirm hinzufügen“).
3. Beim ersten Training Mikrofon **zulassen**.
4. Die App startet jetzt vom Startbildschirm im Vollbild und funktioniert auch **offline**.

Updates: Nach einem neuen Push lädt die App die neue Version automatisch beim nächsten Start (Daten bleiben erhalten).

### Alternative für die Entwicklung: USB-Weiterleitung (ohne Hosting)

1. Am Handy *Entwickleroptionen → USB-Debugging* aktivieren, per USB verbinden.
2. Am PC `npm run dev`, dann in Chrome am PC `chrome://inspect/#devices` → **Port forwarding**: `5173` → `localhost:5173`.
3. Am Handy in Chrome `http://localhost:5173` öffnen – gilt als sicher, Mikrofon funktioniert.

> Hinweis: Daten liegen pro Adresse getrennt. Was du unter `localhost` übst, ist nicht automatisch in der GitHub-Pages-Version – nutze dafür Backup/Wiederherstellen.

---

## 4. Backup & Wiederherstellung

**Einstellungen → Backup & Wiederherstellung**

| Knopf | Inhalt |
|---|---|
| Vollständiges Backup | Profil, Tests, Übungsergebnisse, Einheiten, Später-Liste, Einstellungen, Geschmack, Songs (inkl. Audio), Aufnahmen (inkl. Audio) |
| Nur Trainingsdaten | alles außer Audiodateien (klein) |
| Nur Aufnahmen | Aufnahmen inkl. Metadaten |

Die ZIP-Datei landet im Download-Ordner des Handys. Von dort per USB, Google Drive, E-Mail an dich selbst o. Ä. auf den PC kopieren.

**Wiederherstellen:** ZIP-Datei auswählen, dann
- **Zusammenführen** – behält bei doppelten Einträgen den neueren (sicher, z. B. PC ↔ Handy),
- **Alles ersetzen** – löscht die aktuellen Daten und spielt das Backup ein.

Ungültige, fremde, beschädigte, unvollständige oder zu neue Backups werden mit einer verständlichen Meldung abgelehnt; es wird dann nichts verändert.

Das Dashboard erinnert dich, wenn das letzte Backup älter als 14 Tage ist.

---

## 5. Architektur & Technologie-Entscheidungen

| Entscheidung | Begründung |
|---|---|
| **React 18 + TypeScript + Vite** | Verbreitet, gut wartbar, schneller Build; TypeScript fängt Fehler im Datenmodell früh ab. |
| **PWA via `vite-plugin-pwa` (Workbox)** | Installierbar, offline-fähig, kein App-Store, keine Kosten. |
| **Hash-Router (eigene ~20 Zeilen)** | Funktioniert auf jedem statischen Host und offline ohne Server-Rewrites. |
| **IndexedDB via `idb`** | Einziger Browser-Speicher, der große Audio-Blobs zuverlässig hält. Audio liegt in eigenen Stores, damit Listen schnell laden. `navigator.storage.persist()` wird angefragt, damit Android die Daten nicht verdrängt. |
| **Eigene YIN-Implementierung** statt Bibliothek/ML-Modell | Kein Modell-Download, offline, ~1–2 ms pro Frame, robust gegen Oktavfehler. Dazu: Lautstärke-Schwelle, Klarheits-Schwelle, Medianfilter, Oktavsprung-Unterdrückung (kurz) / -Akzeptanz (anhaltend), Hochpass 55 Hz. Browser-Sprachfilter (Echo-/Rauschunterdrückung, Auto-Gain) werden **abgeschaltet**, weil sie gesungene Töne verfälschen. |
| **Analyse per `AnalyserNode` + 25-ms-Takt** | Einfach, stabil auf Android; Latenz der Anzeige ≈ 40–70 ms. |
| **Zeitausrichtung** über `getOutputTimestamp()` + automatische Versatzsuche (−0,25…+0,6 s) | Gleicht Reaktionszeit und Audio-Latenz (auch Bluetooth teilweise) aus. |
| **Web-Audio-Synthese** (additives Klavier, Sinus, Synth) | Keine Samples → offline, winzig, frei von Lizenzen. |
| **Echtzeit-Pitch-Shifter** (zwei modulierte Delay-Lines) | Transponieren ohne Tempoänderung, rein im Browser. |
| **MediaRecorder (WebM/Opus)** + eigener WAV-Encoder | Kompakte Aufnahmen; WAV-Export ohne Zusatzbibliothek. MP3 bewusst **nicht**: bräuchte einen ~150-KB-Encoder; WAV/Opus decken den Bedarf. |
| **`fflate`** für ZIP-Backups | Klein (≈8 KB), schnell, rein lokal. |
| **Regelbasierter Coach & Song-Finder** | Transparent, nachvollziehbar, kostenlos. Keine KI-API nötig. |
| **Sync-fähiges Datenmodell** | Jeder Datensatz hat `id` (UUID) und `updatedAt`. Die Backup-Funktion „Zusammenführen“ ist bereits ein „last write wins“-Sync; ein späterer Cloud-Sync kann dieselbe Logik nutzen. |

### Datenfluss

```
Mikrofon ─▶ getUserMedia (ohne Sprachfilter) ─▶ Hochpass ─▶ AnalyserNode
   └▶ alle 25 ms: YIN ─▶ PitchSmoother ─▶ PitchFrame {t, midi, freq, clarity, dB}
            ├▶ PitchChart (Canvas, requestAnimationFrame)
            ├▶ PitchReadout (Note, Cent)
            ├▶ TaskRunner ─▶ scoring.ts ─▶ TaskResult ─▶ persist.ts ─▶ IndexedDB
            └▶ VoiceRecorder (MediaRecorder + Tonhöhenspur alle 50 ms)
```

---

## 6. Projektstruktur

```
gesangscoach/
├─ index.html                  Einstieg
├─ vite.config.ts              Build, PWA-Manifest, Tests
├─ public/                     Icons
├─ scripts/make-icons.mjs      Icon-Generator (ohne Abhängigkeiten)
├─ .github/workflows/deploy.yml  automatisches Hosting auf GitHub Pages
└─ src/
   ├─ main.tsx, App.tsx        Start, Navigation, Routing
   ├─ styles.css               Design (Dark/Light, Mobile First)
   ├─ app/                     Router, globaler Zustand, Hooks (Mikrofon, Wake Lock, Hintergrund)
   ├─ audio/
   │  ├─ pitch.ts              YIN + Glättung            (getestet)
   │  ├─ music.ts              Noten/Frequenz/Cent/Skalen (getestet)
   │  ├─ engine.ts             AudioContext, Mikrofon, Analyse-Schleife, Testsignal
   │  ├─ synth.ts              Instrumente, Metronom, Sequenzen
   │  ├─ recorder.ts           Aufnahme, Spur-Auswertung, WAV, Datei-Analyse
   │  ├─ pitchShifter.ts       Transponieren in Echtzeit
   │  └─ timing.ts             AudioContext-Zeit ↔ performance.now
   ├─ training/
   │  ├─ exercises.ts          Übungsbibliothek (Generatoren je Stufe)
   │  ├─ scoring.ts            Bewertung: Melodie, Halten, Gleiten, Rhythmus, Dynamik (getestet)
   │  ├─ coach.ts              Stufen, Profil-Update, Empfehlungen, Einheiten (getestet)
   │  ├─ voiceAnalysis.ts      Stimmtest-Auswertung, Stimmlage, Wochenplan (getestet)
   │  └─ persist.ts            Ergebnisse/Aufnahmen speichern
   ├─ songs/
   │  ├─ catalog.ts            Startkatalog + Künstler-Ähnlichkeiten
   │  └─ finder.ts             Empfehlungslogik (getestet)
   ├─ data/
   │  ├─ types.ts              Datenmodell
   │  ├─ db.ts                 IndexedDB-Zugriff
   │  └─ backup.ts             ZIP-Backup/Restore (getestet)
   ├─ components/              PitchChart, PitchReadout, TaskRunner, FreeCapture, TestResultView, UI-Bausteine
   └─ pages/                   Dashboard, Onboarding, VoiceTest, Profile, FreeTraining, Exercises,
                               ExercisePage, SessionPage, Songs, SongDetail, Finder, Recordings,
                               Progress, Theory, Settings, More, Help
```

---

## 7. Teststatus

Stand der Prüfung am 04.12.2026. **Automatisch** = Unit-Tests (`npm test`, 50 Tests, alle grün).
**Browser** = in Chrome (Desktop-Engine, Handy-Ansicht 375×812) mit synthetischem Testsignal durchgespielt.
**Nicht geprüft** = konnte ich ohne echtes Android-Gerät/echte Stimme nicht testen.

| Funktion | Status | Test | Bekannte Einschränkungen |
|---|---|---|---|
| Tonhöhenerkennung (YIN) | ✅ vollständig | Automatisch: 8 Frequenzen 82–880 Hz < 5 Cent, schwacher Grundton, Rauschen, Stille. Browser: Testsignal korrekt erkannt | Oberhalb ~C#6 (1100 Hz) bewusst keine Erkennung |
| Live-Diagramm & Anzeige | ✅ vollständig | Browser: Zielbalken, Kurve, Farben, „tiefer/höher“-Hinweis | – |
| Bewertung Melodie/Intervalle/Tonleiter | ✅ vollständig | Automatisch (8 Fälle) + Browser E2E: virtueller Sänger (+8 ct, 120 ms spät) → gemessen +1…+13 ct, 99/100 | – |
| Halten, Gleiten, Rhythmus, Dynamik | ✅ Logik vollständig | Automatisch; Browser: Abläufe laufen durch, „nichts gesungen“ wird erkannt und nicht gewertet | Mit echter Stimme **nicht geprüft**; Dynamik auf Handy-Mikro nur grob |
| Stimmtest | ✅ vollständig | Browser: alle 13 Teile durchlaufen/übersprungen, Auswertung + Speicherung | Mit echter Stimme **nicht geprüft** |
| Stimmprofil, Coach, Empfehlungen, Stufen | ✅ vollständig | Automatisch (Stufen hoch/runter, Später-Liste, Schmerz → Pause, Einheitsdauer, Übungen im bequemen Bereich) | – |
| Freies Training | ✅ vollständig | Browser: Aufnahme gespeichert | – |
| Aufnahmen (Aufnehmen, Abspielen, Spulen, WAV) | ✅ vollständig | Browser: Aufnahme 64 KB WebM, Dauer korrekt (Chrome-Infinity-Fix), WAV 349 KB | MP3-Export nicht umgesetzt (WAV + Original stattdessen) |
| Aufnahmen vergleichen | ✅ vollständig | Browser: zwei Aufnahmen gewählt, beide Player + überlagerte Kurven + Messwert-Tabelle | – |
| Songs: Import, Wiedergabe, Transponieren, Analyse | ✅ vollständig | Browser: Wiedergabe, +3 Halbtöne, Analyse einer einstimmigen Datei (A3–E4 korrekt) | Melodie-Extraktion aus fertig gemischten Songs nicht zuverlässig möglich (siehe 8) |
| Song-Finder | ✅ vollständig | Automatisch (7 Tests) + Browser | Umfänge im Katalog geschätzt; keine Chartdaten |
| Musiktheorie + Quiz | ✅ vollständig | Browser: Seiten rendern | – |
| Backup/Restore | ✅ vollständig | Automatisch (7 Tests inkl. beschädigt/fremd/zu neu/unvollständig) + Browser: echtes IndexedDB-Roundtrip inkl. Audio | – |
| Löschfunktionen | ✅ vollständig | Browser: einzelne Aufnahme gelöscht (Eintrag + Audio entfernt); Leeren aller Bereiche über Backup-Tests. Die Reset-Knöpfe in den Einstellungen nutzen dieselbe Funktion, wurden aber nicht einzeln angeklickt | – |
| PWA / Offline | ✅ vollständig | Browser (Produktions-Build): Service Worker aktiv, Manifest installierbar, App lädt bei gestopptem Server | Installation auf Android **nicht geprüft** |
| Mikrofon-Berechtigung verweigert | 🟡 teilweise | Fehlertexte implementiert, im Testmodus nicht auslösbar | **Nicht geprüft** auf Android |
| Hintergrund / Bildschirm gesperrt | 🟡 teilweise | Pausieren + Hinweis + Wiederaufnahme implementiert | **Nicht geprüft** auf Android |
| Verschiedene Bildschirmgrößen | ✅ | 375 px (Handy) und Desktop, kein horizontales Scrollen auf allen 19 Seiten | – |

**Bitte auf deinem Handy prüfen** (das kann ich nicht für dich tun): Mikrofon erlauben/verweigern, echte Stimme im Stimmtest, Bluetooth- vs. Kabelkopfhörer, App-Wechsel während des Singens, Installation.

---

## 8. Bekannte Einschränkungen

- **Messgrenzen:** Klangfarbe, Technik, Ausdruck und Stimmgesundheit sind mit einem Handy-Mikrofon nicht zuverlässig messbar. Die App fragt diese Punkte als *Selbsteinschätzung* ab und kennzeichnet sie so. Die Stimmlage ist immer eine Schätzung.
- **Lautstärke** misst Android nur relativ (Mikrofon-Hardware filtert/regelt) – Dynamikwerte sind grob.
- **Melodie aus Songs:** Aus fertig gemischten Songs (Gesang + Instrumente) kann ohne große ML-Modelle keine zuverlässige Gesangslinie extrahiert werden. Alternative in der App: einstimmiges Material analysieren (A-cappella, Vocal-Stems, eigene Aufnahme) oder die Melodie als Noten eingeben und damit üben.
- **Song-Finder:** Der Katalog ist ein fester Startbestand mit **geschätzten** Umfängen und ohne Popularitätsdaten. Eigene Songs mit eingetragenem Umfang werden genau berücksichtigt. Optionale Erweiterung: kostenlose Metadaten-APIs (z. B. MusicBrainz, Last.fm mit eigenem kostenlosen API-Schlüssel) – nicht eingebaut, um ohne Konten und Netzwerk auszukommen.
- **Transponieren** von Songs klingt bei großen Verschiebungen (> ±4 Halbtöne) etwas „schwebend“.
- **Bluetooth-Kopfhörer** haben 150–300 ms Verzögerung; die automatische Versatzsuche gleicht bis +0,6 s aus, Kabel sind trotzdem besser.
- **Hintergrund:** Android stoppt Mikrofonzugriff im Hintergrund/bei gesperrtem Bildschirm. Die App pausiert, zeigt das an und setzt fort. Während des Singens hält sie den Bildschirm an (Wake Lock, abschaltbar).
- **Speicher:** Daten sind an Browser + Adresse gebunden. Browserdaten löschen = Daten weg → Backups machen.
- **MP3-Export:** nicht enthalten (WAV und Original-WebM/Opus stattdessen).

---

## 9. Die App erweitern

- **Neue Übung:** In `src/training/exercises.ts` ein Objekt zu `EXERCISES` hinzufügen (`id`, `title`, `category`, `kind`, `skills`, `howTo`, `maxLevel`, `generate(level, range)`). Erscheint automatisch in Bibliothek, Empfehlungen und Einheiten. Mit `kind: 'melody' | 'sustain' | 'glide' | 'rhythm' | 'dynamics'` wird der passende Ablauf und die Bewertung genutzt.
- **Neue Fähigkeit:** `SkillKey` + `SKILL_LABELS` in `src/data/types.ts`, Zuordnung zu Übungen in `voiceAnalysis.ts` (`SKILL_EXERCISES`).
- **Songs im Katalog:** Zeile in `ROWS` in `src/songs/catalog.ts`, ggf. Künstler in `ARTISTS` mit `similar`-Liste.
- **Theorie-Thema:** Eintrag in `TOPICS` in `src/pages/Theory.tsx`.
- **Neue Seite:** Komponente in `src/pages/`, Route im `switch` in `src/App.tsx`, Link in `More.tsx` oder der Navigation.
- **Datenbank-Änderung:** `DB_VERSION` in `src/data/db.ts` erhöhen und im `upgrade`-Callback migrieren; `BACKUP_VERSION` erhöhen, wenn sich das Backup-Format ändert.
- **Synchronisierung PC ↔ Handy:** Grundlage ist vorhanden (`id` + `updatedAt` je Datensatz, Merge-Logik in `backup.ts`). Ein späterer Sync könnte z. B. das Backup-ZIP in einen selbst gewählten Cloud-Ordner legen oder einen kleinen eigenen Server mit derselben Merge-Regel nutzen.
- **Qualität sichern:** Pure Logik gehört in `audio/`, `training/`, `songs/`, `data/` und bekommt einen `*.test.ts`. `npm test` vor jedem Push (der GitHub-Workflow erzwingt das).
