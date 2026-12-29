/**
 * @name: Universe
 * author: Leonus
 *
 * Starfield particles for the OtoAme dark-mode background. Adapted from the
 * Universe effect bundled with the Solitude Hexo theme
 * (source/js/third_party/universe.min.js). Particle count, speed, colors,
 * shapes, fade rates and respawn rules follow the original script. This
 * version takes an injectable random source and clock, keeps drawing
 * separate from the frame loop, resizes the particle list with the viewport,
 * and adds a static frame for reduced motion.
 *
 * OtoAme is licensed under AGPL-3.0. The original code is used under the
 * MIT License below.
 *
 * MIT License
 *
 * Copyright (c) 2024 everfu
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

/** Particles per CSS pixel of viewport width. */
export const STARFIELD_DENSITY = 0.216
/** Base speed unit `n` of the original script, in CSS pixels per frame. */
export const STARFIELD_SPEED = 0.05
/** Particles reset within this many milliseconds of creation are not comets. */
export const STARFIELD_COMET_WARMUP_MS = 50
export const STARFIELD_STAR_COLOR = '226,225,142'
export const STARFIELD_GIANT_COLOR = '180,184,240'
export const STARFIELD_COMET_COLOR = '226,225,224'
export const STARFIELD_GIANT_RADIUS = 2
export const STARFIELD_COMET_HEAD_RADIUS = 1.5
export const STARFIELD_COMET_TAIL_SEGMENTS = 30
export const STARFIELD_COMET_TAIL_SIZE = 2

/** Returns a number in [0, 1), like `Math.random`. */
export type StarfieldRandom = () => number

export interface StarParticle {
  giant: boolean
  comet: boolean
  x: number
  y: number
  /** Side length of an ordinary square star. */
  r: number
  dx: number
  dy: number
  /** `null` until the particle reaches the fade-out zone. */
  fadingOut: boolean | null
  fadingIn: boolean
  opacity: number
  /** Opacity at which fading in stops. */
  opacityTresh: number
  /** Opacity change per frame while fading in; fading out uses half. */
  fadeStep: number
}

export interface Starfield {
  width: number
  height: number
  particles: StarParticle[]
  random: StarfieldRandom
  /** Clock value when the field was created, for the comet warm-up. */
  startedAt: number
}

export type StarfieldDrawingContext = Pick<
  CanvasRenderingContext2D,
  'beginPath' | 'arc' | 'rect' | 'fill' | 'closePath' | 'clearRect'
> & { fillStyle: CanvasRenderingContext2D['fillStyle'] }

export interface CreateStarfieldOptions {
  width: number
  height: number
  now: number
  random?: StarfieldRandom
}

/** `u(t)` of the original script: true with probability (10t - 1) / 1000. */
export const starfieldChance = (random: StarfieldRandom, weight: number) => {
  return Math.floor(1000 * random()) + 1 < 10 * weight
}

/** `m(t, i)` of the original script. */
const between = (random: StarfieldRandom, min: number, max: number) => {
  return random() * (max - min) + min
}

/** Matches the original `for (t = 0; t < 0.216 * width; t++)` loop. */
export const getStarfieldParticleCount = (width: number) => {
  return Math.max(0, Math.ceil(STARFIELD_DENSITY * width))
}

const createEmptyParticle = (): StarParticle => ({
  giant: false,
  comet: false,
  x: 0,
  y: 0,
  r: 0,
  dx: 0,
  dy: 0,
  fadingOut: null,
  fadingIn: true,
  opacity: 0,
  opacityTresh: 0,
  fadeStep: 0
})

/**
 * Gives the particle a new position, size, speed and fade threshold. The
 * random draws happen in the same order as the original `reset`.
 */
export const resetStarParticle = (
  field: Starfield,
  particle: StarParticle,
  now: number
) => {
  const { random, width, height } = field
  const cometsAllowed = now - field.startedAt >= STARFIELD_COMET_WARMUP_MS

  particle.giant = starfieldChance(random, 3)
  particle.comet =
    !particle.giant && cometsAllowed && starfieldChance(random, 10)

  const comet = particle.comet ? 1 : 0

  particle.x = between(random, 0, width - 10)
  particle.y = between(random, 0, height)
  particle.r = between(random, 1.1, 2.6)
  particle.dx =
    between(random, STARFIELD_SPEED, 6 * STARFIELD_SPEED) +
    comet * STARFIELD_SPEED * between(random, 50, 120) +
    0.1
  particle.dy =
    -between(random, STARFIELD_SPEED, 6 * STARFIELD_SPEED) -
    comet * STARFIELD_SPEED * between(random, 50, 120)
  particle.fadingOut = null
  particle.fadingIn = true
  particle.opacity = 0
  particle.opacityTresh = between(random, 0.2, 1 - 0.4 * comet)
  particle.fadeStep = between(random, 0.0005, 0.002) + 0.001 * comet
}

const spawnStarParticle = (field: Starfield, now: number) => {
  const particle = createEmptyParticle()
  resetStarParticle(field, particle, now)
  return particle
}

