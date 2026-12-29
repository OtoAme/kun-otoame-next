import React, { act, useLayoutEffect, type ReactNode } from 'react'
import { JSDOM } from 'jsdom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Root } from 'react-dom/client'
import type { PatchComment } from '~/types/api/patch'

vi.mock('~/components/kun/external-link/ExternalLink', () => ({
  KunExternalLink: ({
    link,
    children,
    showAnchorIcon = true
  }: {
    link: string
    children?: ReactNode
    showAnchorIcon?: boolean
  }) => (
    <a
      href={link}
      data-replaced-link=""
      data-show-anchor-icon={String(showAnchorIcon)}
    >
      {children}
    </a>
  )
}))
vi.mock('~/components/kun/milkdown/plugins/components/link/KunLink', () => ({
  KunLink: ({ href }: { href: string }) => (
    <div data-rendered-card={href}>外部链接卡片</div>
  )
}))
vi.mock('next/dynamic', () => ({
  default: () => () => <div data-rendered-player="" />
}))

// Records every replacement root so the tests can check its unmount.
const roots = vi.hoisted(
  () => [] as { container: Element; unmount: ReturnType<typeof vi.fn> }[]
)
vi.mock('react-dom/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-dom/client')>()
  return {
    ...actual,
    createRoot: (...args: Parameters<typeof actual.createRoot>) => {
      const created = actual.createRoot(...args)
      const unmount = vi.fn(() => created.unmount())
      if ((args[0] as Element).id !== 'root') {
        roots.push({ container: args[0] as Element, unmount })
      }
      return { ...created, render: created.render.bind(created), unmount }
    }
  }
})

// Server-rendered markdown marks every link with data-kun-external-link.
const link = (href: string, text: string) =>
  `<a href="${href}" data-kun-external-link="" data-href="${href}" data-text="${text}">${text}</a>`

const html = `<p>先看${link('https://example.com/a', '外部链接')}，再看${link(
  '/doc/notice/download',
  '站内链接'
)}和${link('#section', '页内锚点')}。</p><p>${link(
  '//example.net/b',
  '协议相对链接'
)}${link('magnet:?xt=urn:btih:demo', '磁力链接')}${link(
  'http://127.0.0.1/otomegame',
  '本站绝对链接'
)}</p>`

let dom: JSDOM
let root: Root | undefined
let consoleError: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  roots.length = 0
  consoleError = vi.spyOn(console, 'error')
  dom = new JSDOM(
    '<!doctype html><html><body><div id="root"></div></body></html>',
    {
      url: 'http://127.0.0.1/',
      pretendToBeVisual: true
    }
  )
  vi.stubGlobal('window', dom.window)
  vi.stubGlobal('document', dom.window.document)
  vi.stubGlobal('MutationObserver', dom.window.MutationObserver)
  vi.stubGlobal('requestAnimationFrame', dom.window.requestAnimationFrame)
  vi.stubGlobal('React', React)
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
})

afterEach(async () => {
  await act(async () => root?.unmount())
  consoleError.mockRestore()
  root = undefined
  dom.window.close()
  vi.unstubAllGlobals()
  vi.resetModules()
})

const render = async (element: React.ReactElement) => {
  if (!root) {
    const { createRoot } = await import('react-dom/client')
    root = createRoot(dom.window.document.getElementById('root')!)
  }
  await act(async () => root!.render(element))
  await act(async () => {})
}

const replacedTexts = () =>
  [...dom.window.document.querySelectorAll('[data-replaced-link]')].map(
    (item) => item.textContent
  )
const plainTexts = () =>
  [...dom.window.document.querySelectorAll('a[data-kun-external-link]')].map(
    (item) => item.textContent
  )

type Loaded = {
  component: React.ElementType
  props: (content: string) => Record<string, unknown>
}
type Case = [string, () => Promise<Loaded>]

const elementFor = (loaded: Loaded, content: string) =>
  React.createElement(loaded.component, loaded.props(content))

const cases: Case[] = [
  [
    'game introduction',
    async () => ({
      component: (
        await import('~/components/patch/introduction/PatchIntroductionContent')
      ).PatchIntroductionContent,
      props: (content) => ({ html: content })
    })
  ],
  [
    'comment',
    async () => ({
      component: (await import('~/components/patch/comment/CommentContent'))
        .CommentContent,
      props: (content) => ({
        comment: { content } as unknown as PatchComment
      })
    })
  ],
  [
    'help content',
    async () => ({
      component: (await import('~/components/help/HelpRichContent'))
        .HelpRichContent,
      props: (content) => ({ html: content })
    })
  ]
]

