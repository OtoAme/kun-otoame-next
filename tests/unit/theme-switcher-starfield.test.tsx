import React, { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { JSDOM } from 'jsdom'
import { createRoot, type Root } from 'react-dom/client'
import {
  KUN_STARFIELD_STORAGE_KEY,
  readKunStarfieldCookie
} from '~/constants/starfield'

globalThis.React = React

const themeMock = vi.hoisted(() => ({
  theme: 'dark',
  setTheme: vi.fn()
}))

vi.mock('next-themes', () => ({
  useTheme: () => themeMock
}))

vi.mock('@heroui/react', async () => {
  const R = await import('react')
  type ButtonProps = {
    children?: React.ReactNode
    onPress?: () => void
    'aria-label'?: string
    'aria-pressed'?: boolean
  }
  const PopoverContext = R.createContext<{
    isOpen: boolean
    onOpenChange: (open: boolean) => void
  }>({ isOpen: false, onOpenChange: () => {} })

  return {
    Button: ({
      children,
      onPress,
      'aria-label': ariaLabel,
      'aria-pressed': ariaPressed
    }: ButtonProps) => (
      <button
        type="button"
        aria-label={ariaLabel}
        aria-pressed={ariaPressed}
        onClick={onPress}
      >
        {children}
      </button>
    ),
    Popover: ({
      children,
      isOpen,
      onOpenChange
    }: {
      children: React.ReactNode
      isOpen: boolean
      onOpenChange: (open: boolean) => void
    }) => (
      <PopoverContext.Provider value={{ isOpen, onOpenChange }}>
        {children}
      </PopoverContext.Provider>
    ),
    PopoverTrigger: ({ children }: { children: React.ReactElement }) => {
      const { isOpen, onOpenChange } = R.useContext(PopoverContext)
      return R.cloneElement(
        children as React.ReactElement<{ onPress?: () => void }>,
        { onPress: () => onOpenChange(!isOpen) }
      )
    },
    PopoverContent: ({
      children
    }: {
      children: (titleProps: object) => React.ReactNode
    }) => {
      const { isOpen } = R.useContext(PopoverContext)
      return isOpen ? <div role="dialog">{children({})}</div> : null
    }
  }
})

describe('ThemeSwitcher starfield section', () => {
  let dom: JSDOM | undefined
  let root: Root | undefined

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

  const renderSwitcher = async () => {
    dom = new JSDOM(
      '<!doctype html><html data-kun-starfield="background"><body><div id="root"></div></body></html>',
      { url: 'https://www.otoame.top/' }
    )
    vi.stubGlobal('window', dom.window)
    vi.stubGlobal('document', dom.window.document)
    vi.stubGlobal('localStorage', dom.window.localStorage)
    vi.stubGlobal('CustomEvent', dom.window.CustomEvent)
    vi.stubGlobal('StorageEvent', dom.window.StorageEvent)
    vi.stubGlobal('React', React)
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)

    const { ThemeSwitcher } = await import(
      '~/components/kun/top-bar/ThemeSwitcher'
    )
    root = createRoot(dom.window.document.getElementById('root')!)
    await act(async () => {
      root!.render(<ThemeSwitcher />)
    })

    const document = dom.window.document
    await act(async () => {
      document
        .querySelector<HTMLButtonElement>('[aria-label="外观设置"]')!
        .click()
    })

    const section = [...document.querySelectorAll('section')].find((element) =>
      element.textContent?.startsWith('星空')
    )
    const button = (label: string) =>
      [...(section?.querySelectorAll('button') ?? [])].find(
        (element) => element.textContent === label
      )!

    return { document, section, button }
  }

  it('lists overlay, background and off with the dark-only note', async () => {
    const { section, button } = await renderSwitcher()

    expect(section).toBeDefined()
    expect(section!.textContent).toContain('仅深色模式显示')
    expect(
      [...section!.querySelectorAll('button')].map((item) => item.textContent)
    ).toEqual(['叠加', '背景', '关闭'])
    expect(button('背景').getAttribute('aria-pressed')).toBe('true')
    expect(button('叠加').getAttribute('aria-pressed')).toBe('false')
    expect(button('关闭').getAttribute('aria-pressed')).toBe('false')
  })

  it('shows one decorative icon per button and keeps the text as its name', async () => {
    const { section } = await renderSwitcher()
    const buttons = [...section!.querySelectorAll('button')]

    expect(buttons).toHaveLength(3)
    for (const [index, label] of ['叠加', '背景', '关闭'].entries()) {
      const item = buttons[index]
      const icons = item.querySelectorAll('svg')

      expect(icons).toHaveLength(1)
      expect(icons[0].getAttribute('aria-hidden')).toBe('true')
      expect(icons[0].getAttribute('focusable')).toBe('false')
      expect(icons[0].getAttribute('viewBox')).toBe('0 0 24 24')
      expect(icons[0].getAttribute('class')).toContain('size-4')
      expect(item.hasAttribute('aria-label')).toBe(false)
      expect(item.textContent?.trim()).toBe(label)
    }
  })

  it('saves and applies the choice immediately, also in light mode', async () => {
    themeMock.theme = 'light'
    const { document, button } = await renderSwitcher()

    await act(async () => {
      button('关闭').click()
    })

    expect(button('关闭').getAttribute('aria-pressed')).toBe('true')
    expect(button('背景').getAttribute('aria-pressed')).toBe('false')
    expect(document.documentElement.dataset.kunStarfield).toBe('off')
    expect(dom!.window.localStorage.getItem(KUN_STARFIELD_STORAGE_KEY)).toBe(
      'off'
    )
    expect(readKunStarfieldCookie(document.cookie)).toBe('off')

    await act(async () => {
      button('叠加').click()
    })

    expect(button('叠加').getAttribute('aria-pressed')).toBe('true')
    expect(document.documentElement.dataset.kunStarfield).toBe('overlay')
    expect(readKunStarfieldCookie(document.cookie)).toBe('overlay')
    expect(themeMock.setTheme).not.toHaveBeenCalled()
  })
})
