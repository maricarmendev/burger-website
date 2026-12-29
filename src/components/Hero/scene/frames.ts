import { FRAME_COUNT, LAST_STOP, REST_FRAMES } from './timeline'

const MASK_COUNT = 48
const MAX_DOWNLOADS = 6
const MAX_DECODES = 3
const PREVIEW_WIDTH = 672

const range = (length: number) => Array.from({ length }, (_, i) => i)

const decode = (blob: Blob, width?: number) =>
  width
    ? createImageBitmap(blob, { resizeQuality: 'high', resizeWidth: width }).catch(() =>
        createImageBitmap(blob),
      )
    : createImageBitmap(blob)

type Options = {
  onChange: () => void
  stillsOnly: boolean
}

export type FrameStore = ReturnType<typeof createFrameStore>

/**
 * Guarda los cuadros comprimidos y mantiene decodificados solo los cercanos:
 * los 224 a resolución completa ocuparían casi 1 GB de memoria.
 */
export function createFrameStore({ onChange, stillsOnly }: Options) {
  const abort = new AbortController()
  const blobs = new Map<number, Blob>()
  const previews = new Map<number, ImageBitmap>()
  const full = new Map<number, ImageBitmap>()
  const masks = new Map<number, ImageBitmap>()
  const stills = new Map<number, ImageBitmap>()
  const decoding = new Set<number>()
  let wanted: number[] = []
  let planKey = ''
  let decodeWidth: number | undefined
  let limit = 64

  const fetchBlob = async (path: string) => {
    const response = await fetch(`/hero/${path}.webp`, { signal: abort.signal })
    if (!response.ok) throw new Error(`${path}: ${response.status}`)
    return response.blob()
  }

  const keep = (map: Map<number, ImageBitmap>, key: number, bitmap: ImageBitmap) => {
    if (abort.signal.aborted) {
      bitmap.close()
      return
    }
    map.set(key, bitmap)
    onChange()
  }

  const pump = () => {
    while (decoding.size < MAX_DECODES && !abort.signal.aborted) {
      const frame = wanted.find((i) => blobs.has(i) && !full.has(i) && !decoding.has(i))
      if (frame === undefined) return
      decoding.add(frame)
      decode(blobs.get(frame)!, decodeWidth)
        .then((bitmap) => {
          if (wanted.includes(frame)) keep(full, frame, bitmap)
          else bitmap.close()
        })
        .catch(() => blobs.delete(frame))
        .finally(() => {
          decoding.delete(frame)
          pump()
        })
    }
  }

  const loadFrame = async (i: number) => {
    const blob = await fetchBlob(`frames/${i}`)
    blobs.set(i, blob)
    pump()
    if (i % 4 === 0 || i === FRAME_COUNT - 1) keep(previews, i, await decode(blob, PREVIEW_WIDTH))
  }
  const loadMask = async (i: number) => keep(masks, i, await decode(await fetchBlob(`masks/${i}`)))
  const loadStill = async (i: number) =>
    keep(stills, i, await decode(await fetchBlob(`stills/${i}`)))

  // De lo grueso a lo fino: con 1 de cada 8 cuadros ya se puede recorrer toda la escena.
  const every = (step: number, skip?: number) =>
    range(FRAME_COUNT).filter((i) => i % step === 0 && (!skip || i % skip !== 0))
  const load = async () => {
    const frame = (i: number) => () => loadFrame(i)
    const stillTasks = range(LAST_STOP + 1).map((i) => () => loadStill(i))
    const tasks = stillsOnly
      ? [...REST_FRAMES.map(frame), ...stillTasks]
      : [
          ...[...every(8), FRAME_COUNT - 1].map(frame),
          ...stillTasks,
          ...range(MASK_COUNT).map((i) => () => loadMask(i)),
          ...every(4, 8).map(frame),
          ...every(2, 4).map(frame),
          ...every(1, 2)
            .filter((i) => i !== FRAME_COUNT - 1)
            .map(frame),
        ]
    const worker = async () => {
      while (tasks.length && !abort.signal.aborted) {
        // Un cuadro que no llega se suple con sus vecinos.
        await tasks.shift()!().catch(() => {})
      }
    }
    await Promise.all(range(MAX_DOWNLOADS).map(worker))
  }
  void load()

  const get = (i: number) => full.get(i) ?? previews.get(i)

  return {
    masks,
    stills,

    around(position: number) {
      let before = Math.floor(position)
      let after = Math.ceil(position)
      while (before >= 0 && !get(before)) before--
      while (after < FRAME_COUNT && !get(after)) after++

      if (before < 0 && after >= FRAME_COUNT) return null
      if (before < 0) before = after
      if (after >= FRAME_COUNT) after = before

      const gap = after - before
      let t = gap ? (position - before) / gap : 0
      if (gap > 3) t = Math.round(t)
      return { after: get(after)!, before: get(before)!, nearest: t < 0.5 ? before : after, t }
    },

    prepare(position: number, target: number) {
      const from = Math.round(position)
      const to = Math.round(target)
      const key = from === to ? `rest-${from}` : `${to}-${from >> 3}`
      if (key === planKey) return
      planKey = key

      const plan = new Set<number>()
      const step = Math.max(1, Math.ceil(Math.abs(to - from) / limit))
      const direction = to >= from ? step : -step
      for (let i = from; direction > 0 ? i <= to : i >= to; i += direction) plan.add(i)
      plan.add(to)

      const next = REST_FRAMES.find((i) => i > to) ?? to
      const previous = REST_FRAMES.filter((i) => i < to).at(-1) ?? 0
      for (let i = to; i <= next && plan.size < limit; i++) plan.add(i)
      for (let i = to; i >= previous && plan.size < limit + 20; i--) plan.add(i)

      wanted = [...plan]
      for (const [i, bitmap] of full) {
        if (plan.has(i) || Math.abs(i - from) <= 4) continue
        bitmap.close()
        full.delete(i)
      }
      pump()
    },

    setQuality(options: { decodeWidth?: number; limit: number }) {
      decodeWidth = options.decodeWidth
      limit = options.limit
      planKey = ''
    },

    destroy() {
      abort.abort()
      for (const map of [previews, full, masks, stills]) {
        map.forEach((bitmap) => bitmap.close())
        map.clear()
      }
    },
  }
}
