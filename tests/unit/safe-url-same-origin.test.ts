import { describe, expect, it } from 'vitest'
import { isSameOriginHref } from '~/utils/safeUrl'

const origin = 'http://127.0.0.1:3300'

describe('isSameOriginHref', () => {
  it.each([
    '/doc/x',
    '#a',
    '?q=1',
    'doc/x',
    'http://127.0.0.1:3300/otomegame',
    'HTTP://127.0.0.1:3300/upper-case-scheme'
  ])('treats %s as a site link', (href) => {
    expect(isSameOriginHref(href, origin)).toBe(true)
  })

  it.each([
    'https://example.com/a',
    'https://127.0.0.1:3300/other-scheme',
    'http://127.0.0.1:3301/other-port',
    '//other.example/path',
    'magnet:?xt=urn:btih:demo',
    'mailto:someone@example.com'
  ])('treats %s as an off-site link', (href) => {
    expect(isSameOriginHref(href, origin)).toBe(false)
  })

  it.each([
    ['http://', origin],
    ['http://[::1', origin],
    ['/doc/x', 'not a url']
  ])('returns false without throwing for %s against %s', (href, base) => {
    expect(() => isSameOriginHref(href, base)).not.toThrow()
    expect(isSameOriginHref(href, base)).toBe(false)
  })
})
