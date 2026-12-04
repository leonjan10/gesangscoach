import { useCallback, useEffect, useRef, useState } from 'react';
import { engine, type MicState, type PitchFrame } from '../audio/engine';
import { useApp } from './state';

/**
 * Microphone + pitch stream for one screen.
 * frames are kept in a ref (no re-render per frame); `latest` updates ~12x/s for text.
 */
export function useMic(maxSeconds = 120) {
  const [state, setState] = useState<MicState>(engine.state);
  const [error, setError] = useState('');
  const [latest, setLatest] = useState<PitchFrame | null>(null);
  const framesRef = useRef<PitchFrame[]>([]);
  const holding = useRef(false);
  const lastUi = useRef(0);

  useEffect(() => {
    const offS = engine.onState((s, msg) => {
      setState(s);
      setError(msg ?? '');
    });
    const offF = engine.onFrame((f) => {
      if (!holding.current) return;
      const arr = framesRef.current;
      arr.push(f);
      // keep a bounded history
      const cutoff = f.at - maxSeconds * 1000;
      if (arr.length > 200 && arr[0].at < cutoff) {
        let i = 0;
        while (i < arr.length && arr[i].at < cutoff) i++;
        arr.splice(0, i);
      }
      if (f.at - lastUi.current > 80) {
        lastUi.current = f.at;
        setLatest(f);
      }
    });
    return () => {
      offS();
      offF();
      if (holding.current) {
        holding.current = false;
        engine.release();
      }
    };
  }, [maxSeconds]);

  const start = useCallback(async () => {
    if (holding.current) return true;
    holding.current = true;
    const ok = await engine.acquire();
    if (!ok) holding.current = false;
    return ok;
  }, []);

  const stop = useCallback(() => {
    if (!holding.current) return;
    holding.current = false;
    engine.release();
    setLatest(null);
  }, []);

  const clear = useCallback(() => {
    framesRef.current = [];
  }, []);

  return { state, error, latest, framesRef, start, stop, clear, running: state === 'running' };
}

/** Keep the screen on while singing (Screen Wake Lock API, Chrome Android supports it). */
export function useWakeLock(active: boolean) {
  const { settings } = useApp();
  useEffect(() => {
    if (!active || !settings.keepScreenOn || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let cancelled = false;
    const req = () =>
      navigator.wakeLock
        .request('screen')
        .then((l) => {
          if (cancelled) void l.release();
          else lock = l;
        })
        .catch(() => undefined);
    void req();
    const onVis = () => document.visibilityState === 'visible' && void req();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVis);
      void lock?.release();
    };
  }, [active, settings.keepScreenOn]);
}

/** Global: pause mic when the app is hidden (Android stops background audio capture anyway). */
export function useBackgroundHandling(toast: (m: string) => void) {
  useEffect(() => {
    const on = () => {
      if (document.visibilityState === 'hidden') engine.pauseForBackground();
      else if (engine.state === 'paused') {
        void engine.resumeFromBackground().then((ok) => ok && toast('Mikrofon wieder aktiv.'));
      }
    };
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, [toast]);
}
