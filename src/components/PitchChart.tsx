/**
 * Live pitch chart on <canvas> (redrawn with requestAnimationFrame, independent
 * of React renders → smooth on phones).
 * - horizontal lines per semitone, labelled note names
 * - target notes as bars with tolerance band
 * - sung pitch as a trace, coloured by deviation from the active target
 */
import { useEffect, useRef, type MutableRefObject } from 'react';
import type { PitchFrame } from '../audio/engine';
import { midiToName } from '../audio/music';

export interface ChartTarget {
  midi: number;
  /** performance.now() ms */
  startAt: number;
  endAt: number;
}

interface Props {
  framesRef: MutableRefObject<PitchFrame[]>;
  targetsRef?: MutableRefObject<ChartTarget[]>;
  /** glide guide line (optional) */
  glideRef?: MutableRefObject<{ from: number; to: number; startAt: number; endAt: number } | null>;
  windowSec?: number;
  /** fraction of width that is "past" when targets are shown */
  nowAt?: number;
  tolerance?: number;
  height?: number;
  /** fixed visible range; otherwise auto-follow */
  fixedRange?: [number, number];
  /** freeze drawing at this perf time (for showing a result) */
  freezeAt?: number | null;
}

function css(name: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#888';
}

export default function PitchChart({
  framesRef,
  targetsRef,
  glideRef,
  windowSec = 6,
  nowAt = 0.62,
  tolerance = 30,
  height = 260,
  fixedRange,
  freezeAt = null,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const view = useRef({ lo: 48, hi: 64 });
  const freezeRef = useRef(freezeAt);
  freezeRef.current = freezeAt;

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext('2d')!;
    let raf = 0;
    const colors = {
      line: css('--line'),
      muted: css('--muted'),
      text: css('--text'),
      accent: css('--accent'),
      accent2: css('--accent2'),
      good: css('--good'),
      warn: css('--warn'),
      bad: css('--bad'),
      target: css('--target'),
      bg: css('--bg2'),
    };

    const draw = () => {
      raf = requestAnimationFrame(draw);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = canvas.clientWidth;
      const h = height;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const now = freezeRef.current ?? performance.now();
      const targets = targetsRef?.current ?? [];
      const hasTargets = targets.length > 0 || !!glideRef?.current;
      const nowX = hasTargets ? w * nowAt : w * 0.92;
      const pxPerMs = nowX / (windowSec * (hasTargets ? 1 : 1) * 1000);
      const tToX = (t: number) => nowX + (t - now) * pxPerMs;
      const tStart = now - nowX / pxPerMs;
      const tEnd = now + (w - nowX) / pxPerMs;

      // --- visible pitch range ---
      let lo: number;
      let hi: number;
      if (fixedRange) [lo, hi] = fixedRange;
      else {
        const pts: number[] = [];
        for (const t of targets) if (t.endAt > tStart - 2000 && t.startAt < tEnd + 4000) pts.push(t.midi);
        if (glideRef?.current) pts.push(glideRef.current.from, glideRef.current.to);
        const frames = framesRef.current;
        for (let i = frames.length - 1; i >= 0 && frames[i].at > tStart; i--) if (frames[i].midi !== null) pts.push(frames[i].midi!);
        if (pts.length) {
          const mn = Math.min(...pts);
          const mx = Math.max(...pts);
          const span = Math.max(12, mx - mn + 5);
          const mid = (mn + mx) / 2;
          lo = mid - span / 2;
          hi = mid + span / 2;
        } else {
          lo = view.current.lo;
          hi = view.current.hi;
        }
        // ease view to avoid jumping
        view.current.lo += (lo - view.current.lo) * 0.08;
        view.current.hi += (hi - view.current.hi) * 0.08;
        lo = view.current.lo;
        hi = view.current.hi;
      }
      const yOf = (m: number) => h - 14 - ((m - lo) / (hi - lo)) * (h - 28);
      const semiPx = (h - 28) / (hi - lo);

      // --- grid ---
      ctx.font = '11px system-ui, sans-serif';
      ctx.textBaseline = 'middle';
      for (let m = Math.ceil(lo); m <= Math.floor(hi); m++) {
        const y = yOf(m);
        const pc = ((m % 12) + 12) % 12;
        const isC = pc === 0;
        const black = [1, 3, 6, 8, 10].includes(pc);
        ctx.strokeStyle = colors.line;
        ctx.globalAlpha = isC ? 0.95 : black ? 0.25 : 0.55;
        ctx.lineWidth = isC ? 1.4 : 1;
        ctx.beginPath();
        ctx.moveTo(34, y);
        ctx.lineTo(w, y);
        ctx.stroke();
        ctx.globalAlpha = 1;
        if (!black && semiPx > 7) {
          ctx.fillStyle = isC ? colors.text : colors.muted;
          ctx.fillText(midiToName(m), 4, y);
        }
      }

      // --- targets ---
      const tolSemi = tolerance / 100;
      let active: ChartTarget | null = null;
      for (const t of targets) {
        const x0 = tToX(t.startAt);
        const x1 = tToX(t.endAt);
        if (x1 < 34 || x0 > w) continue;
        if (now >= t.startAt && now <= t.endAt) active = t;
        const yTop = yOf(t.midi + tolSemi);
        const yBot = yOf(t.midi - tolSemi);
        ctx.fillStyle = colors.target;
        roundRect(ctx, Math.max(34, x0), yTop, Math.max(4, x1 - Math.max(34, x0)), Math.max(6, yBot - yTop), 6);
        ctx.fill();
        ctx.strokeStyle = colors.accent;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(Math.max(34, x0), yOf(t.midi));
        ctx.lineTo(x1, yOf(t.midi));
        ctx.stroke();
        if (x0 > 36) {
          ctx.fillStyle = colors.text;
          ctx.fillText(midiToName(t.midi), x0 + 4, yTop - 8);
        }
      }
      const g = glideRef?.current;
      if (g) {
        ctx.strokeStyle = colors.accent;
        ctx.setLineDash([6, 6]);
        ctx.lineWidth = 2;
        const mid = (g.startAt + g.endAt) / 2;
        ctx.beginPath();
        ctx.moveTo(tToX(g.startAt), yOf(g.from));
        ctx.lineTo(tToX(mid), yOf(g.to));
        ctx.lineTo(tToX(g.endAt), yOf(g.from));
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // --- sung trace ---
      const frames = framesRef.current;
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      let prev: PitchFrame | null = null;
      for (let i = 0; i < frames.length; i++) {
        const f = frames[i];
        if (f.at < tStart - 100 || f.at > now) {
          prev = null;
          continue;
        }
        if (f.midi === null) {
          prev = null;
          continue;
        }
        if (prev && prev.midi !== null && f.at - prev.at < 140) {
          const tgt = targets.find((t) => f.at >= t.startAt && f.at <= t.endAt);
          let col = colors.accent2;
          if (tgt) {
            const c = Math.abs(f.midi - tgt.midi) * 100;
            col = c <= tolerance ? colors.good : c <= 60 ? colors.warn : colors.bad;
          }
          ctx.strokeStyle = col;
          ctx.beginPath();
          ctx.moveTo(tToX(prev.at), yOf(prev.midi));
          ctx.lineTo(tToX(f.at), yOf(f.midi));
          ctx.stroke();
        }
        prev = f;
      }

      // --- now line + current dot ---
      ctx.strokeStyle = colors.muted;
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(nowX, 0);
      ctx.lineTo(nowX, h);
      ctx.stroke();
      ctx.globalAlpha = 1;
      const last = frames[frames.length - 1];
      if (last && last.midi !== null && now - last.at < 150) {
        let col = colors.accent2;
        if (active) {
          const c = Math.abs(last.midi - active.midi) * 100;
          col = c <= tolerance ? colors.good : c <= 60 ? colors.warn : colors.bad;
        }
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(tToX(last.at), yOf(last.midi), 7, 0, Math.PI * 2);
        ctx.fill();
      }
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [framesRef, targetsRef, glideRef, windowSec, nowAt, tolerance, height, fixedRange]);

  return <canvas ref={canvasRef} style={{ height }} aria-label="Tonhöhenverlauf" role="img" />;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
