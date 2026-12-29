import type { FrameStore } from './frames'
import { clamp, frameAt, mix, REST_FRAMES } from './timeline'

const PHOTO_WIDTH = 1344
const PHOTO_HEIGHT = 768
const WIDE_LAYOUT = 900
const ZOOMED_STOP = 4

type Box = { height: number; width: number; x: number; y: number }

type Elements = {
  canvas: HTMLCanvasElement
  /** La foto y el nombre estáticos: su CSS define dónde los dibuja el canvas. */
  image: HTMLElement
  name: HTMLElement
  nameWidth: number
  stage: HTMLElement
}

const smooth = (t: number) => t * t * (3 - 2 * t)

export function createRenderer(elements: Elements, frames: FrameStore) {
  const { canvas, image, name, nameWidth, stage } = elements
  const context = canvas.getContext('2d', { alpha: false })!
  const nameLayer = document.createElement('canvas')
  const cutLayer = document.createElement('canvas')
  const cutContext = cutLayer.getContext('2d')!
  let width = 0
  let height = 0
  let photo: Box = { height: 0, width: 0, x: 0, y: 0 }
  let nameBottom = 0

  const relativeBox = (element: HTMLElement): Box => {
    const origin = stage.getBoundingClientRect()
    const rect = element.getBoundingClientRect()
    return {
      height: rect.height,
      width: rect.width,
      x: rect.left - origin.left,
      y: rect.top - origin.top,
    }
  }

  function measure() {
    width = stage.clientWidth
    height = stage.clientHeight
    const density = Math.min(devicePixelRatio || 1, 1.5)
    for (const layer of [canvas, nameLayer, cutLayer]) {
      layer.width = width * density
      layer.height = height * density
      layer.getContext('2d')!.setTransform(density, 0, 0, density, 0, 0)
    }

    photo = relativeBox(image)
    const box = relativeBox(name)
    nameBottom = Math.min(height, Math.ceil(box.y + box.height * 0.96))

    const text = nameLayer.getContext('2d')!
    const style = getComputedStyle(name)
    text.fillStyle = style.color
    text.font = `400 100px ${style.fontFamily}`
    text.translate(box.x, box.y + box.height * 0.88)
    text.scale(box.width / nameWidth, box.height / 100)
    text.fillText('BURGUESÍA', 0, 0)

    const isWide = width >= WIDE_LAYOUT
    const decodeWidth = Math.round((photo.width * 1.2 * density) / 32) * 32
    frames.setQuality({
      decodeWidth: isWide || decodeWidth >= 1200 ? undefined : decodeWidth,
      limit: isWide ? 64 : 56,
    })
  }

  function photoAt(progress: number): Box {
    const zoom = 0.3 * smooth(clamp(1 - Math.abs(progress - ZOOMED_STOP)))
    const isWide = width >= WIDE_LAYOUT
    const base = photo.width / PHOTO_WIDTH
    const scale = base * (1 + zoom)
    const centerX = photo.x + photo.width / 2 + (isWide ? 320 * base * zoom : 0)
    const y = isWide
      ? photo.y + 400 * base - (400 + 100 * zoom) * scale
      : photo.y + 660 * (base - scale)
    return {
      height: PHOTO_HEIGHT * scale,
      width: PHOTO_WIDTH * scale,
      x: centerX - (PHOTO_WIDTH / 2) * scale,
      y,
    }
  }

  function drawPhoto(bitmap: ImageBitmap, box: Box, alpha = 1) {
    context.globalAlpha = alpha
    context.drawImage(bitmap, box.x, box.y, box.width, box.height)
    context.globalAlpha = 1
  }

  function fadeEdges({ height: h, width: w, x, y }: Box, topFade: number) {
    const fade = (from: [number, number], to: [number, number], area: Box) => {
      const gradient = context.createLinearGradient(...from, ...to)
      gradient.addColorStop(0, '#000')
      gradient.addColorStop(1, 'rgba(0, 0, 0, 0)')
      context.fillStyle = gradient
      context.fillRect(area.x, area.y, area.width, area.height)
    }
    const right = x + w
    const bottom = y + h
    fade([x - 1, 0], [x + w * 0.2, 0], { height: h + 4, width: w * 0.2 + 2, x: x - 2, y: y - 2 })
    fade([right + 1, 0], [x + w * 0.86, 0], {
      height: h + 4,
      width: w * 0.14 + 3,
      x: x + w * 0.86,
      y: y - 2,
    })
    fade([0, bottom + 1], [0, y + h * 0.84], {
      height: h * 0.16 + 3,
      width: w + 4,
      x: x - 2,
      y: y + h * 0.84,
    })
    fade([0, y - 1], [0, y + topFade], { height: topFade + 2, width: w + 4, x: x - 2, y: y - 2 })
  }

  function drawName(alpha: number, box: Box, mask?: ImageBitmap) {
    let layer = nameLayer
    if (mask) {
      cutContext.globalCompositeOperation = 'copy'
      cutContext.drawImage(nameLayer, 0, 0, width, height)
      cutContext.globalCompositeOperation = 'destination-out'
      cutContext.drawImage(mask, box.x, box.y, box.width, box.height)
      layer = cutLayer
    }
    context.save()
    context.beginPath()
    context.rect(0, 0, width, nameBottom)
    context.clip()
    context.globalAlpha = alpha
    context.globalCompositeOperation = 'lighten'
    context.drawImage(layer, 0, 0, width, height)
    context.restore()
  }

  function draw(progress: number, sharpness: number) {
    const position = frameAt(progress)
    const pair = frames.around(position)
    if (!pair || !width) return false

    const box = photoAt(progress)
    context.fillStyle = '#000'
    context.fillRect(0, 0, width, height)
    drawPhoto(pair.before, box)
    if (pair.t) drawPhoto(pair.after, box, pair.t)

    const stop = Math.round(progress)
    const still = frames.stills.get(stop)
    const stillAlpha = sharpness * clamp(1 - Math.abs(position - REST_FRAMES[stop]) / 1.2)
    if (still && stillAlpha > 0) drawPhoto(still, box, stillAlpha)

    fadeEdges(box, box.height * mix(0.15, 0.03, clamp((progress - 5.55) / 0.4)))

    const nameAlpha = 1 - clamp((progress - 0.5) / 0.4)
    if (nameAlpha > 0) {
      drawName(nameAlpha, box, progress > 0.02 ? frames.masks.get(pair.nearest) : undefined)
    }
    return true
  }

  return { draw, measure }
}