export const createStarfield = ({
  width,
  height,
  now,
  random = Math.random
}: CreateStarfieldOptions): Starfield => {
  const field: Starfield = {
    width,
    height,
    particles: [],
    random,
    startedAt: now
  }
  const count = getStarfieldParticleCount(width)

  for (let index = 0; index < count; index++) {
    field.particles.push(spawnStarParticle(field, now))
  }

  return field
}

/**
 * Applies a new viewport size. Existing particles keep their state; the list
 * grows with new particles or is cut to `width * 0.216`.
 */
export const resizeStarfield = (
  field: Starfield,
  width: number,
  height: number,
  now: number
) => {
  field.width = width
  field.height = height

  const count = getStarfieldParticleCount(width)

  if (field.particles.length > count) {
    field.particles.length = count
    return
  }

  while (field.particles.length < count) {
    field.particles.push(spawnStarParticle(field, now))
  }
}

const moveStarParticle = (
  field: Starfield,
  particle: StarParticle,
  now: number
) => {
  particle.x += particle.dx
  particle.y += particle.dy

  if (particle.fadingOut === false) {
    resetStarParticle(field, particle, now)
  }

  if (particle.x > field.width - field.width / 4 || particle.y < 0) {
    particle.fadingOut = true
  }
}

const fadeInStarParticle = (particle: StarParticle) => {
  if (!particle.fadingIn) {
    return
  }

  particle.fadingIn = !(particle.opacity > particle.opacityTresh)
  particle.opacity += particle.fadeStep
}

const fadeOutStarParticle = (
  field: Starfield,
  particle: StarParticle,
  now: number
) => {
  if (!particle.fadingOut) {
    return
  }

  particle.fadingOut = !(particle.opacity < 0)
  particle.opacity -= particle.fadeStep / 2

  if (particle.x > field.width || particle.y < 0) {
    particle.fadingOut = false
    resetStarParticle(field, particle, now)
  }
}

/** Moves every particle one frame, in the original move/fadeIn/fadeOut order. */
export const advanceStarfield = (field: Starfield, now: number) => {
  for (const particle of field.particles) {
    moveStarParticle(field, particle, now)
    fadeInStarParticle(particle)
    fadeOutStarParticle(field, particle, now)
  }
}

const rgba = (color: string, opacity: number) => `rgba(${color},${opacity})`

/**
 * Draws one particle with the original canvas calls. The comet tail keeps
 * one open path, so each segment fill also repaints the head and the earlier
 * segments, as in the original.
 */
export const drawStarParticle = (
  context: StarfieldDrawingContext,
  particle: StarParticle,
  opacity = particle.opacity
) => {
  context.beginPath()

  if (particle.giant) {
    context.fillStyle = rgba(STARFIELD_GIANT_COLOR, opacity)
    context.arc(
      particle.x,
      particle.y,
      STARFIELD_GIANT_RADIUS,
      0,
      2 * Math.PI,
      false
    )
  } else if (particle.comet) {
    context.fillStyle = rgba(STARFIELD_COMET_COLOR, opacity)
    context.arc(
      particle.x,
      particle.y,
      STARFIELD_COMET_HEAD_RADIUS,
      0,
      2 * Math.PI,
      false
    )

    for (let segment = 0; segment < STARFIELD_COMET_TAIL_SEGMENTS; segment++) {
      context.fillStyle = rgba(
        STARFIELD_COMET_COLOR,
        opacity - (opacity / 20) * segment
      )
      context.rect(
        particle.x - (particle.dx / 4) * segment,
        particle.y - (particle.dy / 4) * segment - 2,
        STARFIELD_COMET_TAIL_SIZE,
        STARFIELD_COMET_TAIL_SIZE
      )
      context.fill()
    }
  } else {
    context.fillStyle = rgba(STARFIELD_STAR_COLOR, opacity)
    context.rect(particle.x, particle.y, particle.r, particle.r)
  }

  context.closePath()
  context.fill()
}

export const clearStarfield = (
  field: Starfield,
  context: StarfieldDrawingContext
) => {
  context.clearRect(0, 0, field.width, field.height)
}

export const drawStarfield = (
  field: Starfield,
  context: StarfieldDrawingContext
) => {
  clearStarfield(field, context)

  for (const particle of field.particles) {
    drawStarParticle(context, particle)
  }
}

/** One animation frame: clear, advance every particle, draw. */
export const renderStarfieldFrame = (
  field: Starfield,
  context: StarfieldDrawingContext,
  now: number
) => {
  advanceStarfield(field, now)
  drawStarfield(field, context)
}

/**
 * Reduced-motion frame: ordinary and giant stars at their fade-in target
 * opacity, without comets, and without moving any particle.
 */
export const drawStaticStarfield = (
  field: Starfield,
  context: StarfieldDrawingContext
) => {
  clearStarfield(field, context)

  for (const particle of field.particles) {
    if (particle.comet) {
      continue
    }

    drawStarParticle(context, particle, particle.opacityTresh)
  }
}
