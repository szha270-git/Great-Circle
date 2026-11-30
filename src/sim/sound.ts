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

/**
 * Bright three-note archival chime when an achievement unlocks.
 */
export function playAchievementChime(): void {
  if (isMuted) return;
  const ctx = ensureContext();
  if (!ctx || ctx.state !== 'running') return;

  const now = ctx.currentTime;
  const notes = [523.25, 659.25, 783.99]; // C5 -> E5 -> G5

  notes.forEach((freq, idx) => {
    const start = now + idx * 0.085;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(0.065, start + 0.016);
    gain.gain.exponentialRampToValueAtTime(0.0008, start + 0.34);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.36);
  });
}

/**
 * Tactile brass crank clack followed by capsule reveal chime for the Logbook Dispenser.
 */
export function playDispenserTurn(): void {
  if (isMuted) return;
  const ctx = ensureContext();
  if (!ctx || ctx.state !== 'running') return;

  const now = ctx.currentTime;
  // 3 rapid mechanical ratchet clicks
  [0, 0.09, 0.19].forEach((offset, i) => {
    const start = now + offset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220 + i * 35, start);
    osc.frequency.exponentialRampToValueAtTime(75, start + 0.04);

    gain.gain.setValueAtTime(0.085, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.05);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.055);
  });

  // Warm bell chime on capsule drop
  const bellStart = now + 0.34;
  const bell = ctx.createOscillator();
  const bellGain = ctx.createGain();
  bell.type = 'sine';
  bell.frequency.setValueAtTime(880, bellStart);
  bell.frequency.exponentialRampToValueAtTime(1046.5, bellStart + 0.08);
  bellGain.gain.setValueAtTime(0.0001, bellStart);
  bellGain.gain.linearRampToValueAtTime(0.07, bellStart + 0.015);
  bellGain.gain.exponentialRampToValueAtTime(0.0008, bellStart + 0.42);
  bell.connect(bellGain);
  bellGain.connect(ctx.destination);
  bell.start(bellStart);
  bell.stop(bellStart + 0.45);
}

/**
 * Crisp, quiet mechanical detent tick when a route drag magnetically snaps onto an airport.
 */
export function playMagneticSnapTick(): void {
  if (isMuted) return;
  const ctx = ensureContext();
  if (!ctx || ctx.state !== 'running') return;

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = 'triangle';
  osc.frequency.setValueAtTime(1180, now);
  osc.frequency.exponentialRampToValueAtTime(420, now + 0.018);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.038, now + 0.003);
  gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.022);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.026);
}

/**
 * Soft archival paper-and-rubber ink-stamp thud when pinning a city stamp in the Logbook.
 */
export function playStampThud(): void {
  if (isMuted) return;
  const ctx = ensureContext();
  if (!ctx || ctx.state !== 'running') return;

  const now = ctx.currentTime;

  // Low muffled rubber-on-paper body thud
  const body = ctx.createOscillator();
  const bodyGain = ctx.createGain();
  body.type = 'sine';
  body.frequency.setValueAtTime(145, now);
  body.frequency.exponentialRampToValueAtTime(52, now + 0.075);

  bodyGain.gain.setValueAtTime(0.0001, now);
  bodyGain.gain.linearRampToValueAtTime(0.11, now + 0.006);
  bodyGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.09);

  body.connect(bodyGain);
  bodyGain.connect(ctx.destination);
  body.start(now);
  body.stop(now + 0.095);

  // Subtle crisp wooden handle tap transient
  const tap = ctx.createOscillator();
  const tapGain = ctx.createGain();
  tap.type = 'triangle';
  tap.frequency.setValueAtTime(560, now);
  tap.frequency.exponentialRampToValueAtTime(190, now + 0.022);

  tapGain.gain.setValueAtTime(0.045, now);
  tapGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.028);

  tap.connect(tapGain);
  tapGain.connect(ctx.destination);
  tap.start(now);
  tap.stop(now + 0.032);
}
