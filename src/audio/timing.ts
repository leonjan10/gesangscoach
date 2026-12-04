import { engine } from './engine';

/** Convert an AudioContext time (s) to performance.now() ms, i.e. when it is actually heard. */
export function ctxToPerf(t: number): number {
  const ctx = engine.getContext();
  const ts = ctx.getOutputTimestamp?.();
  if (ts && ts.contextTime !== undefined && ts.performanceTime !== undefined && ts.performanceTime > 0) {
    return ts.performanceTime + (t - ts.contextTime) * 1000;
  }
  const outLat = ((ctx as AudioContext & { outputLatency?: number }).outputLatency ?? 0) + (ctx.baseLatency ?? 0);
  return performance.now() + (t - ctx.currentTime + outLat) * 1000;
}

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
