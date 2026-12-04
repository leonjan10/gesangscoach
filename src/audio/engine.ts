/**
 * Central audio engine.
 * - one shared AudioContext (Android Chrome allows only a limited number)
 * - microphone input with browser "voice call" processing DISABLED
 *   (echo cancellation / noise suppression / auto gain distort sung tones)
 * - analysis loop (~40 Hz) running YIN + smoothing, broadcasting PitchFrames
 * - optional synthetic test signal (URL ?testsignal) to verify the pipeline
 *   without a microphone – used for automated/browser tests.
 */
import { detectPitch, DEFAULT_PITCH_OPTIONS, PitchSmoother, rmsToDb, type PitchOptions } from './pitch';
import { freqToMidi } from './music';

export interface PitchFrame {
  /** ms since engine start (performance.now based) */
  t: number;
  /** absolute performance.now() timestamp of this frame (center of analysis window) */
  at: number;
  /** smoothed MIDI value (fractional), null = no reliable pitch */
  midi: number | null;
  /** raw frequency of this frame, null if unvoiced */
  freq: number | null;
  clarity: number;
  /** level in dBFS */
  db: number;
}

export type MicState = 'idle' | 'starting' | 'running' | 'denied' | 'unavailable' | 'error' | 'paused';

type Listener = (f: PitchFrame) => void;
type StateListener = (s: MicState, msg?: string) => void;

class AudioEngine {
  ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private source: AudioNode | null = null;
  private analyser: AnalyserNode | null = null;
  private highpass: BiquadFilterNode | null = null;
  private buf: Float32Array<ArrayBuffer> = new Float32Array(2048);
  private timer: number | null = null;
  private listeners = new Set<Listener>();
  private stateListeners = new Set<StateListener>();
  private smoother = new PitchSmoother(5, 2);
  private testOsc: OscillatorNode[] = [];
  state: MicState = 'idle';
  lastError = '';
  opts: PitchOptions = { ...DEFAULT_PITCH_OPTIONS };
  /** Users (components) currently needing the mic – stops mic when 0. */
  private users = 0;

  private followNodes: { osc: OscillatorNode; gain: GainNode } | null = null;

  get testFollow() {
    return typeof location !== 'undefined' && /testsignal=follow/.test(location.search + location.hash);
  }

  /** Test mode only: the virtual singer imitates a played note. */
  followNote(freq: number, when: number, dur: number) {
    const n = this.followNodes;
    if (!n || this.state !== 'running') return;
    const t = when + 0.12;
    n.osc.frequency.setValueAtTime(freq * Math.pow(2, 8 / 1200), t);
    n.gain.gain.setValueAtTime(0.25, t);
    n.gain.gain.setValueAtTime(0, t + dur * 0.95);
  }

  get useTestSignal() {
    return typeof location !== 'undefined' && /[?&]testsignal/.test(location.search + location.hash);
  }

