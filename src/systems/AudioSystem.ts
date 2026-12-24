import { createSeededRandom } from '../utils/random';

export class AudioSystem {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private unlocked = false;
  private readonly rng = createSeededRandom(7331);

  constructor() {
    const unlock = () => {
      void this.unlock();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
  }

  private async unlock(): Promise<void> {
    if (this.unlocked) return;
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    try {
      this.context = new AudioContextClass();
      await this.context.resume();
    } catch {
      this.context = null;
      return;
    }
    this.master = this.context.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(this.context.destination);

    const length = Math.floor(this.context.sampleRate * 1.6);
    const buffer = this.context.createBuffer(1, length, this.context.sampleRate);
    const data = buffer.getChannelData(0);
    const noiseRng = createSeededRandom(12345);
    for (let i = 0; i < length; i += 1) data[i] = noiseRng() * 2 - 1;
    this.noiseBuffer = buffer;
    this.unlocked = true;
  }

  private tone(
    type: OscillatorType,
    f0: number,
    f1: number,
    duration: number,
    gain: number,
    delay = 0,
    attack = 0.008,
  ): void {
    if (!this.context || !this.master || this.context.state !== 'running') return;
    const now = this.context.currentTime + delay;
    const osc = this.context.createOscillator();
    const amp = this.context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(1, f0), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), now + duration);
    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), now + attack);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + duration + attack);
    osc.connect(amp).connect(this.master);
    osc.start(now);
    osc.stop(now + duration + attack + 0.04);
  }

  private noise(
    duration: number,
    gain: number,
    filterType: BiquadFilterType,
    f0: number,
    f1: number,
    delay = 0,
    q = 0.9,
  ): void {
    if (!this.context || !this.master || !this.noiseBuffer || this.context.state !== 'running') return;
    const now = this.context.currentTime + delay;
    const source = this.context.createBufferSource();
    source.buffer = this.noiseBuffer;
    const filter = this.context.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(Math.max(20, f0), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(20, f1), now + duration);
    const amp = this.context.createGain();
    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), now + 0.01);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    source.connect(filter).connect(amp).connect(this.master);
    source.start(now);
    source.stop(now + duration + 0.04);
  }

  private vary(): number {
    return 1 + (this.rng() - 0.5) * 0.12;
  }

  shoot(): void {
    const v = this.vary();
    this.tone('triangle', 900 * v, 460 * v, 0.11, 0.05);
    this.noise(0.05, 0.025, 'highpass', 2200, 3600);
  }

  hitEnemy(): void {
    const v = this.vary();
    this.noise(0.07, 0.05, 'bandpass', 1500 * v, 620, 0, 1.4);
    this.tone('sine', 230 * v, 120 * v, 0.07, 0.035);
  }

  enemyDeath(isBoss = false): void {
    const v = this.vary();
    if (isBoss) {
      this.tone('sawtooth', 190, 38, 0.7, 0.13);
      this.noise(0.7, 0.12, 'lowpass', 1100, 140);
      this.tone('sine', 90, 30, 0.9, 0.12, 0.05);
      return;
    }
    this.tone('sawtooth', 210 * v, 62 * v, 0.2, 0.06);
    this.noise(0.2, 0.07, 'lowpass', 1000, 220);
  }

  enemyShoot(): void {
    const v = this.vary();
    this.tone('sawtooth', 560 * v, 300 * v, 0.14, 0.035);
  }

  wardenBlast(): void {
    this.tone('sawtooth', 120, 44, 0.6, 0.11);
    this.noise(0.5, 0.1, 'lowpass', 800, 120);
  }

  hurt(): void {
    this.tone('sawtooth', 180, 60, 0.3, 0.13);
    this.noise(0.22, 0.09, 'lowpass', 800, 180);
  }

  dash(): void {
    this.noise(0.22, 0.09, 'bandpass', 380, 1800, 0, 1.3);
    this.tone('sine', 300, 760, 0.16, 0.04);
  }

  pickup(pitchStep = 0): void {
    const v = this.vary() * (1 + Math.min(pitchStep, 8) * 0.045);
    this.tone('triangle', 660 * v, 980 * v, 0.09, 0.04);
  }

  heal(): void {
    this.tone('triangle', 520, 780, 0.14, 0.05);
    this.tone('triangle', 780, 1100, 0.18, 0.045, 0.09);
  }

  geodeHit(): void {
    const v = this.vary();
    this.tone('square', 620 * v, 420 * v, 0.06, 0.028);
  }

  geodeBreak(): void {
    this.noise(0.3, 0.09, 'highpass', 800, 2400);
    this.tone('triangle', 1100, 1650, 0.16, 0.05);
    this.tone('triangle', 1480, 2000, 0.22, 0.04, 0.07);
  }

  waveStart(): void {
    this.tone('sine', 88, 132, 0.55, 0.06, 0, 0.15);
    this.tone('triangle', 262, 392, 0.4, 0.035, 0.08);
  }

  bossWarn(): void {
    this.tone('sawtooth', 74, 42, 1.0, 0.11, 0, 0.12);
    this.noise(0.9, 0.07, 'lowpass', 420, 90, 0, 0.8);
  }

  waveCleared(): void {
    this.tone('triangle', 523, 659, 0.16, 0.045);
    this.tone('triangle', 659, 784, 0.22, 0.04, 0.1);
  }

  levelUp(): void {
    const notes = [523, 659, 784, 1047];
    notes.forEach((note, index) => {
      this.tone('triangle', note, note * 1.01, 0.16, 0.055, index * 0.085, 0.01);
    });
  }

  gameOver(): void {
    const notes = [392, 311, 233, 155];
    notes.forEach((note, index) => {
      this.tone('sawtooth', note, note * 0.97, 0.55, 0.09, index * 0.18, 0.03);
    });
  }

  orbital(): void {
    const v = this.vary();
    this.tone('triangle', 1320 * v, 920 * v, 0.05, 0.02);
  }

  nova(): void {
    this.tone('sine', 150, 48, 0.5, 0.13, 0, 0.02);
    this.tone('triangle', 720, 240, 0.3, 0.045, 0.02);
    this.noise(0.42, 0.08, 'lowpass', 1500, 180);
  }

  zap(): void {
    const v = this.vary();
    this.tone('sawtooth', 1400 * v, 320 * v, 0.1, 0.042);
    this.tone('square', 880 * v, 1760 * v, 0.07, 0.026, 0.02);
    this.noise(0.11, 0.045, 'bandpass', 2400, 900, 0, 1.6);
  }

  missile(): void {
    const v = this.vary();
    this.noise(0.3, 0.055, 'bandpass', 480 * v, 1700 * v, 0, 1.2);
    this.tone('sawtooth', 220 * v, 440 * v, 0.24, 0.032);
  }

  explosion(): void {
    const v = this.vary();
    this.noise(0.36, 0.1, 'lowpass', 1300 * v, 160);
    this.tone('sine', 112 * v, 40, 0.3, 0.09);
  }

  weaponUnlock(): void {
    const notes = [392, 523, 659, 988];
    notes.forEach((note, index) => {
      this.tone('triangle', note, note * 1.01, 0.24, 0.05, index * 0.075, 0.01);
    });
  }

  sanctuary(): void {
    const notes = [523, 659, 784, 1047, 1319];
    notes.forEach((note, index) => {
      this.tone('triangle', note, note * 1.01, 0.32, 0.05, index * 0.07, 0.02);
    });
    this.noise(0.55, 0.035, 'highpass', 1300, 3400, 0.04);
  }

  regionEnter(): void {
    this.tone('sine', 349, 523, 0.55, 0.034, 0, 0.12);
    this.tone('triangle', 523, 659, 0.5, 0.024, 0.1, 0.12);
  }

  portal(): void {
    this.noise(0.85, 0.1, 'bandpass', 260, 2800, 0, 1.25);
    this.tone('sine', 164, 784, 0.8, 0.075, 0, 0.06);
    this.tone('triangle', 392, 587, 0.5, 0.04, 0.14, 0.02);
    const notes = [523, 784, 1047];
    notes.forEach((note, index) => {
      this.tone('triangle', note, note * 1.015, 0.34, 0.05, 0.22 + index * 0.085, 0.01);
    });
  }

  dispose(): void {
    void this.context?.close();
    this.context = null;
    this.master = null;
    this.noiseBuffer = null;
    this.unlocked = false;
  }
}
