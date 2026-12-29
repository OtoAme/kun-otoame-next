import React, { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { JSDOM } from 'jsdom'
import { createRoot, type Root } from 'react-dom/client'
import {
  DEFAULT_KUN_STARFIELD_MODE,
  KUN_STARFIELD_CHANGE_EVENT,
  KUN_STARFIELD_COOKIE_MAX_AGE_SECONDS,
  KUN_STARFIELD_STORAGE_KEY,
  isKunStarfieldMode,
  readKunStarfieldCookie,
  resolveKunStarfieldMode,
  serializeKunStarfieldCookie
} from '~/constants/starfield'
import {
  KUN_SITE_THEME_COOKIE_MAX_AGE_SECONDS,
  serializeKunSiteThemeCookie
} from '~/constants/theme'

globalThis.React = React

const nextNavigationMock = vi.hoisted(() => ({
  pathname: '/'
}))

vi.mock('next/navigation', () => ({
  usePathname: () => nextNavigationMock.pathname
}))

describe('starfield mode values', () => {
  it('defaults to the background layer', () => {
    expect(DEFAULT_KUN_STARFIELD_MODE).toBe('background')
  })

  it('accepts only the three modes', () => {
    expect(isKunStarfieldMode('overlay')).toBe(true)
    expect(isKunStarfieldMode('background')).toBe(true)
    expect(isKunStarfieldMode('off')).toBe(true)
    expect(isKunStarfieldMode('dark')).toBe(false)
    expect(isKunStarfieldMode(undefined)).toBe(false)
    expect(resolveKunStarfieldMode('nope')).toBe('background')
    expect(resolveKunStarfieldMode('off')).toBe('off')
  })
})

describe('starfield cookie helpers', () => {
  it('reads valid starfield cookie values', () => {
    expect(readKunStarfieldCookie('foo=bar; kun-starfield=overlay')).toBe(
      'overlay'
    )
    expect(readKunStarfieldCookie('kun-starfield=off; a=b')).toBe('off')
    expect(readKunStarfieldCookie('kun-starfield=%62ackground')).toBe(
      'background'
    )
  })

  it('ignores missing, invalid and look-alike cookies', () => {
    expect(readKunStarfieldCookie(undefined)).toBeUndefined()
    expect(readKunStarfieldCookie('')).toBeUndefined()
    expect(readKunStarfieldCookie('kun-starfield=sparkle')).toBeUndefined()
    expect(readKunStarfieldCookie('kun-starfield-x=off')).toBeUndefined()
    expect(readKunStarfieldCookie('kun-starfield=%E0%A4%A')).toBeUndefined()
  })

  it('serializes with the site theme cookie attributes', () => {
    const cookie = serializeKunStarfieldCookie('overlay', true)
    const themeCookie = serializeKunSiteThemeCookie('touchgal', true)

    expect(KUN_STARFIELD_COOKIE_MAX_AGE_SECONDS).toBe(
      KUN_SITE_THEME_COOKIE_MAX_AGE_SECONDS
    )
    expect(cookie).toBe(
      `kun-starfield=overlay; Path=/; Max-Age=${KUN_STARFIELD_COOKIE_MAX_AGE_SECONDS}; SameSite=Lax; Secure`
    )
    expect(cookie.split('; ').slice(1)).toEqual(
      themeCookie.split('; ').slice(1)
    )
    expect(cookie).not.toContain('Domain=')
    expect(serializeKunStarfieldCookie('off')).not.toContain('Secure')
  })
})

describe('starfield boot script', () => {
  let dom: JSDOM | undefined

  afterEach(() => {
    dom?.window.close()
    dom = undefined
    vi.resetModules()
  })

  const boot = async ({
    serverMode,
    storageMode,
    cookieMode,
    url = 'https://www.otoame.top/'
  }: {
    serverMode?: string
    storageMode?: string
    cookieMode?: string
    url?: string
  }) => {
    const attribute =
      serverMode === undefined ? '' : ` data-kun-starfield="${serverMode}"`
    dom = new JSDOM(`<!doctype html><html${attribute}><body></body></html>`, {
      url,
      runScripts: 'outside-only'
    })

    if (storageMode !== undefined) {
      dom.window.localStorage.setItem(KUN_STARFIELD_STORAGE_KEY, storageMode)
    }
    if (cookieMode !== undefined) {
      dom.window.document.cookie = `${KUN_STARFIELD_STORAGE_KEY}=${cookieMode}; Path=/`
    }

    const { starfieldScript } = await import(
      '~/components/kun/theme/StarfieldScript'
    )
    dom.window.eval(starfieldScript)

    const window = dom.window
    return {
      mode: window.document.documentElement.dataset.kunStarfield,
      source: window.document.documentElement.dataset.kunStarfieldSource,
      storage: window.localStorage.getItem(KUN_STARFIELD_STORAGE_KEY),
      cookie: readKunStarfieldCookie(window.document.cookie)
    }
  }

  it('prefers browser storage over cookie and server value', async () => {
    const result = await boot({
      serverMode: 'background',
      storageMode: 'off',
      cookieMode: 'overlay'
    })

    expect(result).toEqual({
      mode: 'off',
      source: 'client',
      storage: 'off',
      cookie: 'off'
    })
  })

  it('uses the cookie when storage is missing or invalid', async () => {
    expect(
      await boot({ serverMode: 'background', cookieMode: 'overlay' })
    ).toMatchObject({ mode: 'overlay', storage: 'overlay', cookie: 'overlay' })

    expect(
      await boot({
        serverMode: 'background',
        storageMode: 'sparkle',
        cookieMode: 'off'
      })
    ).toMatchObject({ mode: 'off', storage: 'off', cookie: 'off' })
  })

  it('falls back to the server value, then the default', async () => {
    expect(await boot({ serverMode: 'overlay' })).toMatchObject({
      mode: 'overlay',
      storage: 'overlay',
      cookie: 'overlay'
    })

    expect(await boot({ serverMode: 'sparkle' })).toMatchObject({
      mode: 'background',
      storage: 'background',
      cookie: 'background'
    })

    expect(await boot({})).toMatchObject({
      mode: 'background',
      storage: 'background',
      cookie: 'background'
    })
  })

  it('writes the cookie with the theme attributes and https Secure rule', async () => {
    const writes: string[] = []
    const capture = (url: string) => {
      dom = new JSDOM(
        '<!doctype html><html data-kun-starfield="background"><body></body></html>',
        { url, runScripts: 'outside-only' }
      )
      dom.window.localStorage.setItem(KUN_STARFIELD_STORAGE_KEY, 'off')
      Object.defineProperty(dom.window.document, 'cookie', {
        configurable: true,
        get: () => '',
        set: (value: string) => {
          writes.push(value)
        }
      })
      return dom
    }

    const { starfieldScript } = await import(
      '~/components/kun/theme/StarfieldScript'
    )

    capture('https://www.otoame.top/').window.eval(starfieldScript)
    dom?.window.close()
    capture('http://192.168.0.2:3000/').window.eval(starfieldScript)

    expect(writes).toEqual([
      serializeKunStarfieldCookie('off', true),
      serializeKunStarfieldCookie('off', false)
    ])
  })

  it('skips write-back when storage and cookie already match', async () => {
    dom = new JSDOM(
      '<!doctype html><html data-kun-starfield="background"><body></body></html>',
      { url: 'https://www.otoame.top/', runScripts: 'outside-only' }
    )
    dom.window.localStorage.setItem(KUN_STARFIELD_STORAGE_KEY, 'overlay')
    dom.window.document.cookie = serializeKunStarfieldCookie('overlay', true)
    const setItem = vi.spyOn(dom.window.Storage.prototype, 'setItem')

    const { starfieldScript } = await import(
      '~/components/kun/theme/StarfieldScript'
    )
    dom.window.eval(starfieldScript)

    expect(dom.window.document.documentElement.dataset.kunStarfield).toBe(
      'overlay'
    )
    expect(setItem).not.toHaveBeenCalled()
  })
})

describe('useKunStarfield synchronization', () => {
  let root: Root | undefined
  let dom: JSDOM | undefined

  afterEach(async () => {
    await act(async () => {
      root?.unmount()
    })
    root = undefined
    dom?.window.close()
    dom = undefined
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  const setup = (html = '<html data-kun-starfield="background">') => {
    dom = new JSDOM(
      `<!doctype html>${html}<body><div id="root"></div></body></html>`,
      { url: 'https://www.otoame.top/' }
    )

    vi.stubGlobal('window', dom.window)
    vi.stubGlobal('document', dom.window.document)
    vi.stubGlobal('localStorage', dom.window.localStorage)
    vi.stubGlobal('CustomEvent', dom.window.CustomEvent)
    vi.stubGlobal('StorageEvent', dom.window.StorageEvent)
    vi.stubGlobal('React', React)
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)

    return dom.window
  }

  const renderProbe = async () => {
    const { useKunStarfield } = await import('~/hooks/useKunStarfield')
    const Probe = () => {
      const { mode } = useKunStarfield()
      return React.createElement('output', { id: 'mode' }, mode)
    }

    root = createRoot(dom!.window.document.getElementById('root')!)
    await act(async () => {
      root!.render(React.createElement(Probe))
    })

    return () => dom!.window.document.getElementById('mode')?.textContent
  }

  it('syncs stored choice to <html> on subscribe', async () => {
    const window = setup()
    window.localStorage.setItem(KUN_STARFIELD_STORAGE_KEY, 'overlay')

    const readMode = await renderProbe()

    expect(readMode()).toBe('overlay')
    expect(window.document.documentElement.dataset.kunStarfield).toBe('overlay')
    expect(readKunStarfieldCookie(window.document.cookie)).toBe('overlay')
  })

  it('follows the custom change event from setKunStarfieldMode', async () => {
    const window = setup()
    const readMode = await renderProbe()
    const { setKunStarfieldMode } = await import('~/hooks/useKunStarfield')
    const listener = vi.fn()
    window.addEventListener(KUN_STARFIELD_CHANGE_EVENT, listener)

    await act(async () => {
      setKunStarfieldMode('off')
    })

    expect(readMode()).toBe('off')
    expect(listener).toHaveBeenCalledTimes(1)
    expect(listener.mock.calls[0][0].detail).toBe('off')
    expect(window.document.documentElement.dataset.kunStarfield).toBe('off')
    expect(window.localStorage.getItem(KUN_STARFIELD_STORAGE_KEY)).toBe('off')
    expect(readKunStarfieldCookie(window.document.cookie)).toBe('off')
  })

  it('follows storage events from other tabs', async () => {
    const window = setup()
    const readMode = await renderProbe()

    await act(async () => {
      // The other tab writes the shared storage and cookie, then the browser
      // notifies this tab.
      window.localStorage.setItem(KUN_STARFIELD_STORAGE_KEY, 'overlay')
      window.document.cookie = serializeKunStarfieldCookie('overlay', true)
      window.dispatchEvent(
        new window.StorageEvent('storage', {
          key: KUN_STARFIELD_STORAGE_KEY,
          newValue: 'overlay'
        })
      )
    })

    expect(readMode()).toBe('overlay')
    expect(window.document.documentElement.dataset.kunStarfield).toBe('overlay')

    await act(async () => {
      window.dispatchEvent(
        new window.StorageEvent('storage', {
          key: 'unrelated',
          newValue: 'off'
        })
      )
    })
    expect(readMode()).toBe('overlay')

    await act(async () => {
      window.localStorage.clear()
      window.dispatchEvent(new window.StorageEvent('storage', { key: null }))
    })

    // Only storage was cleared, so the cookie still carries the choice.
    expect(readMode()).toBe('overlay')

    await act(async () => {
      window.document.cookie = `${KUN_STARFIELD_STORAGE_KEY}=; Path=/; Max-Age=0`
      window.dispatchEvent(new window.StorageEvent('storage', { key: null }))
    })
    expect(readMode()).toBe('background')
    expect(window.document.documentElement.dataset.kunStarfield).toBe(
      'background'
    )
  })

  it('repairs <html> after client navigation restores a static attribute', async () => {
    const window = setup()
    window.localStorage.setItem(KUN_STARFIELD_STORAGE_KEY, 'off')
    window.document.cookie = serializeKunStarfieldCookie('overlay', true)

    const { SiteThemeRouteSync } = await import(
      '~/components/kun/theme/SiteThemeRouteSync'
    )
    root = createRoot(window.document.getElementById('root')!)
    await act(async () => {
      root!.render(React.createElement(SiteThemeRouteSync))
    })

    const html = window.document.documentElement
    expect(html.dataset.kunStarfield).toBe('off')
    expect(html.dataset.kunStarfieldSource).toBe('client')
    expect(readKunStarfieldCookie(window.document.cookie)).toBe('off')

    await act(async () => {
      html.dataset.kunStarfield = 'background'
      nextNavigationMock.pathname = '/otomegame'
      root!.render(React.createElement(SiteThemeRouteSync))
    })

    expect(html.dataset.kunStarfield).toBe('off')
    expect(window.localStorage.getItem(KUN_STARFIELD_STORAGE_KEY)).toBe('off')
  })
})
