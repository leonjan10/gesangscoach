/**
 * Local persistence with IndexedDB (via the tiny `idb` wrapper).
 * Nothing in here talks to a network. Audio blobs live in their own stores so
 * listing recordings/songs never loads megabytes of audio.
 */
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  ExerciseResult,
  QueueItem,
  Recording,
  RecordingBlob,
  Settings,
  SongAudio,
  SongFeedback,
  TasteProfile,
  TrainingSession,
  UserSong,
  VoiceProfile,
  VoiceTestResult,
} from './types';
import { DEFAULT_SETTINGS } from './types';

export const DB_NAME = 'gesangscoach';
export const DB_VERSION = 1;

interface CoachDB extends DBSchema {
  settings: { key: string; value: Settings };
  profile: { key: string; value: VoiceProfile };
  taste: { key: string; value: TasteProfile };
  voiceTests: { key: string; value: VoiceTestResult; indexes: { date: number } };
  exerciseResults: { key: string; value: ExerciseResult; indexes: { date: number; exerciseId: string } };
  queue: { key: string; value: QueueItem };
  sessions: { key: string; value: TrainingSession; indexes: { date: number } };
  recordings: { key: string; value: Recording; indexes: { date: number } };
  recordingBlobs: { key: string; value: RecordingBlob };
  songs: { key: string; value: UserSong };
  songAudio: { key: string; value: SongAudio };
  songFeedback: { key: string; value: SongFeedback };
}

export type StoreName =
  | 'settings'
  | 'profile'
  | 'taste'
  | 'voiceTests'
  | 'exerciseResults'
  | 'queue'
  | 'sessions'
  | 'recordings'
  | 'recordingBlobs'
  | 'songs'
  | 'songAudio'
  | 'songFeedback';

export const ALL_STORES: StoreName[] = [
  'settings',
  'profile',
  'taste',
  'voiceTests',
  'exerciseResults',
  'queue',
  'sessions',
  'recordings',
  'recordingBlobs',
  'songs',
  'songAudio',
  'songFeedback',
];

let dbPromise: Promise<IDBPDatabase<CoachDB>> | null = null;

export function getDB() {
  if (!dbPromise) {
    dbPromise = openDB<CoachDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        db.createObjectStore('settings', { keyPath: 'id' });
        db.createObjectStore('profile', { keyPath: 'id' });
        db.createObjectStore('taste', { keyPath: 'id' });
        db.createObjectStore('voiceTests', { keyPath: 'id' }).createIndex('date', 'date');
        const er = db.createObjectStore('exerciseResults', { keyPath: 'id' });
        er.createIndex('date', 'date');
        er.createIndex('exerciseId', 'exerciseId');
        db.createObjectStore('queue', { keyPath: 'id' });
        db.createObjectStore('sessions', { keyPath: 'id' }).createIndex('date', 'date');
        db.createObjectStore('recordings', { keyPath: 'id' }).createIndex('date', 'date');
        db.createObjectStore('recordingBlobs', { keyPath: 'id' });
        db.createObjectStore('songs', { keyPath: 'id' });
        db.createObjectStore('songAudio', { keyPath: 'id' });
        db.createObjectStore('songFeedback', { keyPath: 'id' });
      },
    });
    // ask the browser not to evict our data under storage pressure
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      navigator.storage.persist().catch(() => undefined);
    }
  }
  return dbPromise;
}

/** For tests: forget the cached connection. */
export function _resetDBConnection() {
  dbPromise = null;
}

export function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2);
}

// ---------- generic helpers ----------
type ValueOf<S extends StoreName> = CoachDB[S]['value'];

export async function getAll<S extends StoreName>(store: S): Promise<ValueOf<S>[]> {
  const db = await getDB();
  return db.getAll(store) as Promise<ValueOf<S>[]>;
}

export async function getOne<S extends StoreName>(store: S, id: string): Promise<ValueOf<S> | undefined> {
  const db = await getDB();
  return db.get(store, id) as Promise<ValueOf<S> | undefined>;
}

export async function put<S extends StoreName>(store: S, value: ValueOf<S>) {
  const db = await getDB();
  await db.put(store, value as never);
  notifyChange(store);
}

export async function remove(store: StoreName, ids: string | string[]) {
  const db = await getDB();
  const list = Array.isArray(ids) ? ids : [ids];
  const tx = db.transaction(store, 'readwrite');
  await Promise.all(list.map((id) => tx.store.delete(id)));
  await tx.done;
  notifyChange(store);
}

export async function clearStores(stores: StoreName[]) {
  const db = await getDB();
  const tx = db.transaction(stores, 'readwrite');
  await Promise.all(stores.map((s) => tx.objectStore(s).clear()));
  await tx.done;
  stores.forEach(notifyChange);
}

// ---------- change notifications (so React views refresh) ----------
type ChangeListener = (store: StoreName) => void;
const changeListeners = new Set<ChangeListener>();
export function onDataChange(l: ChangeListener) {
  changeListeners.add(l);
  return () => changeListeners.delete(l);
}
function notifyChange(store: StoreName) {
  changeListeners.forEach((l) => l(store));
}

// ---------- settings ----------
export async function loadSettings(): Promise<Settings> {
  const s = await getOne('settings', 'settings');
  return { ...DEFAULT_SETTINGS, ...(s ?? {}) };
}

export async function saveSettings(patch: Partial<Settings>) {
  const cur = await loadSettings();
  const next = { ...cur, ...patch, id: 'settings' as const, updatedAt: Date.now() };
  await put('settings', next);
  return next;
}

// ---------- profile ----------
export function emptyProfile(): VoiceProfile {
  return {
    id: 'me',
    updatedAt: Date.now(),
    range: { lowest: null, highest: null, comfortLow: null, comfortHigh: null },
    voiceType: null,
    skills: {},
    registerBreaks: [],
    goals: [],
    selfAssessment: {},
    testedAt: null,
    voiceCategory: 'unbekannt',
  };
}

export async function loadProfile(): Promise<VoiceProfile> {
  return (await getOne('profile', 'me')) ?? emptyProfile();
}

export async function saveProfile(p: VoiceProfile) {
  await put('profile', { ...p, id: 'me', updatedAt: Date.now() });
}

export async function loadTaste(): Promise<TasteProfile> {
  return (await getOne('taste', 'me')) ?? { id: 'me', updatedAt: Date.now(), artists: [], genres: [] };
}

export async function saveTaste(t: TasteProfile) {
  await put('taste', { ...t, id: 'me', updatedAt: Date.now() });
}

/** Rough storage estimate for the settings page. */
export async function storageEstimate(): Promise<{ usage: number; quota: number } | null> {
  if (!navigator.storage?.estimate) return null;
  const e = await navigator.storage.estimate();
  return { usage: e.usage ?? 0, quota: e.quota ?? 0 };
}
