// Retro synthesized Web Audio sound effects for PAC-2048 (zero external assets)

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.wakaToggle = false;
  }

  ensureCtx() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  tone(freqStart, freqEnd, duration, type = "triangle", gainVal = 0.08, delay = 0) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), now + duration);
    }
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  dot() {
    this.wakaToggle = !this.wakaToggle;
    const f = this.wakaToggle ? 320 : 420;
    this.tone(f, f * 0.72, 0.055, "triangle", 0.045);
  }

  kick() {
    this.tone(240, 520, 0.08, "square", 0.05);
  }

  shift() {
    this.tone(180, 440, 0.14, "sawtooth", 0.05);
    this.tone(260, 620, 0.14, "triangle", 0.04, 0.04);
  }

  tileMerge(newValue) {
    const step = Math.min(11, Math.max(1, Math.log2(newValue)));
    const base = 260 * Math.pow(1.09, step);
    this.tone(base, base * 1.25, 0.12, "triangle", 0.075);
    this.tone(base * 1.5, base * 1.5, 0.1, "sine", 0.05, 0.05);
  }

  pacMerge(newValue) {
    const step = Math.min(11, Math.max(1, Math.log2(newValue)));
    const base = 310 * Math.pow(1.07, step);
    this.tone(base, base * 1.15, 0.11, "square", 0.065, 0);
    this.tone(base * 1.25, base * 1.4, 0.13, "triangle", 0.075, 0.07);
    this.tone(base * 1.5, base * 2.0, 0.18, "sine", 0.07, 0.14);
  }

  eatGhost() {
    this.tone(420, 980, 0.16, "square", 0.065);
    this.tone(720, 1240, 0.14, "triangle", 0.055, 0.07);
  }

  hurt() {
    this.tone(480, 110, 0.42, "sawtooth", 0.08);
    this.tone(360, 80, 0.45, "triangle", 0.06, 0.1);
  }

  win() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      this.tone(n, n * 1.02, 0.18, "triangle", 0.08, i * 0.1);
    });
  }
}

export const sound = new SoundEngine();
