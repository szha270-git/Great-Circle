// Lightweight procedural Web Audio API soundscape (zero external audio files).
// Unlocks cleanly on first user tap/click for iOS Safari compatibility.

let audioCtx: AudioContext | null = null;
let isMuted = false;

function ensureContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctx) return null;

  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function unlockAudio(): void {
  ensureContext();
}

export function setAudioMuted(muted: boolean): void {
  isMuted = muted;
}

export function getAudioMuted(): boolean {
  return isMuted;
}

/**
 * Soft mechanical split-flap clack on month rollover.
 */
export function playFlapClack(): void {
  if (isMuted) return;
  const ctx = ensureContext();
  if (!ctx || ctx.state !== 'running') return;

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = 'triangle';
  osc.frequency.setValueAtTime(190, now);
  osc.frequency.exponentialRampToValueAtTime(68, now + 0.045);

  gain.gain.setValueAtTime(0.08, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.06);
}

/**
 * Gentle two-tone cabin chime when opening a route or completing a tutorial step.
 */
export function playCabinChime(): void {
  if (isMuted) return;
  const ctx = ensureContext();
  if (!ctx || ctx.state !== 'running') return;

  const now = ctx.currentTime;
  const notes = [659.25, 830.61]; // E5 -> G#5

  notes.forEach((freq, idx) => {
    const start = now + idx * 0.095;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(0.06, start + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0008, start + 0.32);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.35);
  });
}

/**
 * Muted radar ping when a major Operations Dispatch modal triggers.
 */
export function playRadarPing(): void {
  if (isMuted) return;
  const ctx = ensureContext();
  if (!ctx || ctx.state !== 'running') return;

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = 'sine';
  osc.frequency.setValueAtTime(987.77, now); // B5
  osc.frequency.exponentialRampToValueAtTime(880, now + 0.25);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.075, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.42);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.45);
}

let lastOverflowChimeMs = 0;
const OVERFLOW_CHIME_COOLDOWN_MS = 5000;

/**
 * Subtle aviation caution chime when a Rush-mode airport enters critical overflow (>75%).
 * Throttled so fast-forward never spams audio alerts.
 */
export function playOverflowWarningChime(): void {
  if (isMuted) return;
  const nowMs = Date.now();
  if (nowMs - lastOverflowChimeMs < OVERFLOW_CHIME_COOLDOWN_MS) return;

  const ctx = ensureContext();
  if (!ctx || ctx.state !== 'running') return;
  lastOverflowChimeMs = nowMs;

  const now = ctx.currentTime;
  const tones = [740, 587.33]; // F#5 -> D5 caution cadence

  tones.forEach((freq, idx) => {
    const start = now + idx * 0.13;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(0.055, start + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0008, start + 0.18);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.2);
  });
}
