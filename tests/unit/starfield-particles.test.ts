import { describe, expect, it } from 'vitest'
import {
  STARFIELD_COMET_COLOR,
  STARFIELD_COMET_TAIL_SEGMENTS,
  STARFIELD_COMET_WARMUP_MS,
  STARFIELD_GIANT_COLOR,
  STARFIELD_STAR_COLOR,
  advanceStarfield,
  createStarfield,
  drawStarParticle,
  drawStarfield,
  drawStaticStarfield,
  getStarfieldParticleCount,
  renderStarfieldFrame,
  resetStarParticle,
  resizeStarfield,
  starfieldChance,
  type StarParticle,
  type Starfield,
  type StarfieldDrawingContext
} from '~/utils/starfield'

/** Plays queued values, then repeats the fallback. Counts every draw. */
const scriptedRandom = (values: number[] = [], fallback = 0.5) => {
  const queue = [...values]
  const random = () => {
    random.calls++
    return queue.length > 0 ? queue.shift()! : fallback
  }
  random.calls = 0
  random.push = (...next: number[]) => {
    queue.push(...next)
  }
  return random
}

// Draws below 0.029 pass `u(3)` (giant); draws below 0.099 pass `u(10)` (comet).
const GIANT = 0.0
const NOT_GIANT = 0.5
const COMET = 0.05
const NOT_COMET = 0.5

type DrawCall = { name: string; args: unknown[]; fillStyle?: string }

const createRecordingContext = () => {
  const calls: DrawCall[] = []
  const context = {
    fillStyle: '' as StarfieldDrawingContext['fillStyle'],
    beginPath: () => calls.push({ name: 'beginPath', args: [] }),
    closePath: () => calls.push({ name: 'closePath', args: [] }),
    arc: (...args: unknown[]) => calls.push({ name: 'arc', args }),
    rect: (...args: unknown[]) => calls.push({ name: 'rect', args }),
    clearRect: (...args: unknown[]) => calls.push({ name: 'clearRect', args }),
    fill: () =>
      calls.push({
        name: 'fill',
        args: [],
        fillStyle: String(context.fillStyle)
      })
  }

  return { context: context as unknown as StarfieldDrawingContext, calls }
}

const makeField = (random = scriptedRandom(), width = 1000, height = 800) =>
  createStarfield({ width, height, now: 0, random })

const particleAt = (
  field: Starfield,
  overrides: Partial<StarParticle>
): StarParticle => {
  const particle = field.particles[0]
  Object.assign(particle, overrides)
  return particle
}

describe('starfield particle count', () => {
  it('creates width × 0.216 particles like the original loop', () => {
    expect(getStarfieldParticleCount(1280)).toBe(277)
    expect(getStarfieldParticleCount(360)).toBe(78)
    expect(getStarfieldParticleCount(1000)).toBe(216)
    expect(getStarfieldParticleCount(0)).toBe(0)

    expect(makeField(scriptedRandom(), 1280).particles).toHaveLength(277)
    expect(makeField(scriptedRandom(), 360).particles).toHaveLength(78)
  })

  it('grows and shrinks the list on resize while keeping existing particles', () => {
    const field = makeField(scriptedRandom(), 1000)
    const first = field.particles[0]

    resizeStarfield(field, 1280, 720, 1000)
    expect(field.particles).toHaveLength(277)
    expect(field.particles[0]).toBe(first)
    expect(field.width).toBe(1280)
    expect(field.height).toBe(720)

    resizeStarfield(field, 360, 640, 2000)
    expect(field.particles).toHaveLength(78)
    expect(field.particles[0]).toBe(first)
  })
})

