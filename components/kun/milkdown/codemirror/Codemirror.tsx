import { FC, useEffect, useLayoutEffect, useRef } from 'react'
import { isolateHistory } from '@codemirror/commands'
import { createCodeMirrorView, externalSync } from './setup'

export interface CodemirrorProps {
  markdown: string
  onChange: (getString: () => string) => void
}

export const Codemirror: FC<CodemirrorProps> = ({ markdown, onChange }) => {
  const divRef = useRef<HTMLDivElement>(null)
  const editorRef = useRef<ReturnType<typeof createCodeMirrorView>>(null)
  const onChangeRef = useRef(onChange)

  useLayoutEffect(() => {
    onChangeRef.current = onChange
  })

  useLayoutEffect(() => {
    if (!divRef.current) {
      return
    }

    const editor = createCodeMirrorView({
      root: divRef.current,
      onChange: (getCode) => onChangeRef.current(getCode),
      content: markdown
    })
    editorRef.current = editor

    return () => {
      editor.destroy()
      editorRef.current = null
    }
  }, [])

  useEffect(() => {
    const editor = editorRef.current
    if (editor && editor.state.doc.toString() !== markdown) {
      editor.dispatch({
        changes: { from: 0, to: editor.state.doc.length, insert: markdown },
        annotations: [externalSync.of(true), isolateHistory.of('full')]
      })
    }
  }, [markdown])

  return <div className="flex-1" ref={divRef} />
}
