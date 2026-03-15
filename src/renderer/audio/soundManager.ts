/**
 * Sound Manager — Web Audio API wrapper for The Forge.
 *
 * V1: notification chime only. Ambient loops and theme sounds are post-V1.
 *
 * Ported from Pixel Agents (webview-ui/src/notificationSound.ts) with
 * master-volume control and mute/unmute support.
 */

// Two-note ascending chime: E5 -> E6
const NOTE_1_HZ = 659.25; // E5
const NOTE_2_HZ = 1318.51; // E6 (octave up)
const NOTE_1_START_SEC = 0;
const NOTE_2_START_SEC = 0.1;
const NOTE_DURATION_SEC = 0.18;
const DEFAULT_NOTE_VOLUME = 0.14;

let audioCtx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let masterVolume = 80; // 0-100
let muted = false;

/** Lazily initialize the AudioContext and master GainNode. */
function ensureContext(): { ctx: AudioContext; gain: GainNode } {
  if (!audioCtx) {
    audioCtx = new AudioContext();
  }
  if (!masterGain) {
    masterGain = audioCtx.createGain();
    masterGain.connect(audioCtx.destination);
    applyVolume();
  }
  return { ctx: audioCtx, gain: masterGain };
}

/** Apply the current masterVolume / muted state to the GainNode. */
function applyVolume(): void {
  if (!masterGain) return;
  masterGain.gain.value = muted ? 0 : masterVolume / 100;
}

/** Play a single oscillator note through the master gain. */
function playNote(ctx: AudioContext, gain: GainNode, freq: number, startOffset: number): void {
  const t = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const noteGain = ctx.createGain();

  osc.type = "sine";
  osc.frequency.setValueAtTime(freq, t);

  noteGain.gain.setValueAtTime(DEFAULT_NOTE_VOLUME, t);
  noteGain.gain.exponentialRampToValueAtTime(0.001, t + NOTE_DURATION_SEC);

  osc.connect(noteGain);
  noteGain.connect(gain);

  osc.start(t);
  osc.stop(t + NOTE_DURATION_SEC);
}

/**
 * Play the notification chime (E5 -> E6 ascending two-note).
 * Called when an agent enters "waiting" status.
 */
export async function playNotificationChime(): Promise<void> {
  try {
    const { ctx, gain } = ensureContext();
    if (ctx.state === "suspended") {
      await ctx.resume();
    }
    playNote(ctx, gain, NOTE_1_HZ, NOTE_1_START_SEC);
    playNote(ctx, gain, NOTE_2_HZ, NOTE_2_START_SEC);
  } catch {
    // Audio may not be available in the current environment
  }
}

/**
 * Set the master volume (0-100). Persisted in config by the caller.
 */
export function setMasterVolume(volume: number): void {
  masterVolume = Math.max(0, Math.min(100, volume));
  applyVolume();
}

/** Mute all audio output. */
export function mute(): void {
  muted = true;
  applyVolume();
}

/** Unmute audio output (restores previous volume). */
export function unmute(): void {
  muted = false;
  applyVolume();
}

/**
 * Call on first user interaction (click, keydown) to unlock the Web Audio
 * context. Required by browsers / Electron before audio can play.
 */
export function unlockAudio(): void {
  try {
    const { ctx } = ensureContext();
    if (ctx.state === "suspended") {
      ctx.resume();
    }
  } catch {
    // ignore
  }
}