describe('starfield probability branches', () => {
  it('ports u(3) and u(10) boundaries', () => {
    expect(starfieldChance(() => 0.028, 3)).toBe(true)
    expect(starfieldChance(() => 0.029, 3)).toBe(false)
    expect(starfieldChance(() => 0.098, 10)).toBe(true)
    expect(starfieldChance(() => 0.099, 10)).toBe(false)
  })

  it('makes no comets during the first 50ms and skips the comet draw', () => {
    const random = scriptedRandom([NOT_GIANT, COMET, COMET])
    const field = makeField(random, 10)

    // Initial particles are created at the start time.
    expect(field.particles.every((particle) => !particle.comet)).toBe(true)

    const particle = field.particles[0]
    random.push(NOT_GIANT, COMET)
    const before = random.calls
    resetStarParticle(field, particle, STARFIELD_COMET_WARMUP_MS - 1)

    expect(particle.comet).toBe(false)
    // giant, x, y, r, dx (2), dy (2), opacityTresh, fadeStep; no comet draw
    expect(random.calls - before).toBe(10)
  })

  it('allows comets after the warm-up only for non-giant particles', () => {
    const random = scriptedRandom()
    const field = makeField(random, 10)
    const particle = field.particles[0]

    random.push(NOT_GIANT, COMET)
    let before = random.calls
    resetStarParticle(field, particle, STARFIELD_COMET_WARMUP_MS)
    expect(particle.giant).toBe(false)
    expect(particle.comet).toBe(true)
    expect(random.calls - before).toBe(11)

    random.push(GIANT, COMET)
    before = random.calls
    resetStarParticle(field, particle, 10_000)
    expect(particle.giant).toBe(true)
    expect(particle.comet).toBe(false)
    expect(random.calls - before).toBe(10)

    random.push(NOT_GIANT, NOT_COMET)
    resetStarParticle(field, particle, 10_000)
    expect(particle.giant).toBe(false)
    expect(particle.comet).toBe(false)
  })

  it('ports position, size, speed and fade formulas', () => {
    const random = scriptedRandom()
    const field = makeField(random, 1000, 800)
    const star = field.particles[0]

    // Every draw is 0.5: x = 495, y = 400, r = 1.85, base speed = 0.175.
    expect(star.x).toBeCloseTo(495)
    expect(star.y).toBeCloseTo(400)
    expect(star.r).toBeCloseTo(1.85)
    expect(star.dx).toBeCloseTo(0.275)
    expect(star.dy).toBeCloseTo(-0.175)
    expect(star.opacity).toBe(0)
    expect(star.opacityTresh).toBeCloseTo(0.6)
    expect(star.fadeStep).toBeCloseTo(0.00125)
    expect(star.fadingIn).toBe(true)
    expect(star.fadingOut).toBeNull()

    random.push(NOT_GIANT, COMET)
    resetStarParticle(field, star, 1000)
    // Comet: speed adds 0.05 × m(50, 120) = 4.25.
    expect(star.dx).toBeCloseTo(0.175 + 4.25 + 0.1)
    expect(star.dy).toBeCloseTo(-0.175 - 4.25)
    expect(star.opacityTresh).toBeCloseTo(0.4)
    expect(star.fadeStep).toBeCloseTo(0.00125 + 0.001)
  })
})

describe('starfield movement and respawn', () => {
  it('fades in until the threshold, then holds', () => {
    const field = makeField(scriptedRandom(), 10, 800)
    const particle = particleAt(field, {
      x: 0,
      y: 400,
      dx: 0,
      dy: 0,
      opacityTresh: 0.004,
      fadeStep: 0.002
    })

    advanceStarfield(field, 100)
    advanceStarfield(field, 100)
    advanceStarfield(field, 100)
    expect(particle.fadingIn).toBe(true)
    expect(particle.opacity).toBeCloseTo(0.006)

    advanceStarfield(field, 100)
    expect(particle.fadingIn).toBe(false)
    expect(particle.opacity).toBeCloseTo(0.008)

    advanceStarfield(field, 100)
    expect(particle.opacity).toBeCloseTo(0.008)
  })

  it('starts fading out past the right quarter line and respawns after the fade', () => {
    const random = scriptedRandom()
    const field = makeField(random, 10, 800)
    field.width = 1000
    const particle = particleAt(field, {
      x: 740,
      y: 400,
      dx: 20,
      dy: 0,
      fadingIn: false,
      opacity: 0.0025,
      fadeStep: 0.002
    })

    advanceStarfield(field, 100)
    expect(particle.x).toBe(760)
    expect(particle.fadingOut).toBe(true)
    expect(particle.opacity).toBeCloseTo(0.0015)

    advanceStarfield(field, 100)
    advanceStarfield(field, 100)
    advanceStarfield(field, 100)
    // Opacity dropped below zero: the fade is complete.
    expect(particle.opacity).toBeLessThan(0)
    expect(particle.fadingOut).toBe(false)

    advanceStarfield(field, 100)
    // Respawned with the scripted 0.5 draws, inside the left three quarters.
    expect(particle.x).toBeCloseTo(495)
    expect(particle.opacity).toBeGreaterThan(0)
    expect(particle.fadingIn).toBe(true)
    expect(particle.fadingOut).toBeNull()
  })

  it('respawns at once when a fading particle leaves the right edge or the top', () => {
    const field = makeField(scriptedRandom(), 10, 800)
    field.width = 1000
    const particle = particleAt(field, {
      x: 995,
      y: 400,
      dx: 10,
      dy: 0,
      fadingIn: false,
      opacity: 0.5,
      fadeStep: 0.001
    })

    advanceStarfield(field, 100)
    expect(particle.x).toBeCloseTo(495)
    expect(particle.opacity).toBe(0)
    expect(particle.fadingOut).toBeNull()

    Object.assign(particle, { x: 100, y: 0.1, dx: 0, dy: -0.2, opacity: 0.5 })
    advanceStarfield(field, 100)
    expect(particle.y).toBeCloseTo(400)
    expect(particle.opacity).toBe(0)
  })
})

