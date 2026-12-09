import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  CLOUDREVE_PAN_DOMAIN,
  extractCloudreveShareKey,
  fetchCloudreveShareSize,
  formatSize,
  shouldAutoFetchCloudreveSize
} from '~/utils/cloudreveShareSize'

describe('cloudreveShareSize utilities', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  describe('extractCloudreveShareKey', () => {
    it('extracts share key from standard /s/<key> URLs', () => {
      expect(
        extractCloudreveShareKey(`https://${CLOUDREVE_PAN_DOMAIN}/s/abc123_X-9`)
      ).toBe('abc123_X-9')
      expect(
        extractCloudreveShareKey(
          `  https://${CLOUDREVE_PAN_DOMAIN}/s/trimmedKey?pwd=1234  `
        )
      ).toBe('trimmedKey')
    })

    it('extracts share key from hash-routed /#/s/<key> URLs', () => {
      expect(
        extractCloudreveShareKey(`https://${CLOUDREVE_PAN_DOMAIN}/#/s/hashKey9`)
      ).toBe('hashKey9')
    })

    it('falls back to parseResourceLink for pasted share text', () => {
      expect(
        extractCloudreveShareKey(
          `资源分享：https://${CLOUDREVE_PAN_DOMAIN}/s/textKey88 提取码：abcd`
        )
      ).toBe('textKey88')
    })

    it('rejects non-otoame hosts, query spoofing, and empty keys', () => {
      expect(extractCloudreveShareKey('')).toBe('')
      expect(extractCloudreveShareKey('   ')).toBe('')
      expect(extractCloudreveShareKey(`https://${CLOUDREVE_PAN_DOMAIN}/`)).toBe(
        ''
      )
      expect(
        extractCloudreveShareKey('https://example.com/s/notOtoame')
      ).toBe('')
      expect(
        extractCloudreveShareKey(
          `https://evil.example/?redirect=https://${CLOUDREVE_PAN_DOMAIN}/s/spoof`
        )
      ).toBe('')
      expect(extractCloudreveShareKey('pan.otoame.top without protocol')).toBe(
        ''
      )
    })
  })

  describe('formatSize', () => {
    it('formats values below 1 GiB as MB with 3 decimal places', () => {
      expect(formatSize(512 * 1024 ** 2)).toBe('512.000 MB')
      expect(formatSize(1024 ** 2 * 12.3456)).toBe('12.346 MB')
    })

    it('formats values at or above 1 GiB as GB with 4 significant digits', () => {
      expect(formatSize(1024 ** 3)).toBe('1 GB')
      expect(formatSize(1.5 * 1024 ** 3)).toBe('1.5 GB')
      expect(formatSize(12.3456 * 1024 ** 3)).toBe('12.35 GB')
    })
  })

  describe('shouldAutoFetchCloudreveSize', () => {
    it('returns trimmed content only when enabled, touchgal, empty size, and pan.otoame.top', () => {
      expect(
        shouldAutoFetchCloudreveSize({
          storage: 'touchgal',
          content: '  https://pan.otoame.top/s/ok1  ',
          size: '   '
        })
      ).toBe('https://pan.otoame.top/s/ok1')

      expect(
        shouldAutoFetchCloudreveSize({
          disabled: true,
          storage: 'touchgal',
          content: 'https://pan.otoame.top/s/ok1',
          size: ''
        })
      ).toBeNull()

      expect(
        shouldAutoFetchCloudreveSize({
          storage: 'user',
          content: 'https://pan.otoame.top/s/ok1',
          size: ''
        })
      ).toBeNull()

      expect(
        shouldAutoFetchCloudreveSize({
          storage: 'touchgal',
          content: 'https://pan.otoame.top/s/ok1',
          size: '1 GB'
        })
      ).toBeNull()

      expect(
        shouldAutoFetchCloudreveSize({
          storage: 'touchgal',
          content: 'https://pan.baidu.com/s/other',
          size: ''
        })
      ).toBeNull()
    })
  })

  describe('fetchCloudreveShareSize', () => {
    it('fetches share size via proxy route and returns positive byte count', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ size: 2048 })
      })
      vi.stubGlobal('fetch', fetchMock)

      const size = await fetchCloudreveShareSize(
        'https://pan.otoame.top/s/validKey'
      )
      expect(size).toBe(2048)
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/cloudreve/share-size?key=validKey',
        undefined
      )
    })

    it('returns null without calling fetch when key cannot be extracted', async () => {
      const fetchMock = vi.fn()
      vi.stubGlobal('fetch', fetchMock)

      expect(
        await fetchCloudreveShareSize('https://pan.otoame.top/')
      ).toBeNull()
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it('returns null on HTTP error, non-positive size, or network failure', async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce({ ok: false, status: 404 })
        .mockResolvedValueOnce({ ok: true, json: async () => ({ size: 0 }) })
        .mockRejectedValueOnce(new Error('network'))
      vi.stubGlobal('fetch', fetchMock)

      expect(
        await fetchCloudreveShareSize('https://pan.otoame.top/s/k1')
      ).toBeNull()
      expect(
        await fetchCloudreveShareSize('https://pan.otoame.top/s/k2')
      ).toBeNull()
      expect(
        await fetchCloudreveShareSize('https://pan.otoame.top/s/k3')
      ).toBeNull()
    })

    it('respects pre-aborted and in-flight AbortSignal without throwing', async () => {
      const preAborted = new AbortController()
      preAborted.abort()
      const fetchMock = vi.fn()
      vi.stubGlobal('fetch', fetchMock)

      expect(
        await fetchCloudreveShareSize('https://pan.otoame.top/s/pre', {
          signal: preAborted.signal
        })
      ).toBeNull()
      expect(fetchMock).not.toHaveBeenCalled()

      const controller = new AbortController()
      fetchMock.mockImplementationOnce(
        (_url: string, init?: RequestInit) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => {
              reject(new DOMException('Aborted', 'AbortError'))
            })
          })
      )
      const promise = fetchCloudreveShareSize('https://pan.otoame.top/s/mid', {
        signal: controller.signal
      })
      controller.abort()
      expect(await promise).toBeNull()
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/cloudreve/share-size?key=mid',
        { signal: controller.signal }
      )
    })
  })
})
