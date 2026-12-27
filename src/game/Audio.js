/**
 * Tiny WebAudio synth. All sounds are generated in code, so no audio files
 * are downloaded and Android does not need extra permissions.
 */
export class AudioManager {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this.muted = false;
    this.lastShotSound = 0;
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.34;
      this.master.connect(this.ctx.destination);
      // Pre-render one second of white noise.
      const len = Math.floor(this.ctx.sampleRate * 1.0);
      const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buffer;
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    } catch (err) {
      this.ctx = null;
    }
  }

  ready() {
    return !!this.ctx && !this.muted;
  }

  tone({ freq = 440, to = null, type = 'sine', dur = 0.12, gain = 0.2, delay = 0 }) {
    if (!this.ready()) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  noise({ dur = 0.15, gain = 0.2, freq = 900, q = 0.8, type = 'lowpass', to = null, delay = 0 }) {
    if (!this.ready() || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, t0);
    if (to) filter.frequency.exponentialRampToValueAtTime(Math.max(40, to), t0 + dur);
    filter.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(g).connect(this.master);
    src.start(t0, Math.random() * 0.5);
    src.stop(t0 + dur + 0.04);
  }

  click() {
    this.tone({ freq: 660, to: 880, type: 'triangle', dur: 0.07, gain: 0.12 });
  }

  shoot(isPlayer = true) {
    if (!this.ready()) return;
    const now = this.ctx.currentTime;
    if (now - this.lastShotSound < 0.028) return;
    this.lastShotSound = now;
    if (isPlayer) {
      this.noise({ dur: 0.11, gain: 0.3, freq: 2200, to: 320, q: 0.9, type: 'lowpass' });
      this.tone({ freq: 165, to: 60, type: 'triangle', dur: 0.1, gain: 0.26 });
      this.tone({ freq: 1200, to: 300, type: 'square', dur: 0.045, gain: 0.05 });
    } else {
      this.noise({ dur: 0.08, gain: 0.09, freq: 1400, to: 400, q: 0.8, type: 'lowpass' });
      this.tone({ freq: 140, to: 70, type: 'triangle', dur: 0.07, gain: 0.07 });
    }
  }

  hit(kill = false) {
    this.tone({ freq: kill ? 1320 : 880, to: kill ? 880 : 1040, type: 'square', dur: kill ? 0.16 : 0.055, gain: 0.11 });
    if (kill) this.tone({ freq: 660, to: 1320, type: 'triangle', dur: 0.22, gain: 0.16, delay: 0.06 });
  }

  hurt() {
    this.tone({ freq: 190, to: 78, type: 'sawtooth', dur: 0.16, gain: 0.16 });
    this.noise({ dur: 0.1, gain: 0.1, freq: 380, type: 'lowpass' });
  }

  jump() {
    this.tone({ freq: 240, to: 430, type: 'sine', dur: 0.13, gain: 0.09 });
  }

  reload() {
    this.tone({ freq: 340, to: 220, type: 'square', dur: 0.05, gain: 0.06 });
    this.noise({ dur: 0.06, gain: 0.06, freq: 1800, type: 'bandpass', q: 2 });
  }

  reloadDone() {
    this.noise({ dur: 0.05, gain: 0.08, freq: 2400, type: 'bandpass', q: 2 });
    this.tone({ freq: 520, to: 640, type: 'square', dur: 0.05, gain: 0.06, delay: 0.05 });
  }

  empty() {
    this.tone({ freq: 180, to: 140, type: 'square', dur: 0.04, gain: 0.06 });
  }

  respawn() {
    this.tone({ freq: 392, to: 660, type: 'triangle', dur: 0.18, gain: 0.1 });
    this.tone({ freq: 660, to: 880, type: 'sine', dur: 0.16, gain: 0.08, delay: 0.09 });
  }

  victory() {
    if (!this.ready()) return;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((f, i) => {
      this.tone({ freq: f, type: 'triangle', dur: 0.38, gain: 0.15, delay: i * 0.11 });
      this.tone({ freq: f / 2, type: 'sine', dur: 0.46, gain: 0.1, delay: i * 0.11 });
    });
  }

  defeat() {
    if (!this.ready()) return;
    const notes = [392, 329.63, 293.66, 220, 164.81];
    notes.forEach((f, i) => {
      this.tone({ freq: f, to: f * 0.94, type: 'triangle', dur: 0.42, gain: 0.14, delay: i * 0.14 });
    });
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.34;
    return this.muted;
  }
}
