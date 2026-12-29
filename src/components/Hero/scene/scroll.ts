import { clamp, LAST_STOP, mix, TRAVEL_MS } from './timeline'

const DRAG_SMOOTHING = 0.1
const WHEEL_KEYS: Record<string, number> = {
  ' ': 1,
  ArrowDown: 1,
  ArrowUp: -1,
  PageDown: 1,
  PageUp: -1,
}

type Trip = {
  duration: number
  elapsed: number
  from: number
  fromStop: number
  stop: number
  to: number
  velocity: number
}

type Drag = {
  lastTime: number
  lastY: number
  mode: 'native' | 'pending' | 'scene'
  start: number
  target: number
  velocity: number
  x: number
  y: number
}

const jumpTo = (top: number) => window.scrollTo({ behavior: 'instant', top })

/**
 * Escena guiada: dentro del hero cada gesto (rueda, dedo o teclado) lleva a la
 * siguiente frase. Pasada la última, el scroll vuelve a ser el del navegador.
 */
export function createSceneScroll(reducedMotion: MediaQueryList, signal: AbortSignal) {
  let step = 0
  let end = 0
  let viewport = 0
  let position = window.scrollY
  let velocity = 0
  let trip: null | Trip = null
  let drag: Drag | null = null
  let lastTouch = -Infinity

  // Distingue un gesto nuevo de la inercia que deja el anterior.
  const wheel = { armed: true, average: 0, direction: 0, last: 0, peak: 0, sum: 0, time: -Infinity }

  const isGuided = () => step > 0 && !reducedMotion.matches

  function goTo(target: number) {
    const stop = clamp(target, 0, LAST_STOP)
    const to = stop * step
    const distance = to - position
    if (Math.abs(distance) < 1) {
      trip = null
      return
    }
    if (reducedMotion.matches) {
      jumpTo(to)
      return
    }

    const low = Math.min(position, to)
    const high = Math.max(position, to)
    let ms = 0
    TRAVEL_MS.forEach((time, i) => {
      const covered = (Math.min((i + 1) * step, high) - Math.max(i * step, low)) / step
      if (covered > 0) ms += time * Math.sqrt(covered) * (ms ? 0.6 : 1)
    })
    const duration = clamp(ms, 380, 2600) / 1000

    const pace = distance / duration
    const initial =
      velocity * distance >= 0
        ? pace * clamp(velocity / pace, 0.8, 2.2)
        : Math.sign(velocity) * Math.min(Math.abs(velocity), 2.2 * Math.abs(pace))

    trip = {
      duration,
      elapsed: 0,
      from: position,
      fromStop: Math.round(position / step),
      stop,
      to,
      velocity: initial,
    }
  }

  /** Curva de quinto grado que respeta la velocidad inicial y llega frenada. */
  function advance(current: Trip, dt: number) {
    const { duration, from, to } = current
    current.elapsed = Math.min(duration, current.elapsed + dt)
    const k = current.elapsed / duration
    const v = current.velocity * duration
    const rest = to - from - v
    const a = 10 * rest + 4 * v
    const b = -15 * rest - 7 * v
    const c = 6 * rest + 3 * v
    position = from + v * k + k ** 3 * (a + k * (b + k * c))
    velocity = (v + k * k * (3 * a + k * (4 * b + k * 5 * c))) / duration
    if (k >= 1) {
      position = to
      velocity = 0
      trip = null
    }
    jumpTo(position)
  }

  function stepBy(direction: number) {
    const progress = position / step
    if (trip && direction === Math.sign(trip.to - trip.from)) {
      goTo(
        direction > 0
          ? Math.min(trip.stop + 1, Math.floor(progress) + 3)
          : Math.max(trip.stop - 1, Math.ceil(progress) - 3),
      )
      return
    }
    const slack = trip ? 0 : 0.02
    goTo(direction > 0 ? Math.floor(progress + slack) + 1 : Math.ceil(progress - slack) - 1)
  }

  function onWheel(event: WheelEvent) {
    if (event.ctrlKey || !isGuided() || !event.deltaY) return
    if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return

    const unit = event.deltaMode === 1 ? 33 : event.deltaMode === 2 ? viewport : 1
    const delta = event.deltaY * unit
    const size = Math.abs(delta)
    const direction = Math.sign(delta)
    const now = event.timeStamp
    const sinceStep = now - wheel.last
    const isNewGesture =
      now - wheel.time > 170 ||
      direction !== wheel.direction ||
      (sinceStep > 320 && size > wheel.average * 1.7 + 6) ||
      (sinceStep > 620 && size >= 40 && size >= wheel.peak * 0.92)
    wheel.time = now
    if (isNewGesture) {
      Object.assign(wheel, { armed: true, average: size, direction, peak: 0, sum: 0 })
    }
    wheel.average = wheel.average * 0.75 + size * 0.25
    wheel.peak = Math.max(wheel.peak, size)
    wheel.sum += size

    const y = trip ? position : window.scrollY
    if (!trip && y >= end - 1) {
      if (direction > 0) {
        if (!wheel.armed) event.preventDefault()
        return
      }
      if (y > end + 1) {
        if (y + delta < end) {
          event.preventDefault()
          position = y
          velocity = 0
          wheel.armed = false
          wheel.last = now
          goTo(LAST_STOP)
        }
        return
      }
    }

    event.preventDefault()
    if (wheel.armed && wheel.sum > 5) {
      wheel.armed = false
      wheel.last = now
      if (!trip) position = y
      stepBy(direction)
    }
  }

  function onTouchStart(event: TouchEvent) {
    lastTouch = performance.now()
    if (event.touches.length > 1 || !isGuided()) {
      drag = null
      return
    }
    const { clientX, clientY } = event.touches[0]
    const start = trip ? position : window.scrollY
    drag = {
      lastTime: event.timeStamp,
      lastY: clientY,
      mode: 'pending',
      start,
      target: start,
      velocity: 0,
      x: clientX,
      y: clientY,
    }
  }

  function onTouchMove(event: TouchEvent) {
    if (!drag || event.touches.length > 1) return
    const { clientX, clientY } = event.touches[0]
    const dy = drag.y - clientY
    if (drag.mode === 'pending') {
      const dx = Math.abs(clientX - drag.x)
      if (Math.abs(dy) < 3 && dx < 3) return
      const isNative =
        drag.start > end + 1 ||
        (drag.start >= end - 1 && dy > 0) ||
        (drag.start <= 0 && dy < 0) ||
        dx > Math.abs(dy)
      drag.mode = isNative ? 'native' : 'scene'
      if (!isNative) {
        trip = null
        position = drag.start
      }
    }
    if (drag.mode === 'native') return
    if (event.cancelable) event.preventDefault()

    const elapsed = Math.max(1, event.timeStamp - drag.lastTime)
    drag.velocity = mix(drag.velocity, ((drag.lastY - clientY) / elapsed) * 1000, 0.4)
    drag.lastY = clientY
    drag.lastTime = event.timeStamp
    drag.target = clamp(drag.start + dy * 1.15, 0, end)
  }

  function onTouchEnd(event: TouchEvent) {
    const released = drag
    drag = null
    lastTouch = performance.now()
    if (released?.mode !== 'scene') return

    const moved = released.target - released.start
    const speed = event.timeStamp - released.lastTime > 90 ? 0 : released.velocity
    const direction =
      Math.abs(speed) > 140
        ? Math.sign(speed)
        : Math.abs(moved) > step * 0.18
          ? Math.sign(moved)
          : 0
    const progress = position / step
    const initial = released.start / step
    if (direction > 0) goTo(Math.max(Math.floor(initial + 0.02), Math.floor(progress)) + 1)
    else if (direction < 0) goTo(Math.min(Math.ceil(initial - 0.02), Math.ceil(progress)) - 1)
    else goTo(Math.round(progress))
  }

  function onKeyDown(event: KeyboardEvent) {
    const direction = event.key === ' ' && event.shiftKey ? -1 : WHEEL_KEYS[event.key]
    const target = event.target as HTMLElement
    if (!direction || !isGuided() || event.defaultPrevented) return
    if (event.altKey || event.metaKey || event.ctrlKey) return
    if (target.closest('input, select, textarea, [contenteditable]')) return
    if (event.key === ' ' && target.closest('a, button')) return

    const y = trip ? position : window.scrollY
    if (y > end + 1 || (!trip && direction > 0 && y >= end - 1)) return
    event.preventDefault()
    if (event.repeat && trip) return
    if (!trip) position = y
    stepBy(direction)
  }

  /** La inercia nativa que sube desde el resto de la página se detiene en la última frase. */
  function onScroll() {
    const y = window.scrollY
    const isInertia = performance.now() - Math.max(lastTouch, wheel.time) < 1500
    if (!isGuided() || trip || drag || !isInertia) return
    if (position > end + 1 && y < end - 1) {
      position = y
      velocity = 0
      wheel.armed = false
      goTo(LAST_STOP)
    }
  }

  function settle() {
    const y = window.scrollY
    if (!isGuided() || trip || drag || y >= end - 1) return
    const stop = Math.round(y / step)
    if (Math.abs(stop * step - y) > 2) {
      position = y
      velocity = 0
      goTo(stop)
    }
  }

  function onClick(event: MouseEvent) {
    if ((event.target as Element).closest('a[href*="#"]')) trip = null
  }

  window.addEventListener('wheel', onWheel, { passive: false, signal })
  window.addEventListener('touchstart', onTouchStart, { passive: true, signal })
  window.addEventListener('touchmove', onTouchMove, { passive: false, signal })
  window.addEventListener('touchend', onTouchEnd, { passive: true, signal })
  window.addEventListener('touchcancel', onTouchEnd, { passive: true, signal })
  window.addEventListener('keydown', onKeyDown, { signal })
  window.addEventListener('scroll', onScroll, { passive: true, signal })
  window.addEventListener('scrollend', settle, { signal })
  document.addEventListener('click', onClick, { capture: true, signal })

  return {
    goTo(stop: number) {
      if (!trip) position = window.scrollY
      goTo(stop)
    },

    resize(sceneHeight: number, viewportHeight: number) {
      const previousStop =
        step && !trip && !drag && window.scrollY < end + 2 ? Math.round(position / step) : null
      const changed = viewport !== viewportHeight
      viewport = viewportHeight
      end = sceneHeight - viewportHeight
      step = end / LAST_STOP
      if (previousStop === null) {
        position = window.scrollY
        trip = null
        settle()
      } else if (changed) {
        position = previousStop * step
        velocity = 0
        jumpTo(position)
      }
    },

    tick(dt: number) {
      const before = position
      const isDragging = drag?.mode === 'scene'
      if (trip) {
        advance(trip, dt)
      } else if (step) {
        const target = isDragging ? drag!.target : window.scrollY
        if (reducedMotion.matches) {
          position = target < end - 1 ? Math.round(target / step) * step : target
          velocity = 0
        } else {
          const gap = target - position
          if (Math.abs(gap) > 1.5 * step && !isDragging) {
            position = target - Math.sign(gap) * 1.5 * step
          }
          if (position !== target || velocity) {
            // Resorte críticamente amortiguado: se comporta igual a 60 que a 120 Hz.
            const omega = 2 / DRAG_SMOOTHING
            const decay = Math.exp(-omega * dt)
            const offset = position - target
            const k = (velocity + omega * offset) * dt
            velocity = (velocity - omega * k) * decay
            position = target + (offset + k) * decay
            if (Math.abs(position - target) < 0.3 && Math.abs(velocity) < 4) {
              position = target
              velocity = 0
            }
          }
        }
        if (isDragging) jumpTo(position)
      }

      const toProgress = (y: number) => (step ? clamp(y / step, 0, LAST_STOP) : 0)
      return {
        destination: toProgress(trip ? trip.to : position),
        isMoving: position !== before || trip !== null || isDragging,
        progress: toProgress(position),
        trip: trip && { from: trip.fromStop, to: trip.stop },
      }
    },
  }
}
