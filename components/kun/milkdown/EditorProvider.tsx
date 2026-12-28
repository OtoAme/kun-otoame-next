'use client'

import { useEffect, useRef } from 'react'

import {
  defaultValueCtx,
  Editor,
  editorViewCtx,
  parserCtx,
  rootCtx,
  serializerCtx
} from '@milkdown/core'
import { Milkdown, useEditor } from '@milkdown/react'
import { commonmark } from '@milkdown/preset-commonmark'
import { gfm } from '@milkdown/preset-gfm'
import { history } from '@milkdown/plugin-history'
import { prism, prismConfig } from '@milkdown/plugin-prism'
import { clipboard } from '@milkdown/plugin-clipboard'
import { indent } from '@milkdown/plugin-indent'
import { trailing } from '@milkdown/plugin-trailing'
import { upload, uploadConfig } from '@milkdown/plugin-upload'
import { automd } from '@milkdown/plugin-automd'
import { $prose } from '@milkdown/utils'
import { Plugin } from '@milkdown/prose/state'
import { closeHistory } from '@milkdown/prose/history'
import { usePluginViewFactory } from '@prosemirror-adapter/react'

import { remarkDirective } from './plugins/components/remarkDirective'
import { remarkHardBreaks } from './plugins/components/remarkHardBreaks'
import { KunMilkdownPluginsMenu } from './plugins/Menu'
import {
  kunUploader,
  kunUploadWidgetFactory
} from './plugins/components/uploader'
import {
  insertKunVideoCommand,
  kunVideoRemarkDirective,
  videoInputRule,
  videoNode
} from './plugins/components/video/videoPlugin'
import {
  insertKunLinkCommand,
  kunImageRemarkDirective,
  kunLinkInputRule,
  kunLinkNode
} from './plugins/components/link/linkPlugin'
import {
  MentionsListDropdown,
  slash
} from './plugins/components/mention/MentionsListDropdown'
import {
  linkCustomKeymap,
  stopLinkCommand
} from './plugins/components/stop-link/stopLinkPlugin'
import {
  placeholderCtx,
  placeholderPlugin
} from './plugins/components/placeholder/placeholderPlugin'
import { KunLoading } from '../Loading'
import { useKunMilkdownStore } from '~/store/milkdownStore'

// TODO:
// import bash from 'refractor/lang/bash'
// import c from 'refractor/lang/c'
// import cpp from 'refractor/lang/cpp'
// import csharp from 'refractor/lang/csharp'
// import css from 'refractor/lang/css'
// import go from 'refractor/lang/go'
// import haskell from 'refractor/lang/haskell'
// import python from 'refractor/lang/python'
// import java from 'refractor/lang/java'
// import javascript from 'refractor/lang/javascript'
// import jsx from 'refractor/lang/jsx'
// import json from 'refractor/lang/json'
// import kotlin from 'refractor/lang/kotlin'
// import r from 'refractor/lang/r'
// import rust from 'refractor/lang/rust'
// import scala from 'refractor/lang/scala'
// import sql from 'refractor/lang/sql'
// import tsx from 'refractor/lang/tsx'
// import typescript from 'refractor/lang/typescript'
// import markdown from 'refractor/lang/markdown'

type Props = {
  valueMarkdown: string
  saveMarkdown: (markdown: string) => void
  disableUserKey?: boolean
  placeholder?: string
}

