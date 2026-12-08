'use client'

import { useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { kunFetchGet } from '~/utils/kunFetch'
import { normalizeVndbRelationIdInput } from '~/utils/externalIds'
import {
  buildSoftExternalIdSignature,
  buildSoftDuplicateFetchMessage,
  getMatchedSoftFields,
  getUnconfirmedMatchedSoftFields,
  normalizeSoftExternalIds,
  pruneChangedSoftExternalIdConfirmation,
  type BlockedExternalFetch,
  type ExternalFetchSource,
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
  source: ExternalFetchSource,
  excludeId?: number
) => {
  try {
    const result = await fetchSoftDuplicateResult(input, excludeId)
    if (typeof result === 'string') {
      toast.error(result)
      return false
    }
    const unconfirmed = getUnconfirmedMatchedSoftFields(
      input,
      getMatchedSoftFields(result)
    )
    if (unconfirmed.length) {
      toast.error(buildSoftDuplicateFetchMessage(input, unconfirmed, source))
      return false
    }
    return true
  } catch {
    toast.error('查重失败，请稍后重试')
    return false
  }
}

export const useSoftDuplicateConfirmation = (
  data: SoftExternalIdConfirmation & { vndbRelationId?: string },
  onConfirmationChange: (checked: boolean, key: string) => void,
  options: {
    excludeId?: number
    allowLegacyVndb?: boolean
    initialConfirmedKey?: string
    resetKey?: string | number
  } = {}
) => {
  const signature = buildSoftExternalIdSignature(data)
  const scope = `${options.excludeId ?? ''}:${options.resetKey ?? ''}`
  const latest = useRef({ data, signature, options, onConfirmationChange })
  latest.current = { data, signature, options, onConfirmationChange }
  const [state, setState] = useState<{
    key: string
    result: ExternalIdDuplicateResponse
    error?: string
  } | null>(null)
  const [blockedFetches, setBlockedFetches] = useState<BlockedExternalFetch[]>(
    []
  )
  const previous = useRef(data)
  const acknowledgement = pruneChangedSoftExternalIdConfirmation(
    previous.current,
    data
  )
  const sequence = useRef(0)
  const generation = useRef(0)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const contextKey = `${scope}:${signature}`
  const currentContext = () => {
    const current = latest.current
    return `${current.options.excludeId ?? ''}:${current.options.resetKey ?? ''}:${current.signature}`
  }

  const load = async (next: SoftExternalIds) => {
    const key = `${scope}:${buildSoftExternalIdSignature(next)}`
    const startingContext = currentContext()
    const request = ++sequence.current
    const requestGeneration = generation.current
    const isCurrent = () =>
      mounted.current &&
      requestGeneration === generation.current &&
      (key === currentContext() || startingContext === currentContext())
    let result
    try {
      result = await fetchSoftDuplicateResult(next, options.excludeId)
      if (!isCurrent()) return null
      if (typeof result === 'string') throw new Error(result)
    } catch (error) {
      if (!isCurrent() || request !== sequence.current) return null
      throw error
    }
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
        if (mounted.current && contextKey === currentContext()) {
          setState((previous) => ({
            key: contextKey,
            result: previous?.key === contextKey ? previous.result : {},
            error: error instanceof Error ? error.message : '查重失败'
          }))
        }
      })
    }, 400)
    return () => clearTimeout(timer)
  }, [contextKey])

  useEffect(() => {
    previous.current = data
    if (
      acknowledgement.isDuplicate !== data.isDuplicate ||
      acknowledgement.duplicateConfirmedKey !== data.duplicateConfirmedKey
    ) {
      latest.current.onConfirmationChange(
        Boolean(acknowledgement.isDuplicate),
        acknowledgement.duplicateConfirmedKey ?? ''
      )
    }
  }, [
    signature,
    data.isDuplicate,
    data.duplicateConfirmedKey,
    options.allowLegacyVndb
  ])

  const result = state?.key === contextKey ? state.result : {}
  const matchedFields = getMatchedSoftFields(result)
  const unconfirmedFields = getUnconfirmedMatchedSoftFields(
    acknowledgement,
    matchedFields,
    options
  )
  const confirmed = matchedFields.length > 0 && unconfirmedFields.length === 0

  useEffect(() => {
    setBlockedFetches([])
  }, [scope])

  useEffect(() => {
    const ids = normalizeSoftExternalIds(data)
    const noDuplicates =
      state?.key === contextKey &&
      !state.error &&
      !getMatchedSoftFields(state.result).length
    setBlockedFetches((current) => {
      const next = current.filter((item) => {
        const currentId =
          item.field === 'vndbRelationId'
            ? normalizeVndbRelationIdInput(
                data.vndbRelationId ?? ''
              ).toLowerCase()
            : ids[item.field]
        return (
          !noDuplicates &&
          Boolean(item.blockedId) &&
          currentId === item.blockedId
        )
      })
      return next.length === current.length ? current : next
    })
  }, [contextKey, data.vndbRelationId, state])

  const beforeFetch = async (
    next: SoftExternalIds,
    source: ExternalFetchSource
  ) => {
    try {
      const result = await load(next)
      if (!result) return false
      const current = latest.current
      const input = pruneChangedSoftExternalIdConfirmation(current.data, {
        ...current.data,
        ...normalizeSoftExternalIds(next)
      })
      const unconfirmed = getUnconfirmedMatchedSoftFields(
        input,
        getMatchedSoftFields(result),
        current.options
      )
      if (unconfirmed.length) {
        const sourceKey = source.field.slice(
          0,
          -2
        ) as BlockedExternalFetch['sourceKey']
        const blockedId =
          source.field === 'vndbRelationId'
            ? normalizeVndbRelationIdInput(
                current.data.vndbRelationId ?? ''
              ).toLowerCase()
            : normalizeSoftExternalIds(next)[source.field]
        setBlockedFetches((items) => [
          ...items.filter((item) => item.sourceKey !== sourceKey),
          { ...source, sourceKey, blockedId }
        ])
        toast.error(buildSoftDuplicateFetchMessage(next, unconfirmed, source))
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
    result,
    error: state?.key === contextKey ? state.error : undefined,
    confirmed,
    unconfirmedFields,
    blockedFetches,
    beforeFetch,
    clearBlockedFetch: (
      source: 'vndb' | 'bangumi' | 'steam',
      relationId?: string
    ) => {
      setBlockedFetches((items) =>
        items.filter(
          (item) =>
            !(
              item.sourceKey === source ||
              (source === 'vndb' &&
                relationId &&
                item.sourceKey === 'vndbRelation')
            )
        )
      )
    },
    reset: () => {
      ++sequence.current
      ++generation.current
      setState(null)
      setBlockedFetches([])
    },
    setConfirmed: (checked: boolean) =>
      onConfirmationChange(checked, checked ? signature : '')
  }
}
