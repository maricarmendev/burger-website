import { createFrameStore } from './frames'
import { createRenderer } from './renderer'
import { createSceneScroll } from './scroll'
import { clamp, frameAt } from './timeline'

type Options = {
  canvas: HTMLCanvasElement
  image: HTMLElement
  name: HTMLElement
  nameWidth: number
  onPhraseChange: (phrase: null | number) => void
  onStopChange: (stop: number) => void
  section: HTMLElement
  stage: HTMLElement
}

export function createHeroScene(options: Options) {
  const { canvas, name, onPhraseChange, onStopChange, section, stage } = options
  const abort = new AbortController()
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  let isDirty = true
  let sharpness = 0
  let lastProgress = -1
  let lastTime = 0
  let phrase: null | number = 0
  let stop = 0
  let request = 0

  const frames = createFrameStore({
    onChange: () => {
      isDirty = true
    },
    stillsOnly: reducedMotion.matches,
  })
  const renderer = createRenderer(options, frames)
  const scroll = createSceneScroll(reducedMotion, abort.signal)

  const measure = () => {
    renderer.measure()
    scroll.resize(section.offsetHeight, stage.clientHeight)
    isDirty = true
  }
  const observer = new ResizeObserver(measure)
  observer.observe(stage)
  document.fonts
    .load(`400 100px ${getComputedStyle(name).fontFamily}`, 'BURGUESÍA')
    .then(() => {
      if (!abort.signal.aborted) measure()
    })
    .catch(() => {})

  function updatePhrase(progress: number, trip: { from: number; to: number } | null) {
    const nearest = Math.round(progress)
    let reach = 0.2
    if (trip) reach = nearest === trip.to ? 0.32 : nearest === trip.from ? 0.1 : 0
    const nextPhrase = Math.abs(progress - nearest) < reach ? nearest : null
    if (nextPhrase !== phrase) {
      phrase = nextPhrase
      onPhraseChange(phrase)
    }
    const nextStop = trip ? trip.to : nearest
    if (nextStop !== stop) {
      stop = nextStop
      onStopChange(stop)
    }
  }

  function loop(now: number) {
    request = requestAnimationFrame(loop)
    const dt = clamp((now - lastTime) / 1000, 0, 0.1)
    lastTime = now

    const { destination, isMoving, progress, trip } = scroll.tick(dt)
    updatePhrase(progress, trip)
    frames.prepare(frameAt(progress), frameAt(destination))

    const isResting = !isMoving && Math.abs(progress - Math.round(progress)) < 0.002
    const nextSharpness = clamp(sharpness + (isResting ? dt / 0.35 : -dt / 0.1))
    if (nextSharpness !== sharpness || progress !== lastProgress) isDirty = true
    sharpness = nextSharpness
    lastProgress = progress

    if (isDirty) {
      isDirty = false
      if (renderer.draw(progress, sharpness)) canvas.style.visibility = 'visible'
    }
  }
  request = requestAnimationFrame(loop)

  return {
    destroy() {
      cancelAnimationFrame(request)
      abort.abort()
      observer.disconnect()
      frames.destroy()
    },
    goTo: scroll.goTo,
  }
}
