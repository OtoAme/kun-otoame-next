import { createRoot, type Root } from 'react-dom/client'
import type { ReactNode } from 'react'

/** A server-rendered element swapped for a container with its own React root. */
export interface ReactReplacement {
  original: Element
  container: Element
  root: Root
}

/** Replace `original` with `container` and render `node` into a new root. */
export const mountReplacement = (
  original: Element,
  container: Element,
  node: ReactNode
): ReactReplacement => {
  original.replaceWith(container)
  const root = createRoot(container)
  root.render(node)
  return { original, container, root }
}

/**
 * Undo mountReplacement from an effect cleanup. A container still in the
 * document gets its original element back, so an effect that runs again finds
 * it. Effect cleanup runs while React is committing, and unmounting a root
 * synchronously there logs "Attempted to synchronously unmount a root while
 * React was already rendering", so the roots unmount in a microtask.
 */
export const unmountReplacements = (replacements: ReactReplacement[]) => {
  replacements.forEach(({ original, container }) => {
    if (container.isConnected) container.replaceWith(original)
  })
  queueMicrotask(() => replacements.forEach(({ root }) => root.unmount()))
}
