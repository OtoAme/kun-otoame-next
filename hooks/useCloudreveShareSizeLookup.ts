'use client'

import { useCallback, useEffect, useRef } from 'react'
import toast from 'react-hot-toast'
import {
  CLOUDREVE_SIZE_MESSAGES,
  fetchCloudreveShareSize,
  formatSize,
  shouldAutoFetchCloudreveSize
} from '~/utils/cloudreveShareSize'

export interface CloudreveLinkSnapshot {
  disabled?: boolean
  storage: string
  content: string
  size: string
  sessionEpoch?: number
}

export interface CloudreveSizeLookupParams {
  rowKey: string
  getSnapshot: () => CloudreveLinkSnapshot | null
  onSuccess: (formattedSize: string, requestedContent: string) => void
}

interface InFlightLookup {
  id: number
  content: string
  controller: AbortController
}

/**
 * UI-agnostic coordinator for blur-triggered OtoAme Cloudreve size lookup.
 * Dedupes same-URL in-flight requests per row, aborts stale lookups on URL
 * change / unmount / explicit invalidation, and re-verifies current row state
 * before writing back or showing feedback.
 */
export const useCloudreveShareSizeLookup = () => {
  const mountedRef = useRef(true)
  const nextIdRef = useRef(0)
  const inFlightRef = useRef(new Map<string, InFlightLookup>())

  const abortAll = useCallback(() => {
    const inFlight = inFlightRef.current
    for (const entry of inFlight.values()) {
      entry.controller.abort()
    }
    inFlight.clear()
  }, [])

  const abortRow = useCallback((rowKey: string) => {
    const entry = inFlightRef.current.get(rowKey)
    if (!entry) return
    entry.controller.abort()
    inFlightRef.current.delete(rowKey)
  }, [])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      abortAll()
    }
  }, [abortAll])

  const triggerLookup = useCallback(
    async ({ rowKey, getSnapshot, onSuccess }: CloudreveSizeLookupParams) => {
      const initial = getSnapshot()
      if (!initial) {
        return
      }
      const targetContent = shouldAutoFetchCloudreveSize(initial)
      if (!targetContent) {
        return
      }

      const existing = inFlightRef.current.get(rowKey)
      if (existing) {
        if (existing.content === targetContent) {
          return
        }
        existing.controller.abort()
        inFlightRef.current.delete(rowKey)
      }

      const controller = new AbortController()
      const requestId = ++nextIdRef.current
      const startEpoch = initial.sessionEpoch
      inFlightRef.current.set(rowKey, {
        id: requestId,
        content: targetContent,
        controller
      })

      toast(CLOUDREVE_SIZE_MESSAGES.loading)

      const sizeBytes = await fetchCloudreveShareSize(targetContent, {
        signal: controller.signal
      })

      const active = inFlightRef.current.get(rowKey)
      if (active?.id === requestId) {
        inFlightRef.current.delete(rowKey)
      }

      if (!mountedRef.current || controller.signal.aborted) {
        return
      }

      const latest = getSnapshot()
      if (
        !latest ||
        latest.disabled ||
        latest.sessionEpoch !== startEpoch ||
        latest.storage !== 'touchgal' ||
        latest.content.trim() !== targetContent ||
        latest.size.trim() !== ''
      ) {
        return
      }

      if (sizeBytes !== null) {
        onSuccess(formatSize(sizeBytes), targetContent)
        toast.success(CLOUDREVE_SIZE_MESSAGES.success)
        return
      }

      toast.error(CLOUDREVE_SIZE_MESSAGES.error)
    },
    []
  )

  return { triggerLookup, abortRow, abortAll }
}