describe('prose external link replacement', () => {
  it.each(cases)(
    'replaces only off-site %s links, inline and without the anchor icon',
    async (_name, load) => {
      await render(elementFor(await load(), html))

      expect(replacedTexts()).toEqual(['外部链接', '协议相对链接', '磁力链接'])
      expect(plainTexts()).toEqual(['站内链接', '页内锚点', '本站绝对链接'])

      const replaced = dom.window.document.querySelector(
        '[data-replaced-link]'
      )!
      expect(replaced.getAttribute('data-show-anchor-icon')).toBe('false')
      expect(replaced.parentElement!.tagName).toBe('SPAN')
      expect(replaced.parentElement!.parentElement!.tagName).toBe('P')
    }
  )

  it.each(cases)(
    'keeps the %s replacement through a re-render with the same content',
    async (_name, load) => {
      const loaded = await load()
      await render(elementFor(loaded, html))
      await render(elementFor(loaded, html))

      expect(replacedTexts()).toEqual(['外部链接', '协议相对链接', '磁力链接'])
    }
  )

  it.each(cases)(
    'replaces the %s links again when the content changes',
    async (_name, load) => {
      const loaded = await load()
      await render(elementFor(loaded, html))
      await render(
        elementFor(
          loaded,
          `<p>${link('https://example.org/new', '新链接')}</p>`
        )
      )

      expect(replacedTexts()).toEqual(['新链接'])
    }
  )

  it('keeps the external link card through a re-render', async () => {
    const { PatchIntroductionContent } = await import(
      '~/components/patch/introduction/PatchIntroductionContent'
    )
    const card =
      '<div data-kun-link="" data-href="https://example.com/card" data-text="卡片" class="w-full"></div>'

    await render(<PatchIntroductionContent html={card} />)
    await render(<PatchIntroductionContent html={card} />)

    expect(
      dom.window.document.querySelector('[data-rendered-card]')
    ).not.toBeNull()
  })

  it.each(cases)(
    'unmounts the old %s roots when the content changes',
    async (_name, load) => {
      const loaded = await load()
      await render(elementFor(loaded, html))
      const oldRoots = [...roots]
      expect(oldRoots).toHaveLength(3)

      await render(
        elementFor(
          loaded,
          `<p>${link('https://example.org/new', '新链接')}</p>`
        )
      )

      oldRoots.forEach(({ unmount }) => expect(unmount).toHaveBeenCalledOnce())
      const newRoots = roots.slice(oldRoots.length)
      expect(newRoots).toHaveLength(1)
      expect(newRoots[0].unmount).not.toHaveBeenCalled()
      expect(newRoots[0].container.isConnected).toBe(true)
      expect(replacedTexts()).toEqual(['新链接'])
      expect(consoleError).not.toHaveBeenCalled()
    }
  )

  it.each(cases)(
    'unmounts every %s root when the component unmounts',
    async (_name, load) => {
      await render(elementFor(await load(), html))
      expect(roots).toHaveLength(3)

      await render(<></>)

      roots.forEach(({ unmount }) => expect(unmount).toHaveBeenCalledOnce())
      expect(consoleError).not.toHaveBeenCalled()
    }
  )

  it('unmounts the introduction link, player and card roots', async () => {
    const { PatchIntroductionContent } = await import(
      '~/components/patch/introduction/PatchIntroductionContent'
    )
    const intro = `<p>${link('https://example.com/a', '外部链接')}</p>
<div data-video-player="" data-src="https://example.com/video.mp4"></div>
<div data-kun-link="" data-href="https://example.com/card" data-text="卡片" class="w-full"></div>`

    await render(<PatchIntroductionContent html={intro} />)
    const document = dom.window.document
    expect(replacedTexts()).toEqual(['外部链接'])
    expect(document.querySelector('[data-rendered-player]')).not.toBeNull()
    expect(document.querySelector('[data-rendered-card]')).not.toBeNull()
    expect(roots).toHaveLength(3)

    await render(<></>)

    roots.forEach(({ unmount }) => expect(unmount).toHaveBeenCalledOnce())
    expect(consoleError).not.toHaveBeenCalled()
  })

  it('shows new comment content in the commit that receives it', async () => {
    const { CommentContent } = await import(
      '~/components/patch/comment/CommentContent'
    )
    const commits: string[] = []
    // Layout effects run after the DOM update of the same commit.
    const Probe = () => {
      useLayoutEffect(() => {
        commits.push(
          dom.window.document.querySelector('.kun-comment-content')!
            .textContent!
        )
      })
      return null
    }
    const view = (content: string) => (
      <>
        <CommentContent comment={{ content } as unknown as PatchComment} />
        <Probe />
      </>
    )

    await render(view('<p>旧评论</p>'))
    commits.length = 0
    await render(view('<p>新评论</p>'))

    expect(commits[0]).toBe('新评论')
  })
})
