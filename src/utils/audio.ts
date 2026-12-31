// Voice Narrator (English Default + Indonesian Option) & Offline Web Audio SFX

class SoundManager {
  private ctx: AudioContext | null = null;
  private ambientTimer: number | null = null;
  public voiceEnabled = true;
  public voiceLang: 'en' | 'id' = 'en';
  public sfxEnabled = true;

  private getCtx(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock() {
    this.getCtx();
    if ('speechSynthesis' in window) {
      window.speechSynthesis.getVoices();
    }
  }

  public vibrate(pattern: number | number[] = 35) {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(pattern);
      } catch {
        // ignore on unsupported devices
      }
    }
  }

  public speak(text: string, onEnd?: () => void) {
    if (!this.voiceEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      if (onEnd) setTimeout(onEnd, 350);
      return;
    }

    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      const isEn = this.voiceLang === 'en';
      utter.lang = isEn ? 'en-US' : 'id-ID';
      utter.rate = isEn ? 0.94 : 0.96;
      utter.pitch = 0.92;

      const voices = window.speechSynthesis.getVoices();
      if (isEn) {
        const enVoice =
          voices.find((v) => v.lang === 'en-US' && v.name.toLowerCase().includes('google')) ||
          voices.find((v) => v.lang === 'en-GB' && v.name.toLowerCase().includes('google')) ||
          voices.find((v) => v.lang.toLowerCase().startsWith('en-us')) ||
          voices.find((v) => v.lang.toLowerCase().startsWith('en'));
        if (enVoice) utter.voice = enVoice;
      } else {
        const indoVoice =
          voices.find((v) => v.lang.toLowerCase().startsWith('id')) ||
          voices.find((v) => v.name.toLowerCase().includes('indonesia'));
        if (indoVoice) utter.voice = indoVoice;
      }

      let finished = false;
      const done = () => {
        if (!finished) {
          finished = true;
          onEnd?.();
        }
      };

      const estMs = Math.max(2200, text.length * 82);
      const fallback = window.setTimeout(done, estMs);

      utter.onend = () => {
        clearTimeout(fallback);
        done();
      };
      utter.onerror = () => {
        clearTimeout(fallback);
        done();
      };

      window.speechSynthesis.speak(utter);
    } catch {
      onEnd?.();
    }
  }

  public stopSpeech() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  public playTap() {
    if (!this.sfxEnabled) return;
    const ctx = this.getCtx();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(300, ctx.currentTime + 0.06);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.06);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.065);
  }

  public playNightHowl() {
    if (!this.sfxEnabled) return;
    const ctx = this.getCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(440, now + 0.55);
    osc.frequency.exponentialRampToValueAtTime(370, now + 1.2);
    osc.frequency.exponentialRampToValueAtTime(190, now + 1.8);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.35);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.85);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 1.9);
  }

  public playMorningBell() {
    if (!this.sfxEnabled) return;
    const ctx = this.getCtx();
    if (!ctx) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const t = ctx.currentTime + i * 0.14;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.12, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.68);
    });
  }

  public playTick(urgent = false) {
    if (!this.sfxEnabled) return;
    const ctx = this.getCtx();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = urgent ? 'square' : 'sine';
    osc.frequency.setValueAtTime(urgent ? 880 : 620, ctx.currentTime);
    gain.gain.setValueAtTime(urgent ? 0.08 : 0.04, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.07);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.075);
  }

  public playVictory() {
    if (!this.sfxEnabled) return;
    const ctx = this.getCtx();
    if (!ctx) return;
    const chord = [440, 554.37, 659.25, 880];
    chord.forEach((freq, idx) => {
      const t = ctx.currentTime + idx * 0.1;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.13, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.95);
    });
  }

  public startNightMasking(enabled: boolean) {
    this.stopNightMasking();
    if (!enabled || !this.sfxEnabled) return;
    const pulse = () => {
      const ctx = this.getCtx();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(85, now + 0.12);
      gain.gain.setValueAtTime(0.045, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.14);
    };
    pulse();
    this.ambientTimer = window.setInterval(pulse, 900);
  }

  public stopNightMasking() {
    if (this.ambientTimer !== null) {
      clearInterval(this.ambientTimer);
      this.ambientTimer = null;
    }
  }
}

export const sound = new SoundManager();
