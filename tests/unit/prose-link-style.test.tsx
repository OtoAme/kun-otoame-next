import React from 'react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { JSDOM } from 'jsdom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { KunLink } from '~/components/kun/milkdown/plugins/components/link/KunLink'

const proseCss = readFileSync(
  resolve(process.cwd(), 'styles/prose.css'),
  'utf8'
)

const renderAnchors = (element: React.ReactElement) =>
  new JSDOM(renderToStaticMarkup(element)).window.document.querySelectorAll('a')

beforeEach(() => vi.stubGlobal('React', React))
afterEach(() => vi.unstubAllGlobals())

describe('prose link style exclusions', () => {
  it('marks the external link card link as a plain prose link', () => {
    const anchors = renderAnchors(
      <KunLink href="https://example.com/card" text="外部链接卡片" />
    )

    expect(anchors).toHaveLength(1)
    expect(anchors[0].hasAttribute('data-kun-prose-plain-link')).toBe(true)
  })

  it('excludes the card marker, heading anchors and image links in CSS', () => {
    const linkSelector =
      /\.kun-prose\s+a:where\(\s*:not\(\.kun-anchor, :has\(img\), \[data-kun-prose-plain-link\]\)\s*\)/

    expect(proseCss).toMatch(
      new RegExp(`${linkSelector.source}\\s*{[^}]*border-bottom: 2px dotted`)
    )
    expect(proseCss).toMatch(
      new RegExp(
        `@media \\(hover: hover\\)\\s*{\\s*${linkSelector.source}:hover\\s*{`
      )
    )
    expect(proseCss).toMatch(
      new RegExp(`${linkSelector.source}:focus-visible\\s*{[^}]*outline: 2px`)
    )
    expect(proseCss).not.toMatch(/^\.kun-prose a\s*{/m)
  })
})
