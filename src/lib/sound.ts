let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

function playTone(
  ctx: AudioContext,
  frequency: number,
  startOffset: number,
  duration: number,
  volume = 0.22
): void {
  const now = ctx.currentTime + startOffset;
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();

  oscillator.type = 'sine';
  oscillator.frequency.setValueAtTime(frequency, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  oscillator.connect(gain);
  gain.connect(ctx.destination);

  oscillator.start(now);
  oscillator.stop(now + duration + 0.02);
}

export async function unlockAudio(): Promise<void> {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
  } catch {
    // El navegador puede bloquear resume hasta la próxima interacción del usuario
  }
}

export async function playUnlockChime(): Promise<void> {
  await unlockAudio();
  const ctx = getAudioContext();
  if (!ctx || ctx.state !== 'running') return;
  try {
    playTone(ctx, 659.25, 0, 0.14, 0.12);
    playTone(ctx, 880, 0.12, 0.18, 0.12);
  } catch {
    // Ignorar error de reproducción
  }
}

export async function playNewOrderSound(): Promise<void> {
  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.vibrate === 'function'
  ) {
    try {
      navigator.vibrate([200, 100, 200]);
    } catch {
      // Ignorar si vibración no está permitida
    }
  }

  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    if (ctx.state !== 'running') return;

    // Timbre limpio de 3 notas para cocina (C6 -> E6 -> G6)
    playTone(ctx, 1046.5, 0, 0.18, 0.24);
    playTone(ctx, 1318.5, 0.16, 0.18, 0.24);
    playTone(ctx, 1567.98, 0.32, 0.32, 0.26);
  } catch {
    // Ignorar fallo si el navegador bloqueó el audio temporalmente
  }
}
