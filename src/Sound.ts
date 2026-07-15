/** Procedural Web Audio effects — no asset files. Must be constructed from a user-gesture handler. */
export class SoundEngine {
  private ctx: AudioContext;
  private masterGain: GainNode;
  private engineOsc: OscillatorNode;
  private engineGain: GainNode;
  private lastCollisionAt = -Infinity;

  constructor() {
    this.ctx = new AudioContext();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.14;
    this.masterGain.connect(this.ctx.destination);

    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 60;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(this.engineGain).connect(this.masterGain);
    this.engineOsc.start();
  }

  resume(): void {
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setEngineIntensity(speedKmh: number, maxSpeedKmh: number): void {
    const t = Math.min(Math.abs(speedKmh) / maxSpeedKmh, 1);
    const now = this.ctx.currentTime;
    this.engineOsc.frequency.setTargetAtTime(60 + t * 260, now, 0.06);
    this.engineGain.gain.setTargetAtTime(0.1 + t * 0.16, now, 0.08);
  }

  playCollision(): void {
    const now = this.ctx.currentTime;
    if (now - this.lastCollisionAt < 0.2) return; // debounce repeated wall-scrape frames
    this.lastCollisionAt = now;

    const bufferSize = this.ctx.sampleRate * 0.15;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 500;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.6, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

    noise.connect(filter).connect(gain).connect(this.masterGain);
    noise.start(now);
    noise.stop(now + 0.16);
  }

  private playTone(freq: number, duration: number, type: OscillatorType = 'sine', volume = 0.3): void {
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playCountdownTick(): void {
    this.playTone(440, 0.15, 'square', 0.25);
  }

  playCountdownGo(): void {
    this.playTone(880, 0.35, 'square', 0.3);
  }

  playLapChime(): void {
    this.playTone(660, 0.12, 'sine', 0.28);
    setTimeout(() => this.playTone(880, 0.16, 'sine', 0.28), 90);
  }

  playFinishFanfare(): void {
    const notes = [523, 659, 784, 1046];
    notes.forEach((freq, i) => setTimeout(() => this.playTone(freq, 0.22, 'triangle', 0.3), i * 110));
  }
}