export const EditorProvider = ({
  valueMarkdown,
  saveMarkdown,
  disableUserKey = false,
  placeholder
}: Props) => {
  const refreshContentStatus = useKunMilkdownStore(
    (state) => state.data.refreshContentStatus
  )
  const saveMarkdownRef = useRef(saveMarkdown)
  const valueMarkdownRef = useRef(valueMarkdown)
  const activeRef = useRef(true)
  const externalSyncRef = useRef(false)
  const lastSyncedMarkdownRef = useRef(valueMarkdown)

  useEffect(() => {
    saveMarkdownRef.current = saveMarkdown
    valueMarkdownRef.current = valueMarkdown
  })

  useEffect(() => {
    activeRef.current = true
    return () => {
      activeRef.current = false
    }
  }, [])

  const pluginViewFactory = usePluginViewFactory()

  const editor = useEditor((root) =>
    Editor.make()
      .config((ctx) => {
        ctx.set(rootCtx, root)
        ctx.set(defaultValueCtx, valueMarkdown)
        ctx.set(placeholderCtx.key, placeholder ?? '')

        ctx.set(slash.key, {
          view: pluginViewFactory({
            component: MentionsListDropdown
          })
        })

        ctx.update(uploadConfig.key, (prev) => ({
          ...prev,
          uploader: kunUploader,
          uploadWidgetFactory: kunUploadWidgetFactory
        }))

        ctx.set(prismConfig.key, {
          configureRefractor: (refractor) => {
            // refractor.register(c)
            // refractor.register(bash)
            // refractor.register(cpp)
            // refractor.register(csharp)
            // refractor.register(css)
            // refractor.register(go)
            // refractor.register(haskell)
            // refractor.register(python)
            // refractor.register(markdown)
            // refractor.register(java)
            // refractor.register(javascript)
            // refractor.register(json)
            // refractor.register(jsx)
            // refractor.register(kotlin)
            // refractor.register(r)
            // refractor.register(rust)
            // refractor.register(scala)
            // refractor.register(sql)
            // refractor.register(tsx)
            // refractor.register(typescript)
          }
        })
      })
      .use([remarkHardBreaks].flat())
      .use(history)
      .use(commonmark)
      .use(gfm)
      .use(prism)
      .use(
        $prose(
          (ctx) =>
            new Plugin({
              view: () => ({
                update(view, prevState) {
                  if (
                    !view.state.doc.eq(prevState.doc) &&
                    !externalSyncRef.current &&
                    activeRef.current
                  ) {
                    const markdown = ctx.get(serializerCtx)(view.state.doc)
                    lastSyncedMarkdownRef.current = markdown
                    saveMarkdownRef.current(markdown)
                  }
                }
              })
            })
        )
      )
      .use(clipboard)
      .use(indent)
      .use(trailing)
      .use(upload)
      .use(automd)
      .use([remarkDirective].flat())
      .use(
        [
          kunVideoRemarkDirective,
          videoNode,
          insertKunVideoCommand,
          videoInputRule
        ].flat()
      )
      .use(
        [
          kunImageRemarkDirective,
          insertKunLinkCommand,
          kunLinkInputRule,
          kunLinkNode
        ].flat()
      )
      .use(
        [
          stopLinkCommand,
          linkCustomKeymap,
          placeholderCtx,
          placeholderPlugin,
          slash
        ].flat()
      )
  )

  useEffect(() => {
    const applyExternalValue = () => {
      if (!activeRef.current) return
      const instance = editor.get()
      if (!instance) return
      const markdown = valueMarkdownRef.current
      if (markdown === lastSyncedMarkdownRef.current) return

      instance.action((ctx) => {
        const view = ctx.get(editorViewCtx)
        const doc = ctx.get(parserCtx)(markdown)
        if (!doc) return

        externalSyncRef.current = true
        try {
          view.dispatch(
            closeHistory(
              view.state.tr.replaceWith(
                0,
                view.state.doc.content.size,
                doc.content
              )
            )
          )
          lastSyncedMarkdownRef.current = markdown
        } finally {
          externalSyncRef.current = false
        }
      })
    }

    if (!editor.loading && valueMarkdown !== lastSyncedMarkdownRef.current) {
      queueMicrotask(applyExternalValue)
    }
  }, [editor.loading, valueMarkdown, refreshContentStatus])

  return (
    <div className="w-full min-h-64" onClick={(e) => e.stopPropagation()}>
      <KunMilkdownPluginsMenu
        editorInfo={editor}
        disableUserKey={disableUserKey}
      />

      <div className="mt-3 relative">
        <Milkdown />
      </div>

      {editor.loading && (
        <KunLoading className="min-h-48" hint="正在加载编辑器" />
      )}
    </div>
  )
}