describe('starfield drawing', () => {
  it('draws ordinary stars as squares and giants as radius-2 circles', () => {
    const field = makeField(scriptedRandom(), 10)
    const { context, calls } = createRecordingContext()
    const particle = particleAt(field, {
      x: 10,
      y: 20,
      r: 1.5,
      opacity: 0.3
    })

    drawStarParticle(context, particle)
    expect(calls).toEqual([
      { name: 'beginPath', args: [] },
      { name: 'rect', args: [10, 20, 1.5, 1.5] },
      { name: 'closePath', args: [] },
      {
        name: 'fill',
        args: [],
        fillStyle: `rgba(${STARFIELD_STAR_COLOR},0.3)`
      }
    ])

    calls.length = 0
    particle.giant = true
    drawStarParticle(context, particle)
    expect(calls[1]).toEqual({
      name: 'arc',
      args: [10, 20, 2, 0, 2 * Math.PI, false]
    })
    expect(calls.at(-1)?.fillStyle).toBe(`rgba(${STARFIELD_GIANT_COLOR},0.3)`)
  })

  it('draws comets with a 1.5 head and 30 fading 2×2 tail segments', () => {
    const field = makeField(scriptedRandom(), 10)
    const { context, calls } = createRecordingContext()
    const particle = particleAt(field, {
      comet: true,
      x: 100,
      y: 50,
      dx: 4,
      dy: -4,
      opacity: 0.4
    })

    drawStarParticle(context, particle)

    expect(calls[1]).toEqual({
      name: 'arc',
      args: [100, 50, 1.5, 0, 2 * Math.PI, false]
    })
    const rects = calls.filter((call) => call.name === 'rect')
    expect(rects).toHaveLength(STARFIELD_COMET_TAIL_SEGMENTS)
    expect(rects[0].args).toEqual([100, 48, 2, 2])
    expect(rects[1].args).toEqual([99, 49, 2, 2])

    const fills = calls.filter((call) => call.name === 'fill')
    expect(fills).toHaveLength(STARFIELD_COMET_TAIL_SEGMENTS + 1)
    expect(fills[0].fillStyle).toBe(`rgba(${STARFIELD_COMET_COLOR},0.4)`)
    expect(fills[1].fillStyle).toBe(
      `rgba(${STARFIELD_COMET_COLOR},${0.4 - 0.4 / 20})`
    )
  })

  it('clears the viewport before each animated frame and advances particles', () => {
    const field = makeField(scriptedRandom(), 1000, 800)
    const { context, calls } = createRecordingContext()
    const before = field.particles[0].x

    renderStarfieldFrame(field, context, 100)

    expect(calls[0]).toEqual({ name: 'clearRect', args: [0, 0, 1000, 800] })
    expect(calls.filter((call) => call.name === 'fill')).toHaveLength(
      field.particles.length
    )
    expect(field.particles[0].x).toBeCloseTo(before + field.particles[0].dx)

    calls.length = 0
    drawStarfield(field, context)
    expect(calls[0].name).toBe('clearRect')
  })

  it('draws a still frame without comets at the fade-in target opacity', () => {
    const field = makeField(scriptedRandom(), 10)
    field.particles[1].comet = true
    const snapshot = structuredClone(field.particles)
    const { context, calls } = createRecordingContext()

    drawStaticStarfield(field, context)

    const fills = calls.filter((call) => call.name === 'fill')
    expect(fills).toHaveLength(field.particles.length - 1)
    expect(fills[0].fillStyle).toBe(
      `rgba(${STARFIELD_STAR_COLOR},${field.particles[0].opacityTresh})`
    )
    expect(calls.some((call) => call.name === 'arc')).toBe(false)
    expect(field.particles).toEqual(snapshot)
  })
})
