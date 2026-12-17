(() => {
  'use strict';

  class TableAudio {
    constructor() {
      this.context = null;
      this.enabled = false;
      this.voices = new Set();
    }

    async enable(enabled) {
      this.enabled = enabled;
      if (!enabled) {
        this.pause();
        return true;
      }
      try {
        const AudioContext = globalThis.AudioContext || globalThis.webkitAudioContext;
        if (!AudioContext) throw new Error('Web Audio is unavailable');
        this.context ||= new AudioContext();
        await this.context.resume();
        return this.enabled;
      } catch {
        this.enabled = false;
        return false;
      }
    }

    play(kind) {
      if (!this.enabled || this.context?.state !== 'running' || document.hidden) return;
      const phrases = {
        X: [392], O: [523.25], orbit: [330, 440], hint: [587.33],
        win: [392, 493.88, 587.33, 783.99], loss: [392, 349.23, 293.66], draw: [440, 523.25]
      };
      const notes = phrases[kind] || phrases.X;
      const start = this.context.currentTime;
      notes.forEach((frequency, index) => {
        if (this.voices.size >= 12) return;
        const oscillator = this.context.createOscillator();
        const envelope = this.context.createGain();
        const at = start + index * 0.095;
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(frequency, at);
        oscillator.frequency.exponentialRampToValueAtTime(frequency * 0.99, at + 0.2);
        envelope.gain.setValueAtTime(0, at);
        envelope.gain.linearRampToValueAtTime(0.08, at + 0.008);
        envelope.gain.exponentialRampToValueAtTime(0.001, at + 0.25);
        oscillator.connect(envelope);
        envelope.connect(this.context.destination);
        this.voices.add(oscillator);
        oscillator.onended = () => {
          this.voices.delete(oscillator);
          oscillator.disconnect();
          envelope.disconnect();
        };
        oscillator.start(at);
        oscillator.stop(at + 0.28);
      });
    }

    pause() {
      for (const voice of this.voices) {
        try { voice.stop(); } catch { /* A scheduled note may have just ended. */ }
      }
      this.voices.clear();
    }
  }

  (globalThis.TTR ??= {}).TableAudio = TableAudio;
})();