  getContext(): AudioContext {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC({ latencyHint: 'interactive' });
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  getStream(): MediaStream | null {
    return this.stream;
  }

  setSensitivity(minRms: number) {
    this.opts.minRms = minRms;
  }

  onFrame(l: Listener) {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  onState(l: StateListener) {
    this.stateListeners.add(l);
    l(this.state, this.lastError);
    return () => this.stateListeners.delete(l);
  }

  private setState(s: MicState, msg = '') {
    this.state = s;
    this.lastError = msg;
    this.stateListeners.forEach((l) => l(s, msg));
  }

  /** Acquire mic (ref-counted). Must be called from a user gesture the first time on Android. */
  async acquire(): Promise<boolean> {
    this.users++;
    if (this.state === 'running') return true;
    return this.start();
  }

  release() {
    this.users = Math.max(0, this.users - 1);
    if (this.users === 0) this.stop();
  }

  private async start(): Promise<boolean> {
    this.setState('starting');
    const ctx = this.getContext();
    try {
      await ctx.resume();
    } catch {
      /* ignore */
    }
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.buf = new Float32Array(this.analyser.fftSize);
    this.highpass = ctx.createBiquadFilter();
    this.highpass.type = 'highpass';
    this.highpass.frequency.value = 55;

    if (this.useTestSignal) {
      this.source = this.createTestSignal(ctx);
    } else {
      if (!navigator.mediaDevices?.getUserMedia) {
        this.setState(
          'unavailable',
          'Mikrofonzugriff ist hier nicht möglich. Die App braucht HTTPS oder localhost (siehe Anleitung).',
        );
        return false;
      }
      try {
        this.stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
            channelCount: 1,
          },
        });
      } catch (e) {
        const err = e as DOMException;
        if (err.name === 'NotAllowedError' || err.name === 'SecurityError') {
          this.setState(
            'denied',
            'Mikrofonzugriff wurde verweigert. Tippe in Chrome auf das Schloss-Symbol neben der Adresse → Berechtigungen → Mikrofon → Zulassen, und lade die Seite neu.',
          );
        } else if (err.name === 'NotFoundError') {
          this.setState('unavailable', 'Kein Mikrofon gefunden.');
        } else {
          this.setState('error', `Mikrofon konnte nicht gestartet werden: ${err.message || err.name}`);
        }
        this.users = 0;
        return false;
      }
      this.source = ctx.createMediaStreamSource(this.stream);
      this.stream.getAudioTracks()[0]?.addEventListener('ended', () => {
        this.setState('paused', 'Das Mikrofon wurde vom System beendet (z. B. Anruf oder App-Wechsel).');
      });
    }
    this.source.connect(this.highpass);
    this.highpass.connect(this.analyser);
    this.smoother.reset();
    this.startLoop();
    this.setState('running');
    return true;
  }

  private startLoop() {
    if (this.timer !== null) clearInterval(this.timer);
    const t0 = performance.now();
    this.timer = window.setInterval(() => {
      if (!this.analyser || !this.ctx) return;
      this.analyser.getFloatTimeDomainData(this.buf);
      const r = detectPitch(this.buf, this.ctx.sampleRate, this.opts);
      const raw = r.freq ? freqToMidi(r.freq) : null;
      const midi = this.smoother.push(raw);
      const now = performance.now();
      // the analysis window covers the last ~43 ms; its center is ~21 ms ago
      const windowMs = (this.buf.length / this.ctx.sampleRate) * 500;
      const frame: PitchFrame = {
        t: now - t0,
        at: now - windowMs,
        midi,
        freq: r.freq,
        clarity: r.clarity,
        db: rmsToDb(r.rms),
      };
      this.listeners.forEach((l) => l(frame));
    }, 25);
  }

  stop() {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.testOsc.forEach((o) => {
      try {
        o.stop();
      } catch {
        /* already stopped */
      }
    });
    this.testOsc = [];
    this.followNodes = null;
    this.source?.disconnect();
    this.source = null;
    this.highpass?.disconnect();
    this.analyser?.disconnect();
    this.users = 0;
    if (this.state !== 'denied' && this.state !== 'unavailable') this.setState('idle');
  }

  /** Pause analysis when app goes to background (Android throttles/blocks it anyway). */
  pauseForBackground() {
    if (this.state === 'running') {
      const users = this.users;
      this.stop();
      this.users = users;
      this.setState('paused', 'Analyse pausiert, weil die App im Hintergrund war.');
    }
  }

  async resumeFromBackground() {
    if (this.state === 'paused' && this.users > 0) {
      const users = this.users;
      this.users = 0;
      const ok = await this.acquire();
      this.users = users;
      return ok;
    }
    return false;
  }

  /**
   * Synthetic "singer": a voice-like tone gliding through notes with vibrato.
   * Only active with ?testsignal in the URL.
   */
  private createTestSignal(ctx: AudioContext): AudioNode {
    const out = ctx.createGain();
    out.gain.value = 0.25;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 5.5;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 3; // Hz vibrato depth
    lfo.connect(lfoGain).connect(osc.frequency);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2500;
    osc.connect(lp).connect(out);
    if (this.testFollow) {
      // "virtual singer": silent until the app plays a note, then sings it
      // 120 ms late and 8 cents sharp (see followNote)
      out.gain.value = 0;
      osc.frequency.value = 220;
      this.followNodes = { osc, gain: out };
    } else {
      // slow melody A3 C4 E4 A4 E4 C4 ... repeating
      const seq = [220, 261.63, 329.63, 440, 329.63, 261.63, 196, 220];
      const now = ctx.currentTime;
      for (let rep = 0; rep < 60; rep++) {
        seq.forEach((f, i) => osc.frequency.setValueAtTime(f, now + (rep * seq.length + i) * 1.5));
      }
    }
    osc.start();
    lfo.start();
    this.testOsc = [osc, lfo];
    // expose as MediaStream too, so recording works in test mode
    const dest = ctx.createMediaStreamDestination();
    out.connect(dest);
    this.stream = dest.stream;
    return out;
  }
}

export const engine = new AudioEngine();
