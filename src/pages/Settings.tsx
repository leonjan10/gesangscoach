import { useEffect, useState } from 'react';
import { useApp } from '../app/state';
import { TopBar, Modal, formatDate } from '../components/ui';
import { playNote } from '../audio/synth';
import { clearStores, ALL_STORES, emptyProfile, loadProfile, saveProfile, storageEstimate } from '../data/db';
import { backupFilename, createBackup, downloadBlob, restoreBackup, BackupError, type BackupKind } from '../data/backup';
import { go } from '../app/router';
import type { Settings as S } from '../data/types';

export default function Settings() {
  const { settings, updateSettings, toast } = useApp();
  const [usage, setUsage] = useState<{ usage: number; quota: number } | null>(null);
  const [busy, setBusy] = useState('');
  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [restoreErr, setRestoreErr] = useState('');

  useEffect(() => {
    void storageEstimate().then(setUsage);
  }, [busy]);

  const set = <K extends keyof S>(k: K, v: S[K]) => void updateSettings({ [k]: v } as Partial<S>);

  async function doBackup(kind: BackupKind) {
    setBusy('backup');
    try {
      const blob = await createBackup(kind);
      downloadBlob(blob, backupFilename(kind));
      if (kind === 'full') await updateSettings({ lastBackupAt: Date.now() });
      toast(`Backup erstellt (${(blob.size / 1024 / 1024).toFixed(1)} MB) – liegt in deinen Downloads`);
    } catch (e) {
      toast('Backup fehlgeschlagen: ' + (e as Error).message);
    }
    setBusy('');
  }

  async function doRestore(mode: 'replace' | 'merge') {
    if (!restoreFile) return;
    if (mode === 'replace' && !confirm('Alle aktuellen Daten auf diesem Gerät werden durch das Backup ersetzt. Fortfahren?')) return;
    setBusy('restore');
    setRestoreErr('');
    try {
      const r = await restoreBackup(restoreFile, mode);
      toast(`Wiederhergestellt: ${r.written} Einträge (Backup vom ${formatDate(r.manifest.createdAt, true)})`);
      setRestoreFile(null);
    } catch (e) {
      setRestoreErr(e instanceof BackupError ? e.message : 'Unerwarteter Fehler beim Wiederherstellen: ' + (e as Error).message);
    }
    setBusy('');
  }

  async function reset(what: 'recordings' | 'analysis' | 'history' | 'songs' | 'all') {
    const texts = {
      recordings: 'Alle Aufnahmen endgültig löschen?',
      analysis: 'Stimmprofil (Umfang, Stimmlage, Fähigkeitswerte) und alle Stimmtest-Ergebnisse zurücksetzen? Trainingsverlauf und Aufnahmen bleiben.',
      history: 'Gesamten Trainingsverlauf (Übungsergebnisse, Einheiten, „Später“-Liste) löschen? Profil und Aufnahmen bleiben.',
      songs: 'Alle eigenen Songs inkl. Audiodateien und Song-Finder-Bewertungen löschen?',
      all: 'ALLES löschen und die App auf Werkseinstellungen zurücksetzen? Das kann nicht rückgängig gemacht werden. Tipp: vorher ein Backup machen.',
    };
    if (!confirm(texts[what])) return;
    if (what === 'all' && !confirm('Wirklich alles löschen?')) return;
    if (what === 'recordings') await clearStores(['recordings', 'recordingBlobs']);
    if (what === 'analysis') {
      const p = await loadProfile();
      await clearStores(['voiceTests']);
      await saveProfile({ ...emptyProfile(), goals: p.goals, voiceCategory: p.voiceCategory });
    }
    if (what === 'history') await clearStores(['exerciseResults', 'sessions', 'queue']);
    if (what === 'songs') await clearStores(['songs', 'songAudio', 'songFeedback']);
    if (what === 'all') {
      await clearStores(ALL_STORES);
      localStorage.clear();
      window.dispatchEvent(new Event('coach-data-restored'));
      go('onboarding');
    }
    window.dispatchEvent(new Event('coach-data-restored'));
    toast('Erledigt');
  }

  return (
    <div>
      <TopBar title="Einstellungen" backTo="more" />

      <div className="card">
        <h3>Allgemein</h3>
        <label className="field">
          <span>Name</span>
          <input value={settings.name} onChange={(e) => set('name', e.target.value)} />
        </label>
        <label className="field">
          <span>Stimmkategorie (nur für Benennung & Startbereich)</span>
          <select value={settings.voiceCategory} onChange={(e) => {
            const v = e.target.value as S['voiceCategory'];
            set('voiceCategory', v);
            void loadProfile().then((p) => saveProfile({ ...p, voiceCategory: v }));
          }}>
            <option value="tief">eher tief</option>
            <option value="hoch">eher hoch</option>
            <option value="unbekannt">weiß ich nicht</option>
          </select>
        </label>
        <label className="row" style={{ marginBottom: 10 }}>
          <input type="checkbox" checked={settings.germanNoteNames} onChange={(e) => set('germanNoteNames', e.target.checked)} /> Deutsche Notennamen (H statt B)
        </label>
        <label className="row">
          <input type="checkbox" checked={settings.keepScreenOn} onChange={(e) => set('keepScreenOn', e.target.checked)} /> Bildschirm beim Singen anlassen
        </label>
      </div>

      <div className="card">
        <h3>Klang & Analyse</h3>
        <label className="field">
          <span>Begleitinstrument</span>
          <div className="row">
            <select className="grow" style={{ width: 'auto' }} value={settings.instrument} onChange={(e) => set('instrument', e.target.value as S['instrument'])}>
              <option value="piano">Klavier</option>
              <option value="soft">Weicher Ton (Sinus)</option>
              <option value="synth">Synthesizer (gehalten)</option>
            </select>
            <button className="btn small secondary" onClick={() => playNote(60, 0, 1)}>
              🔊 Test
            </button>
          </div>
        </label>
        <label className="field">
          <span>Lautstärke der Begleitung: {Math.round(settings.volume * 100)} %</span>
          <input type="range" min={0.1} max={1} step={0.05} value={settings.volume} onChange={(e) => set('volume', Number(e.target.value))} />
        </label>
        <label className="field">
          <span>Toleranz „Ton getroffen“: ±{settings.toleranceCents} Cent</span>
          <input type="range" min={15} max={50} step={5} value={settings.toleranceCents} onChange={(e) => set('toleranceCents', Number(e.target.value))} />
          <span className="small muted">Einsteiger: 30–40 · Fortgeschrittene: 15–20</span>
        </label>
        <label className="field">
          <span>Mikrofon-Empfindlichkeit</span>
          <select value={settings.micSensitivity} onChange={(e) => set('micSensitivity', e.target.value as S['micSensitivity'])}>
            <option value="niedrig">niedrig (laute Umgebung)</option>
            <option value="mittel">mittel</option>
            <option value="hoch">hoch (leise Stimme / weit weg)</option>
          </select>
        </label>
        <label className="field">
          <span>Kammerton A4: {settings.referenceA4} Hz</span>
          <input type="range" min={430} max={450} step={1} value={settings.referenceA4} onChange={(e) => set('referenceA4', Number(e.target.value))} />
        </label>
      </div>

      <div className="card">
        <h3>Backup & Wiederherstellung</h3>
        <p className="small muted">
          Letztes vollständiges Backup: {settings.lastBackupAt ? formatDate(settings.lastBackupAt, true) : 'noch keins'}.
          {usage && ` Belegter Speicher: ${(usage.usage / 1024 / 1024).toFixed(1)} MB.`}
        </p>
        <div className="stack">
          <button className="btn block" disabled={!!busy} onClick={() => void doBackup('full')}>
            💾 Vollständiges Backup (alles)
          </button>
          <div className="grid2">
            <button className="btn secondary" disabled={!!busy} onClick={() => void doBackup('data')}>
              Nur Trainingsdaten
            </button>
            <button className="btn secondary" disabled={!!busy} onClick={() => void doBackup('audio')}>
              Nur Aufnahmen
            </button>
          </div>
        </div>
        <hr />
        <label className="field">
          <span>Backup-Datei (.zip) wiederherstellen</span>
          <input type="file" accept=".zip,application/zip" onChange={(e) => { setRestoreFile(e.target.files?.[0] ?? null); setRestoreErr(''); }} />
        </label>
        {restoreErr && <div className="card bad small">{restoreErr}</div>}
        {restoreFile && (
          <div className="grid2">
            <button className="btn" disabled={!!busy} onClick={() => void doRestore('merge')}>
              Zusammenführen
            </button>
            <button className="btn danger" disabled={!!busy} onClick={() => void doRestore('replace')}>
              Alles ersetzen
            </button>
          </div>
        )}
        <p className="small muted" style={{ marginTop: 8 }}>
          „Zusammenführen“ behält bei doppelten Einträgen jeweils den neueren – so kannst du z. B. Daten vom PC aufs Handy übertragen, ohne etwas zu verlieren.
        </p>
      </div>

      <div className="card">
        <h3>Daten löschen</h3>
        <div className="stack">
          <button className="btn secondary block" onClick={() => void reset('recordings')}>
            Alle Aufnahmen löschen
          </button>
          <button className="btn secondary block" onClick={() => void reset('analysis')}>
            Stimmprofil & Analysen zurücksetzen
          </button>
          <button className="btn secondary block" onClick={() => void reset('history')}>
            Trainingsverlauf löschen
          </button>
          <button className="btn secondary block" onClick={() => void reset('songs')}>
            Eigene Songs löschen
          </button>
          <button className="btn danger block" onClick={() => void reset('all')}>
            Vollständiger Reset
          </button>
        </div>
        <p className="small muted" style={{ marginTop: 8 }}>
          Einzelne Aufnahmen löschst du unter „Aufnahmen“.
        </p>
      </div>
      <button className="btn ghost block" onClick={() => go('help')}>
        ❓ Hilfe, Installation & Einschränkungen
      </button>
      {busy === 'restore' && (
        <Modal onClose={() => undefined}>
          <p>Stelle wieder her …</p>
        </Modal>
      )}
    </div>
  );
}
