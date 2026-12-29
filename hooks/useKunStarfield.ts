'use client'

import { useCallback, useSyncExternalStore } from 'react'
import {
  DEFAULT_KUN_STARFIELD_MODE,
  KUN_STARFIELD_CHANGE_EVENT,
  KUN_STARFIELD_STORAGE_KEY,
  isKunStarfieldMode,
  readKunStarfieldCookie,
  resolveKunStarfieldMode,
  serializeKunStarfieldCookie,
  type KunStarfieldMode
} from '~/constants/starfield'

const getKunStarfieldServerSnapshot = () => DEFAULT_KUN_STARFIELD_MODE

const readLocalStorageKunStarfieldMode = () => {
  try {
    const storedMode = window.localStorage.getItem(KUN_STARFIELD_STORAGE_KEY)
    return isKunStarfieldMode(storedMode) ? storedMode : undefined
  } catch (_) {
    return undefined
  }
}

const writeLocalStorageKunStarfieldMode = (mode: KunStarfieldMode) => {
  try {
    window.localStorage.setItem(KUN_STARFIELD_STORAGE_KEY, mode)
  } catch (_) {
    // Storage can be blocked; the cookie still keeps the choice.
  }
}

const writeKunStarfieldCookie = (mode: KunStarfieldMode) => {
  try {
    document.cookie = serializeKunStarfieldCookie(
      mode,
      window.location.protocol === 'https:'
    )
  } catch (_) {
    // Cookies can be blocked; localStorage still keeps the choice.
  }
}

const getStoredKunStarfieldMode = () => {
  try {
    return (
      readLocalStorageKunStarfieldMode() ??
      readKunStarfieldCookie(document.cookie) ??
      DEFAULT_KUN_STARFIELD_MODE
    )
  } catch (_) {
    // Reading document.cookie can throw in sandboxed documents.
  }

  return readLocalStorageKunStarfieldMode() ?? DEFAULT_KUN_STARFIELD_MODE
}

const applyKunStarfieldModeToRoot = (mode: KunStarfieldMode) => {
  const root = document.documentElement

  if (root.dataset.kunStarfield !== mode) {
    root.dataset.kunStarfield = mode
  }
  if (root.dataset.kunStarfieldSource !== 'client') {
    root.dataset.kunStarfieldSource = 'client'
  }
}

export const syncKunStarfieldFromStorage = () => {
  const storedMode = getStoredKunStarfieldMode()
  applyKunStarfieldModeToRoot(storedMode)
  writeLocalStorageKunStarfieldMode(storedMode)
  writeKunStarfieldCookie(storedMode)

  return storedMode
}

const getKunStarfieldSnapshot = () => {
  if (typeof document === 'undefined') {
    return DEFAULT_KUN_STARFIELD_MODE
  }

  const root = document.documentElement
  const datasetMode = resolveKunStarfieldMode(root.dataset.kunStarfield)

  if (root.dataset.kunStarfieldSource === 'server') {
    return datasetMode
  }

  if (datasetMode !== DEFAULT_KUN_STARFIELD_MODE) {
    return datasetMode
  }

  return getStoredKunStarfieldMode()
}

export const setKunStarfieldMode = (nextMode: KunStarfieldMode) => {
  if (typeof window === 'undefined') {
    return
  }

  const resolvedMode = resolveKunStarfieldMode(nextMode)
  applyKunStarfieldModeToRoot(resolvedMode)
  writeLocalStorageKunStarfieldMode(resolvedMode)
  writeKunStarfieldCookie(resolvedMode)

  window.dispatchEvent(
    new CustomEvent<KunStarfieldMode>(KUN_STARFIELD_CHANGE_EVENT, {
      detail: resolvedMode
    })
  )
}

const subscribeKunStarfield = (onStoreChange: () => void) => {
  if (typeof window === 'undefined') {
    return () => {}
  }

  const handleStarfieldChange = () => {
    onStoreChange()
  }

  const handleStorage = (event: StorageEvent) => {
    if (event.key !== KUN_STARFIELD_STORAGE_KEY && event.key !== null) {
      return
    }

    const nextMode =
      event.newValue !== null && isKunStarfieldMode(event.newValue)
        ? event.newValue
        : getStoredKunStarfieldMode()
    applyKunStarfieldModeToRoot(nextMode)
    onStoreChange()
  }

  syncKunStarfieldFromStorage()

  window.addEventListener(KUN_STARFIELD_CHANGE_EVENT, handleStarfieldChange)
  window.addEventListener('storage', handleStorage)

  return () => {
    window.removeEventListener(
      KUN_STARFIELD_CHANGE_EVENT,
      handleStarfieldChange
    )
    window.removeEventListener('storage', handleStorage)
  }
}

export const useKunStarfield = () => {
  const mode = useSyncExternalStore(
    subscribeKunStarfield,
    getKunStarfieldSnapshot,
    getKunStarfieldServerSnapshot
  )

  const setMode = useCallback((nextMode: KunStarfieldMode) => {
    setKunStarfieldMode(nextMode)
  }, [])

  return { mode, setMode }
}
