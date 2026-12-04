/**
 * Backup / restore as a single .zip file (fflate, runs locally).
 *
 * Layout:
 *   manifest.json   – format id, version, date, counts
 *   data.json       – all records except audio
 *   audio/rec/<id>  – recording audio
 *   audio/song/<id> – imported song audio
 *
 * Restore modes:
 *   'replace' – wipe local data, then import
 *   'merge'   – per record: keep the newer one (updatedAt) – this is also the
 *               basis for a later PC <-> phone sync.
 */
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import { ALL_STORES, clearStores, getAll, getDB, type StoreName } from './db';

export const BACKUP_FORMAT = 'gesangscoach-backup';
export const BACKUP_VERSION = 1;

const AUDIO_STORES: StoreName[] = ['recordingBlobs', 'songAudio'];
const DATA_STORES = ALL_STORES.filter((s) => !AUDIO_STORES.includes(s));

export type BackupKind = 'full' | 'data' | 'audio';

export interface Manifest {
  format: string;
  version: number;
  createdAt: number;
  kind: BackupKind;
  counts: Record<string, number>;
  mimeTypes: Record<string, string>;
}

export async function createBackup(kind: BackupKind): Promise<Blob> {
  const files: Zippable = {};
  const counts: Record<string, number> = {};
  const mimeTypes: Record<string, string> = {};
  const data: Record<string, unknown[]> = {};

  if (kind !== 'audio') {
    for (const s of DATA_STORES) {
      const rows = await getAll(s);
      data[s] = rows;
      counts[s] = rows.length;
    }
  } else {
    // audio-only export still carries recording metadata so names/dates survive
    data.recordings = await getAll('recordings');
    counts.recordings = data.recordings.length;
  }
  files['data.json'] = strToU8(JSON.stringify(data));

  if (kind !== 'data') {
    const recs = await getAll('recordingBlobs');
    for (const r of recs) {
      files[`audio/rec/${r.id}`] = [new Uint8Array(await r.blob.arrayBuffer()), { level: 0 }];
      mimeTypes[`rec/${r.id}`] = r.blob.type;
    }
    counts.recordingBlobs = recs.length;
    if (kind === 'full') {
      const songs = await getAll('songAudio');
      for (const s of songs) {
        files[`audio/song/${s.id}`] = [new Uint8Array(await s.blob.arrayBuffer()), { level: 0 }];
        mimeTypes[`song/${s.id}`] = s.blob.type;
      }
      counts.songAudio = songs.length;
    }
  }
  const manifest: Manifest = { format: BACKUP_FORMAT, version: BACKUP_VERSION, createdAt: Date.now(), kind, counts, mimeTypes };
  files['manifest.json'] = strToU8(JSON.stringify(manifest, null, 2));
  const zipped = zipSync(files, { level: 6 });
  return new Blob([zipped as Uint8Array<ArrayBuffer>], { type: 'application/zip' });
}

export class BackupError extends Error {}

export interface ParsedBackup {
  manifest: Manifest;
  data: Record<string, { id: string; updatedAt?: number }[]>;
  audio: { store: 'recordingBlobs' | 'songAudio'; id: string; blob: Blob }[];
}

export function parseBackup(bytes: Uint8Array): ParsedBackup {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new BackupError('Die Datei ist kein gültiges Backup (keine ZIP-Datei oder beschädigt).');
  }
  if (!files['manifest.json']) throw new BackupError('Im Backup fehlt die Datei manifest.json – das ist kein Gesangscoach-Backup.');
  let manifest: Manifest;
  try {
    manifest = JSON.parse(strFromU8(files['manifest.json']));
  } catch {
    throw new BackupError('manifest.json ist beschädigt.');
  }
  if (manifest.format !== BACKUP_FORMAT) throw new BackupError('Das Backup stammt nicht aus dem Gesangscoach.');
  if (typeof manifest.version !== 'number' || manifest.version > BACKUP_VERSION)
    throw new BackupError(`Das Backup hat Version ${manifest.version}, diese App kann nur bis Version ${BACKUP_VERSION} lesen. Bitte die App aktualisieren.`);
  if (!files['data.json']) throw new BackupError('Im Backup fehlt data.json.');
  let data: ParsedBackup['data'];
  try {
    data = JSON.parse(strFromU8(files['data.json']));
  } catch {
    throw new BackupError('data.json ist beschädigt und kann nicht gelesen werden.');
  }
  for (const [store, rows] of Object.entries(data)) {
    if (!ALL_STORES.includes(store as StoreName)) throw new BackupError(`Unbekannter Datenbereich „${store}“ im Backup.`);
    if (!Array.isArray(rows) || rows.some((r) => !r || typeof r.id !== 'string'))
      throw new BackupError(`Datenbereich „${store}“ ist fehlerhaft (Einträge ohne ID).`);
  }
  const audio: ParsedBackup['audio'] = [];
  for (const [path, content] of Object.entries(files)) {
    const m = /^audio\/(rec|song)\/(.+)$/.exec(path);
    if (!m) continue;
    const type = manifest.mimeTypes?.[`${m[1]}/${m[2]}`] ?? 'audio/webm';
    audio.push({ store: m[1] === 'rec' ? 'recordingBlobs' : 'songAudio', id: m[2], blob: new Blob([content as Uint8Array<ArrayBuffer>], { type }) });
  }
  const expectedRec = manifest.counts?.recordingBlobs ?? 0;
  const gotRec = audio.filter((a) => a.store === 'recordingBlobs').length;
  if (gotRec < expectedRec) throw new BackupError(`Das Backup ist unvollständig: ${expectedRec} Aufnahmen erwartet, ${gotRec} gefunden.`);
  return { manifest, data, audio };
}

export async function restoreBackup(file: Blob, mode: 'replace' | 'merge') {
  const parsed = parseBackup(new Uint8Array(await file.arrayBuffer()));
  restoring = true;
  try {
    return await applyBackup(parsed, mode);
  } finally {
    restoring = false;
    window.dispatchEvent(new Event('coach-data-restored'));
  }
}

/** True while a restore runs (UI must not react to the temporarily empty DB). */
export let restoring = false;

async function applyBackup(parsed: ParsedBackup, mode: 'replace' | 'merge') {
  const db = await getDB();
  if (mode === 'replace') {
    const stores = parsed.manifest.kind === 'audio' ? (['recordings', 'recordingBlobs'] as StoreName[]) : ALL_STORES;
    await clearStores(stores);
  }
  let written = 0;
  for (const [store, rows] of Object.entries(parsed.data) as [StoreName, { id: string; updatedAt?: number }[]][]) {
    const tx = db.transaction(store, 'readwrite');
    for (const row of rows) {
      if (mode === 'merge') {
        const cur = (await tx.store.get(row.id)) as { updatedAt?: number } | undefined;
        if (cur && (cur.updatedAt ?? 0) >= (row.updatedAt ?? 0)) continue;
      }
      await tx.store.put(row as never);
      written++;
    }
    await tx.done;
  }
  for (const a of parsed.audio) {
    if (mode === 'merge' && (await db.get(a.store, a.id))) continue;
    await db.put(a.store, { id: a.id, blob: a.blob } as never);
    written++;
  }
  return { written, manifest: parsed.manifest };
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function backupFilename(kind: BackupKind) {
  const d = new Date();
  const pad = (x: number) => String(x).padStart(2, '0');
  return `gesangscoach-${kind === 'full' ? 'backup' : kind === 'data' ? 'daten' : 'aufnahmen'}-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.zip`;
}
