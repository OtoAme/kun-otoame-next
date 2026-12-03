import { describe, expect, it } from 'vitest'
import {
  notificationDestination,
  notificationReviewHref
} from '~/utils/notificationRoutes'

describe('notification destinations', () => {
  it.each([
    [
      '/admin/submission/12',
      '/dashboard/inbox?kinds=submission&kind=submission&id=12'
    ],
    [
      '/admin/submission?status=rejected&page=3&query=game',
      '/dashboard/inbox?kinds=submission&submissionStatus=rejected&submissionPage=3&search=game'
    ],
    ['/admin/resource-apply', '/dashboard/inbox?kinds=resource-apply'],
    ['/admin/creator/', '/dashboard/creator'],
    ['/admin/shoutbox?shoutbox=8', '/dashboard/shoutbox?shoutbox=8'],
    ['/admin/otomegame', '/dashboard/game'],
    ['/admin/stickers', '/dashboard/sticker'],
    [
      '/admin/user/7/moemoepoint?page=2',
      '/dashboard/user/7/moemoepoint?page=2'
    ],
    [
      '/admin/resource/link/9?linkId=20',
      '/dashboard/resource?searchField=id&search=9&id=9'
    ],
    ['/admin', '/dashboard'],
    ['/admin/feedback', '/dashboard'],
    ['/admin/report', '/dashboard'],
    ['/admin/rating-report', '/dashboard'],
    ['/admin/unknown', '/dashboard']
  ])('resolves %s to a supported console page', (legacy, expected) => {
    expect(notificationDestination(legacy)).toBe(expected)
  })

  it.each([
    'creator',
    'resource',
    'comment',
    'rating',
    'user',
    'log',
    'setting',
    'email'
  ])('preserves query and anchor on the migrated %s page', (page) => {
    expect(notificationDestination(`/admin/${page}?page=2#details`)).toBe(
      `/dashboard/${page}?page=2#details`
    )
  })

  it('does not turn unrelated or external paths into local administration links', () => {
    for (const target of [
      '/administrator',
      '/help/4#answer-8',
      '/workspace/issues/7',
      '//other.test/admin/creator',
      'https://other.test/admin/creator'
    ]) {
      expect(notificationDestination(target, 'https://example.test')).toBe(
        target
      )
    }
    expect(
      notificationDestination(
        'https://example.test/admin/creator',
        'https://example.test'
      )
    ).toBe('/dashboard/creator')
  })

  it('opens the exact pending resource independently of list pagination', () => {
    expect(notificationReviewHref('resource-apply', 45)).toBe(
      '/dashboard/inbox?kinds=resource-apply&kind=resource-apply&id=45'
    )
  })
})
