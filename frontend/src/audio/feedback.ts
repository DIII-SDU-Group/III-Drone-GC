// Short completion tones for long operator workflows (the OptiTrack
// body-alignment calibration): the operator is moving the aircraft by hand,
// not looking at the screen. Synthesised with the Web Audio API, so no asset
// is shipped; silent where audio is unavailable or blocked.

export type FeedbackTone = "success" | "failure";

type AudioContextConstructor = new () => AudioContext;

const TONES: Record<FeedbackTone, { frequency: number; startS: number; durationS: number }[]> = {
  // Rising two-note chime.
  success: [
    { frequency: 880, startS: 0, durationS: 0.18 },
    { frequency: 1320, startS: 0.2, durationS: 0.32 },
  ],
  // Falling, lower pair.
  failure: [
    { frequency: 440, startS: 0, durationS: 0.25 },
    { frequency: 294, startS: 0.28, durationS: 0.4 },
  ],
};

export function playFeedbackTone(tone: FeedbackTone): void {
  const scope = globalThis as unknown as {
    AudioContext?: AudioContextConstructor;
    webkitAudioContext?: AudioContextConstructor;
  };
  const Context = scope.AudioContext ?? scope.webkitAudioContext;
  if (!Context) {
    return;
  }
  try {
    const context = new Context();
    const start = context.currentTime;
    for (const note of TONES[tone]) {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = "sine";
      oscillator.frequency.value = note.frequency;
      gain.gain.setValueAtTime(0.0001, start + note.startS);
      gain.gain.exponentialRampToValueAtTime(0.3, start + note.startS + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + note.startS + note.durationS);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(start + note.startS);
      oscillator.stop(start + note.startS + note.durationS + 0.02);
    }
    const lastNote = TONES[tone][TONES[tone].length - 1];
    setTimeout(() => void context.close(), (lastNote.startS + lastNote.durationS + 0.2) * 1000);
  } catch {
    // Audio is a convenience; the on-screen result stands without it.
  }
}
