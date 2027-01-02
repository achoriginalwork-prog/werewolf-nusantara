// 3-Layer Offline Voice Narrator (Bundled MP3 + Native Android TTS + Web Speech) & Web Audio SFX
import { Capacitor } from '@capacitor/core';
import { TextToSpeech } from '@capacitor-community/text-to-speech';

class SoundManager {
  private ctx: AudioContext | null = null;
  private ambientTimer: number | null = null;
  private currentAudio: HTMLAudioElement | null = null;
  private speechToken = 0;

  public voiceEnabled = true;
  public voiceLang: 'en' | 'id' = 'id';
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
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.getVoices();
      } catch {
        // ignore
      }
    }
  }

  public vibrate(pattern: number | number[] = 35) {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(pattern);
      } catch {
        // ignore
      }
    }
  }

  public stopSpeech() {
    this.speechToken++;
    if (this.currentAudio) {
      try {
        this.currentAudio.pause();
        this.currentAudio.currentTime = 0;
      } catch {
        // ignore
      }
      this.currentAudio = null;
    }
    if (Capacitor.isNativePlatform()) {
      TextToSpeech.stop().catch(() => {});
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }

  public speak(text: string, onEnd?: () => void, voiceKey?: string) {
    this.stopSpeech();
    const myToken = this.speechToken;

    if (!this.voiceEnabled) {
      if (onEnd) setTimeout(() => myToken === this.speechToken && onEnd(), 350);
      return;
    }

    let finished = false;
    const finishOnce = () => {
      if (!finished && myToken === this.speechToken) {
        finished = true;
        onEnd?.();
      }
    };

    // LAYER 1: Pre-bundled Offline MP3 Voice-Over (100% works on ALL Android APKs & Browsers!)
    if (voiceKey && typeof Audio !== 'undefined') {
      const mp3Url = `/voices/${this.voiceLang}/${voiceKey}.mp3`;
      const audio = new Audio(mp3Url);
      audio.volume = 1.0;
      this.currentAudio = audio;

      let safetyTimer = window.setTimeout(
        finishOnce,
        Math.max(12000, text.length * 140)
      );

      audio.onloadedmetadata = () => {
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          clearTimeout(safetyTimer);
          safetyTimer = window.setTimeout(
            finishOnce,
            Math.ceil(audio.duration * 1000) + 1500
          );
        }
      };

      audio.onended = () => {
        clearTimeout(safetyTimer);
        finishOnce();
      };

      audio.onerror = () => {
        clearTimeout(safetyTimer);
        if (myToken !== this.speechToken) return;
        this.speakFallbackTts(text, myToken, finishOnce);
      };

      audio.play().catch(() => {
        clearTimeout(safetyTimer);
        if (myToken !== this.speechToken) return;
        this.speakFallbackTts(text, myToken, finishOnce);
      });
      return;
    }

    this.speakFallbackTts(text, myToken, finishOnce);
  }

  private speakFallbackTts(text: string, myToken: number, finishOnce: () => void) {
    const isEn = this.voiceLang === 'en';
    const langCode = isEn ? 'en-US' : 'id-ID';
    const safetyTimer = window.setTimeout(finishOnce, Math.max(2600, text.length * 95));

    // LAYER 2: Native Android TextToSpeech via Capacitor Plugin
    if (Capacitor.isNativePlatform()) {
      TextToSpeech.speak({
        text,
        lang: langCode,
        rate: 0.96,
        pitch: 0.95,
        volume: 1.0,
      })
        .then(() => {
          clearTimeout(safetyTimer);
          if (myToken === this.speechToken) finishOnce();
        })
        .catch(() => {
          clearTimeout(safetyTimer);
          if (myToken === this.speechToken) finishOnce();
        });
      return;
    }

    // LAYER 3: Web Speech API for Desktop Browsers
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = langCode;
        utter.rate = 0.95;
        utter.pitch = 0.93;

        const voices = window.speechSynthesis.getVoices();
        const match = isEn
          ? voices.find((v) => v.lang.toLowerCase().startsWith('en'))
          : voices.find((v) => v.lang.toLowerCase().startsWith('id'));
        if (match) utter.voice = match;

        utter.onend = () => {
          clearTimeout(safetyTimer);
          finishOnce();
        };
        utter.onerror = () => {
          clearTimeout(safetyTimer);
          finishOnce();
        };

        window.speechSynthesis.speak(utter);
        return;
      } catch {
        // fall through
      }
    }

    clearTimeout(safetyTimer);
    setTimeout(finishOnce, 600);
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
