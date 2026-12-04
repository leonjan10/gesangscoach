/**
 * Global app state: settings + voice profile + generic store hooks.
 */
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { getAll, loadProfile, loadSettings, onDataChange, saveProfile, saveSettings, type StoreName } from '../data/db';
import type { Settings, VoiceProfile } from '../data/types';
import { DEFAULT_SETTINGS } from '../data/types';
import { emptyProfile } from '../data/db';
import { setGermanNoteNames, setReferenceA4 } from '../audio/music';
import { setDefaultInstrument, setMasterVolume } from '../audio/synth';
import { engine } from '../audio/engine';

interface AppState {
  settings: Settings;
  profile: VoiceProfile;
  ready: boolean;
  updateSettings: (p: Partial<Settings>) => Promise<void>;
  updateProfile: (p: VoiceProfile) => Promise<void>;
  toast: (msg: string) => void;
}

const Ctx = createContext<AppState | null>(null);

const SENS = { niedrig: 0.02, mittel: 0.008, hoch: 0.003 } as const;

function applySettings(s: Settings) {
  setReferenceA4(s.referenceA4);
  setGermanNoteNames(s.germanNoteNames);
  setDefaultInstrument(s.instrument);
  setMasterVolume(s.volume);
  engine.setSensitivity(SENS[s.micSensitivity]);
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [profile, setProfile] = useState<VoiceProfile>(emptyProfile());
  const [ready, setReady] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const [s, p] = await Promise.all([loadSettings(), loadProfile()]);
    applySettings(s);
    setSettings(s);
    setProfile(p);
    setReady(true);
  }, []);

  useEffect(() => {
    reload().catch((e) => {
      console.error(e);
      setReady(true);
      setToastMsg('Lokaler Speicher nicht verfügbar (privater Modus?). Daten werden nicht gespeichert.');
    });
    const off = onDataChange((s) => {
      if (s === 'settings' || s === 'profile') void reload();
    });
    const onRestore = () => void reload();
    window.addEventListener('coach-data-restored', onRestore);
    return () => {
      off();
      window.removeEventListener('coach-data-restored', onRestore);
    };
  }, [reload]);

  const updateSettings = useCallback(async (p: Partial<Settings>) => {
    const next = await saveSettings(p);
    applySettings(next);
    setSettings(next);
  }, []);

  const updateProfile = useCallback(async (p: VoiceProfile) => {
    await saveProfile(p);
    setProfile({ ...p });
  }, []);

  const toast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg((m) => (m === msg ? null : m)), 3500);
  }, []);

  return (
    <Ctx.Provider value={{ settings, profile, ready, updateSettings, updateProfile, toast }}>
      {children}
      {toastMsg && (
        <div className="toast" role="status" onClick={() => setToastMsg(null)}>
          {toastMsg}
        </div>
      )}
    </Ctx.Provider>
  );
}

export function useApp() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useApp outside provider');
  return c;
}

/** Load all rows of a store and keep them fresh on changes. */
export function useStore<T>(store: StoreName, sort?: (a: T, b: T) => number): [T[], boolean] {
  const [rows, setRows] = useState<T[]>([]);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let alive = true;
    const load = () =>
      getAll(store).then((r) => {
        if (!alive) return;
        const list = r as unknown as T[];
        setRows(sort ? [...list].sort(sort) : list);
        setLoaded(true);
      });
    void load();
    const off = onDataChange((s) => s === store && void load());
    const onRestore = () => void load();
    window.addEventListener('coach-data-restored', onRestore);
    return () => {
      alive = false;
      off();
      window.removeEventListener('coach-data-restored', onRestore);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store]);
  return [rows, loaded];
}
