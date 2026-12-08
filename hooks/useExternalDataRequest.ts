'use client'

import { useEffect, useRef } from 'react'
import {
  buildSoftExternalIdSignature,
  type SoftExternalIds
} from '~/utils/softExternalIds'

/** A fetch may finish after an ID change, target switch or editor reset. */
export const useExternalDataRequest = (
  data: SoftExternalIds & { vndbRelationId?: string },
  target?: number
) => {
  const key = `${target ?? ''}:${buildSoftExternalIdSignature(data)}:${data.vndbRelationId ?? ''}`
  const latest = useRef(key)
  latest.current = key
  const mounted = useRef(true)
  const sequence = useRef(0)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  return (next?: SoftExternalIds & { vndbRelationId?: string }) => {
    const expected = next
      ? `${target ?? ''}:${buildSoftExternalIdSignature(next)}:${next.vndbRelationId ?? ''}`
      : key
    if (next) latest.current = expected
    const request = ++sequence.current
    return () =>
      mounted.current &&
      latest.current === expected &&
      sequence.current === request
  }
}
