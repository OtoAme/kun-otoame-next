import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  parsePatchLookupInput,
  sanitizePatchLookupQueryForRequest
} from '~/utils/patch/parsePatchLookupInput'

const main = 'https://www.otoame.top'
const slug = { kind: 'url_slug', exactUniqueId: 'Ab12Cd34' }
const invalidSite = { kind: 'invalid_url', reason: '仅支持本站游戏条目链接' }
const invalidPage = {
  kind: 'invalid_url',
  reason: '该链接不是游戏条目详情页地址'
}

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_KUN_PATCH_ADDRESS_DEV', 'http://localhost:3010')
  vi.stubEnv('NEXT_PUBLIC_KUN_PATCH_ADDRESS_PROD', 'https://prod.example.test')
})

afterEach(() => vi.unstubAllEnvs())

describe('parsePatchLookupInput', () => {
  it.each([
    'https://www.otoame.top/Ab12Cd34',
    ' https://www.otoame.top/Ab12Cd34?resourceId=99#resource-99 ',
    'https://www.otoame.top/Ab12Cd34/',
    'http://localhost:3010/Ab12Cd34',
    'https://PROD.example.test/Ab12Cd34',
    '/Ab12Cd34',
    '/Ab12Cd34/?resourceId=99#resource-99'
  ])('recognizes a detail link %s', (input) => {
    expect(parsePatchLookupInput(input)).toEqual(slug)
  })

  it.each([
    'https://www.otoame.top.evil.test/Ab12Cd34',
    'http://localhost:3011/Ab12Cd34',
    'https://user:pass@www.otoame.top/Ab12Cd34',
    'https://user@www.otoame.top/Ab12Cd34',
    'https://',
    '//evil.com/Ab12Cd34',
    '//www.otoame.top/Ab12Cd34'
  ])('rejects an untrusted address %s', (input) => {
    expect(parsePatchLookupInput(input)).toEqual(invalidSite)
  })

  it('ignores invalid configured addresses', () => {
    vi.stubEnv('NEXT_PUBLIC_KUN_PATCH_ADDRESS_DEV', 'invalid')
    vi.stubEnv('NEXT_PUBLIC_KUN_PATCH_ADDRESS_PROD', 'ftp://other.test')
    expect(parsePatchLookupInput('https://other.test/Ab12Cd34')).toEqual(
      invalidSite
    )
    expect(parsePatchLookupInput(main + '/Ab12Cd34')).toEqual(slug)
  })

  it.each([
    '/',
    '/tag/12',
    '/dashboard/resource',
    '/Ab12Cd34/sub',
    '/Ab12Cd34//',
    '/tag/../Ab12Cd34',
    '/resource',
    '/register',
    '/redirect',
    '/settings',
    '/shoutbox',
    '/ReSoUrCe/'
  ])('rejects non-detail pages at %s', (path) => {
    expect(parsePatchLookupInput(path)).toEqual(invalidPage)
    expect(parsePatchLookupInput(main + path)).toEqual(invalidPage)
  })

  it.each(['/short', '/Ab12_d34', '/Ab12Cd345'])('rejects %s', (path) => {
    expect(parsePatchLookupInput(path)).toEqual({
      kind: 'invalid_url',
      reason: '未识别到有效的 8 位条目短码'
    })
  })

  it('recognizes empty input', () => {
    expect(parsePatchLookupInput(' \t ')).toEqual({ kind: 'empty' })
  })

  it.each(['resource', 'SETTINGS', '游戏 别名', '#游戏'])(
    'searches plain text %s as a keyword only',
    (keyword) => {
      expect(parsePatchLookupInput(' ' + keyword + ' ')).toEqual({
        kind: 'keyword',
        keyword,
        exactId: null,
        exactUniqueId: null
      })
    }
  )

  it.each(['Ab12Cd34', 'ab12cd34', 'BlueMoon'])(
    'retains the case of both the code and the title %s',
    (keyword) => {
      expect(parsePatchLookupInput(keyword)).toEqual({
        kind: 'slug_or_keyword',
        exactUniqueId: keyword,
        exactId: null,
        keyword
      })
    }
  )

  it.each([
    ['#123', 123],
    ['#0000123', 123],
    ['#9999999', 9_999_999]
  ] as const)('looks up only the ID for %s', (input, exactId) => {
    expect(parsePatchLookupInput(input)).toEqual({ kind: 'exact_id', exactId })
  })

  it.each(['#0', '#10000000', '#9999999999'])('rejects ID %s', (input) => {
    expect(parsePatchLookupInput(input)).toEqual({
      kind: 'invalid_id',
      reason: '条目 ID 超出有效范围'
    })
  })

  it.each([
    ['999', 999, null],
    ['0', null, null],
    ['0999', null, null],
    ['9999999', 9_999_999, null],
    ['00123456', null, '00123456'],
    ['12345678', null, '12345678'],
    ['123456789', null, null]
  ] as const)(
    'keeps %s searchable as a title',
    (keyword, exactId, exactUniqueId) => {
      expect(parsePatchLookupInput(keyword)).toEqual({
        kind: 'number_or_keyword',
        exactId,
        exactUniqueId,
        keyword
      })
    }
  )
})

describe('sanitizePatchLookupQueryForRequest', () => {
  it.each([main + '/Ab12Cd34', '/Ab12Cd34', '/00123456'])(
    'removes query and fragment from %s without changing lookup semantics',
    (link) => {
      const cleaned = sanitizePatchLookupQueryForRequest(
        ' ' + link + '?resourceId=99#resource-99 '
      )
      expect(cleaned).not.toMatch(/[?#]/)
      expect(parsePatchLookupInput(cleaned)).toEqual(
        parsePatchLookupInput(link)
      )
    }
  )

  it.each(['#123', '999', 'Who? #1', 'Ab12Cd34'])('trims only %s', (text) => {
    expect(sanitizePatchLookupQueryForRequest(' ' + text + ' ')).toBe(text)
  })

  it('removes credentials without turning a rejected URL into a valid lookup', () => {
    const query = sanitizePatchLookupQueryForRequest(
      'https://user:pass@www.otoame.top/Ab12Cd34?private=1#part'
    )
    expect(query).not.toMatch(/user|pass|private|part/)
    expect(parsePatchLookupInput(query)).toEqual(invalidSite)
  })
})
