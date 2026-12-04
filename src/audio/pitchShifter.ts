/**
 * Real-time pitch shifter (transpose a song without changing its tempo).
 * Technique: two modulated delay lines with cross-fades ("Jungle" pitch
 * shifter by Chris Wilson, Web Audio demo, MIT-licensed concept).
 * Quality: fine for practising in another key (small shifts ±1–5 semitones);
 * large shifts sound a bit "chorus-like" – that is a limitation of the method.
 */

const DELAY_TIME = 0.1;
const FADE_TIME = 0.05;
const BUFFER_TIME = 0.1;

function fadeBuffer(ctx: BaseAudioContext, active: number, fade: number) {
  const len1 = Math.floor(active * ctx.sampleRate);
  const len2 = Math.max(0, Math.floor((active - 2 * fade) * ctx.sampleRate));
  const buf = ctx.createBuffer(1, len1 + len2, ctx.sampleRate);
  const p = buf.getChannelData(0);
  const fl = fade * ctx.sampleRate;
  const i2 = len1 - fl;
  for (let i = 0; i < len1; i++) p[i] = i < fl ? Math.sqrt(i / fl) : i >= i2 ? Math.sqrt(1 - (i - i2) / fl) : 1;
  return buf;
}

function delayBuffer(ctx: BaseAudioContext, active: number, fade: number, up: boolean) {
  const len1 = Math.floor(active * ctx.sampleRate);
  const len2 = Math.max(0, Math.floor((active - 2 * fade) * ctx.sampleRate));
  const len = len1 + len2;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const p = buf.getChannelData(0);
  for (let i = 0; i < len1; i++) p[i] = up ? (len1 - i) / len : i / len1;
  return buf;
}

export class PitchShifter {
  input: GainNode;
  output: GainNode;
  private modGain1: GainNode;
  private modGain2: GainNode;
  private m: GainNode[];
  private sources: AudioBufferSourceNode[] = [];

  constructor(private ctx: AudioContext) {
    this.input = ctx.createGain();
    this.output = ctx.createGain();
    const down = delayBuffer(ctx, BUFFER_TIME, FADE_TIME, false);
    const up = delayBuffer(ctx, BUFFER_TIME, FADE_TIME, true);
    const mk = (b: AudioBuffer) => {
      const s = ctx.createBufferSource();
      s.buffer = b;
      s.loop = true;
      this.sources.push(s);
      return s;
    };
    const mod1 = mk(down);
    const mod2 = mk(down);
    const mod3 = mk(up);
    const mod4 = mk(up);
    this.m = [ctx.createGain(), ctx.createGain(), ctx.createGain(), ctx.createGain()];
    this.m[2].gain.value = 0;
    this.m[3].gain.value = 0;
    mod1.connect(this.m[0]);
    mod2.connect(this.m[1]);
    mod3.connect(this.m[2]);
    mod4.connect(this.m[3]);
    this.modGain1 = ctx.createGain();
    this.modGain2 = ctx.createGain();
    const d1 = ctx.createDelay();
    const d2 = ctx.createDelay();
    this.m[0].connect(this.modGain1);
    this.m[1].connect(this.modGain2);
    this.m[2].connect(this.modGain1);
    this.m[3].connect(this.modGain2);
    this.modGain1.connect(d1.delayTime);
    this.modGain2.connect(d2.delayTime);
    const fb = fadeBuffer(ctx, BUFFER_TIME, FADE_TIME);
    const f1 = mk(fb);
    const f2 = mk(fb);
    const mix1 = ctx.createGain();
    const mix2 = ctx.createGain();
    mix1.gain.value = 0;
    mix2.gain.value = 0;
    f1.connect(mix1.gain);
    f2.connect(mix2.gain);
    this.input.connect(d1);
    this.input.connect(d2);
    d1.connect(mix1);
    d2.connect(mix2);
    mix1.connect(this.output);
    mix2.connect(this.output);
    const t = ctx.currentTime + 0.05;
    const t2 = t + BUFFER_TIME - FADE_TIME;
    mod1.start(t);
    mod2.start(t2);
    mod3.start(t);
    mod4.start(t2);
    f1.start(t);
    f2.start(t2);
    this.setSemitones(0);
  }

  /** Shift in semitones (−12..+12). */
  setSemitones(semis: number) {
    const ratio = Math.pow(2, semis / 12);
    // rate = 1 ± 0.5·|mult|  →  mult = 2·(ratio − 1)
    const mult = 2 * (ratio - 1);
    const upwards = mult > 0;
    const now = this.ctx.currentTime;
    this.m[0].gain.setValueAtTime(upwards ? 0 : 1, now);
    this.m[1].gain.setValueAtTime(upwards ? 0 : 1, now);
    this.m[2].gain.setValueAtTime(upwards ? 1 : 0, now);
    this.m[3].gain.setValueAtTime(upwards ? 1 : 0, now);
    const d = 0.5 * DELAY_TIME * Math.abs(mult);
    this.modGain1.gain.setTargetAtTime(d, now, 0.01);
    this.modGain2.gain.setTargetAtTime(d, now, 0.01);
  }

  dispose() {
    this.sources.forEach((s) => {
      try {
        s.stop();
      } catch {
        /* noop */
      }
    });
    this.input.disconnect();
    this.output.disconnect();
  }
}
