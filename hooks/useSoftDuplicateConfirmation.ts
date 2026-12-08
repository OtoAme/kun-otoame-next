'use client'

import { useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { kunFetchGet } from '~/utils/kunFetch'
import {
  buildSoftExternalIdSignature,
  hasValidSoftExternalIdConfirmation,
  normalizeSoftExternalIds,
  SOFT_DUPLICATE_CONFIRMATION_MESSAGE,
  type ExternalIdDuplicateResponse,
  type SoftExternalIdConfirmation,
  type SoftExternalIds
} from '~/utils/softExternalIds'

export const fetchSoftDuplicateResult = (
  input: SoftExternalIds,
  excludeId?: number
) =>
  kunFetchGet<ExternalIdDuplicateResponse | string>('/edit/duplicate', {
    ...normalizeSoftExternalIds(input),
    ...(excludeId ? { excludeId: String(excludeId) } : {})
  })

/** Also used by standalone inputs; mounted editors provide the shared guard. */
export const checkSoftDuplicateFetch = async (
  input: SoftExternalIdConfirmation,
  excludeId?: number
) => {
  try {
    const result = await fetchSoftDuplicateResult(input, excludeId)
    if (typeof result === 'string') {
      toast.error(result)
      return false
    }
    if (result.uniqueId && !hasValidSoftExternalIdConfirmation(input)) {
      toast.error(SOFT_DUPLICATE_CONFIRMATION_MESSAGE)
      return false
    }
    return true
  } catch {
    toast.error('查重失败，请稍后重试')
    return false
  }
}

export const useSoftDuplicateConfirmation = (
  data: SoftExternalIdConfirmation,
  onConfirmationChange: (checked: boolean, key: string) => void,
  options: {
    excludeId?: number
    allowLegacyVndb?: boolean
    initialConfirmedKey?: string
  } = {}
) => {
  const signature = buildSoftExternalIdSignature(data)
  const latest = useRef({ data, signature, options, onConfirmationChange })
  latest.current = { data, signature, options, onConfirmationChange }
  const [state, setState] = useState<{
    key: string
    result: ExternalIdDuplicateResponse
    error?: string
  } | null>(null)
  const sequence = useRef(0)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const contextKey = `${options.excludeId ?? ''}:${signature}`

  const load = async (next: SoftExternalIds) => {
    const key = `${options.excludeId ?? ''}:${buildSoftExternalIdSignature(next)}`
    const startingContext = `${latest.current.options.excludeId ?? ''}:${latest.current.signature}`
    const request = ++sequence.current
    const result = await fetchSoftDuplicateResult(next, options.excludeId)
    if (typeof result === 'string') throw new Error(result)
    const current = latest.current
    const currentContext = `${current.options.excludeId ?? ''}:${current.signature}`
    if (
      !mounted.current ||
      (key !== currentContext && startingContext !== currentContext)
    )
      return null
    if (request === sequence.current) setState({ key, result })
    return result
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      const ids = normalizeSoftExternalIds(latest.current.data)
      if (!ids.vndbId && !ids.bangumiId && !ids.steamId) {
        setState(null)
        return
      }
      void load(latest.current.data).catch((error) => {
        if (
          mounted.current &&
          contextKey ===
            `${latest.current.options.excludeId ?? ''}:${latest.current.signature}`
        ) {
          setState({
            key: contextKey,
            result: {},
            error: error instanceof Error ? error.message : '查重失败'
          })
        }
      })
    }, 400)
    return () => clearTimeout(timer)
  }, [contextKey])

  useEffect(() => {
    if (
      data.isDuplicate &&
      !hasValidSoftExternalIdConfirmation(data, options.allowLegacyVndb)
    ) {
      latest.current.onConfirmationChange(false, '')
    }
  }, [
    signature,
    data.isDuplicate,
    data.duplicateConfirmedKey,
    options.allowLegacyVndb
  ])

  const confirmed =
    hasValidSoftExternalIdConfirmation(data, options.allowLegacyVndb) ||
    options.initialConfirmedKey === signature
  const beforeFetch = async (next: SoftExternalIds) => {
    try {
      const result = await load(next)
      if (!result) return false
      const current = latest.current
      const key = buildSoftExternalIdSignature(next)
      if (
        result.uniqueId &&
        !(
          (key === current.signature &&
            hasValidSoftExternalIdConfirmation(
              current.data,
              current.options.allowLegacyVndb
            )) ||
          current.options.initialConfirmedKey === key
        )
      ) {
        toast.error(SOFT_DUPLICATE_CONFIRMATION_MESSAGE)
        return false
      }
      return true
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : '查重失败，请稍后重试'
      )
      return false
    }
  }
  return {
    result: state?.key === contextKey ? state.result : {},
    error: state?.key === contextKey ? state.error : undefined,
    confirmed,
    beforeFetch,
    setConfirmed: (checked: boolean) =>
      onConfirmationChange(checked, checked ? signature : '')
  }
}
