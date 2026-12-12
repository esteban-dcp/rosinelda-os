/** Aviso sonoro opcional de cocina: tono corto generado con WebAudio (sin archivos), preferencia en localStorage. */

export const SOUND_KEY = "rs_cocina_sound";
/** Evento propio para avisar a la pestaña actual (el evento "storage" solo salta en las demás). */
export const SOUND_EVENT = "rs-cocina-sound";

/** Apagado por defecto: solo "1" lo enciende. */
export const parseSoundPref = (raw: string | null): boolean => raw === "1";

export type Note = { freq: number; start: number; dur: number };

/** Campanilla de dos notas (La5 -> Mi6), 0,5 s en total. Tiempos en segundos desde el inicio. */
export const CHIME: readonly Note[] = [
  { freq: 880, start: 0, dur: 0.22 },
  { freq: 1318.5, start: 0.16, dur: 0.34 },
];

type AudioCtor = typeof AudioContext;

/** Crea el AudioContext (debe llamarse desde un gesto del usuario, por la política de autoplay). */
export function createAudioContext(): AudioContext | null {
  const w = window as unknown as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor };
  const Ctor = w.AudioContext ?? w.webkitAudioContext;
  try {
    return Ctor ? new Ctor() : null;
  } catch {
    return null;
  }
}

/** Reproduce la campanilla. Silencioso si el navegador la bloquea. */
export function playChime(ctx: AudioContext): void {
  void ctx.resume().catch(() => undefined);
  const t0 = ctx.currentTime + 0.02;
  for (const n of CHIME) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = n.freq;
    gain.gain.setValueAtTime(0.0001, t0 + n.start);
    gain.gain.exponentialRampToValueAtTime(0.25, t0 + n.start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + n.start + n.dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t0 + n.start);
    osc.stop(t0 + n.start + n.dur + 0.05);
  }
}
