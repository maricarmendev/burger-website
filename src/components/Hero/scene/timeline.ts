export const FRAME_COUNT = 224

/** Cuadro en el que cada ingrediente ya se asentó: uno por frase. */
export const REST_FRAMES = [0, 40, 80, 110, 126, 180, 223]

export const LAST_STOP = REST_FRAMES.length - 1

export const TRAVEL_MS = [950, 1050, 1050, 800, 1200, 1050]

export const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value))

export const mix = (from: number, to: number, t: number) => from + (to - from) * t

/** `progress` se mide en paradas: 0 es la primera frase, `LAST_STOP` la última. */
export function frameAt(progress: number) {
  const p = clamp(progress, 0, LAST_STOP)
  const stop = Math.min(LAST_STOP - 1, Math.floor(p))
  return mix(REST_FRAMES[stop], REST_FRAMES[stop + 1], p - stop)
}
