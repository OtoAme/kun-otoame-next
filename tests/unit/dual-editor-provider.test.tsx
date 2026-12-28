import React, { act, useState, type PropsWithChildren } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { JSDOM } from 'jsdom'
import { createRoot, type Root } from 'react-dom/client'
import { EditorView as CodeMirrorView } from '@codemirror/view'
import { redo, undo, undoDepth } from '@codemirror/commands'
import { editorViewCtx, serializerCtx } from '@milkdown/core'
import { TextSelection } from '@milkdown/prose/state'
import {
  undo as undoMarkdown,
  undoDepth as markdownUndoDepth
} from '@milkdown/prose/history'
import type { PatchSubmission } from '~/types/api/patchSubmission'

const fixtures = vi.hoisted(() => ({
  editorInfo: undefined as
    | ReturnType<typeof import('@milkdown/react').useEditor>
    | undefined,
  queueSave: vi.fn(),
  nameChange: undefined as ((name: string) => void) | undefined
}))

// Resolve dynamic boundaries synchronously while retaining both real editors.
vi.mock('next/dynamic', () => ({
  default: (loader: () => unknown) =>
    function DynamicEditor(
      props: React.ComponentProps<typeof KunEditorImpl> &
        React.ComponentProps<typeof Codemirror>
    ) {
      return loader.toString().includes('Codemirror') ? (
        <Codemirror {...props} />
      ) : (
        <KunEditorImpl {...props} />
      )
    }
}))
vi.mock('@heroui/tabs', () => ({
  Tabs: ({
    children,
    destroyInactiveTabPanel = true
  }: PropsWithChildren<{ destroyInactiveTabPanel?: boolean }>) => {
    const [selected, setSelected] = useState(0)
    const tabs = React.Children.toArray(children) as React.ReactElement<
      PropsWithChildren<{ title: React.ReactNode }>
    >[]
    return (
      <div>
        <div role="tablist">
          {tabs.map((tab, index) => (
            <button
              key={tab.key}
              role="tab"
              aria-selected={selected === index}
              onClick={() => setSelected(index)}
            >
              {tab.props.title}
            </button>
          ))}
        </div>
        {tabs.map((tab, index) =>
          selected === index || !destroyInactiveTabPanel ? (
            <section key={tab.key} role="tabpanel" hidden={selected !== index}>
              {tab.props.children}
            </section>
          ) : null
        )}
      </div>
    )
  },
  Tab: ({ children }: PropsWithChildren) => <>{children}</>
}))
vi.mock('~/components/kun/milkdown/plugins/Menu', () => ({
  KunMilkdownPluginsMenu: ({
    editorInfo
  }: {
    editorInfo: typeof fixtures.editorInfo
  }) => {
    fixtures.editorInfo = editorInfo
    return null
  }
}))
vi.mock('~/components/kun/Loading', () => ({ KunLoading: () => null }))
// Only the submission shell uses substitutes; its introduction and store stay real.
vi.mock('~/hooks/usePatchSubmissionAutosave', () => ({
  usePatchSubmissionAutosave: () => ({
    queueSave: fixtures.queueSave,
    flush: vi.fn(),
    cancelPending: vi.fn()
  })
}))
vi.mock('~/hooks/useSoftDuplicateConfirmation', () => ({
  useSoftDuplicateConfirmation: () => ({
    result: {},
    confirmed: false,
    setConfirmed: vi.fn(),
    beforeFetch: vi.fn()
  })
}))
vi.mock('@bprogress/next', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('next/link', () => ({
  default: ({ children }: PropsWithChildren) => <a>{children}</a>
}))
vi.mock('@heroui/react', () => {
  const Wrapper = ({ children }: PropsWithChildren) => <div>{children}</div>
  return {
    Card: Wrapper,
    CardBody: Wrapper,
    CardHeader: Wrapper,
    Chip: Wrapper,
    Listbox: Wrapper,
    ListboxItem: Wrapper,
    Avatar: () => null,
    Skeleton: () => null,
    Input: ({
      label,
      value,
      onValueChange
    }: {
      label: string
      value: string
      onValueChange: (value: string) => void
    }) => {
      if (label === '游戏名称') fixtures.nameChange = onValueChange
      return <input aria-label={label} value={value} readOnly />
    },
    Button: ({
      children,
      onPress
    }: PropsWithChildren<{ onPress?: () => void }>) => (
      <button onClick={onPress}>{children}</button>
    ),
    Modal: () => null,
    ModalBody: Wrapper,
    ModalContent: Wrapper,
    ModalFooter: Wrapper,
    ModalHeader: Wrapper
  }
})
vi.mock('~/components/message/NotificationTargetReady', () => ({
  NotificationTargetReady: () => null
}))
vi.mock('~/components/submission/SubmissionBannerInput', () => ({
  SubmissionBannerInput: () => null
}))
vi.mock('~/components/submission/SubmissionGalleryInput', () => ({
  SubmissionGalleryInput: () => null
}))
vi.mock('~/components/submission/SubmissionPreview', () => ({
  SubmissionPreview: () => null
}))
vi.mock('~/components/submission/SubmissionAliasInput', () => ({
  SubmissionAliasInput: () => null
}))
vi.mock('~/components/submission/SubmissionContentLimit', () => ({
  SubmissionContentLimit: () => null
}))
vi.mock('~/components/edit/create/VNDBInput', () => ({ VNDBInput: () => null }))
vi.mock('~/components/edit/create/VNDBRelationInput', () => ({
  VNDBRelationInput: () => null
}))
vi.mock('~/components/edit/components/BangumiInput', () => ({
  BangumiInput: () => null
}))
vi.mock('~/components/edit/components/SteamInput', () => ({
  SteamInput: () => null
}))
vi.mock('~/components/edit/components/BatchTag', () => ({
  BatchTag: () => null
}))
vi.mock('~/components/edit/components/ReleaseDateInput', () => ({
  ReleaseDateInput: () => null
}))
vi.mock('~/components/edit/components/ExternalIdConfirmation', () => ({
  ExternalIdConfirmation: () => null
}))
vi.mock('~/components/edit/components/ExternalDataResidualWarning', () => ({
  ExternalDataResidualWarning: () => null
}))
vi.mock('~/utils/patchSubmissionUploadDraft', () => ({
  clearPatchSubmissionDraftStorage: vi.fn()
}))
vi.mock('~/utils/kunFetch', () => ({ kunFetchPost: vi.fn() }))

import { KunDualEditorProvider } from '~/components/kun/milkdown/DualEditorProvider'
import { Codemirror } from '~/components/kun/milkdown/codemirror/Codemirror'
import { KunEditorImpl } from '~/components/kun/milkdown/EditorImpl'
import { SubmissionEditor } from '~/components/submission/SubmissionEditor'
import {
  emptyPatchSubmissionPayload,
  usePatchSubmissionStore
} from '~/store/patchSubmissionStore'

describe('controlled dual editors with real CodeMirror and Milkdown', () => {
  let root: Root
  let dom: JSDOM
  let container: HTMLElement
  let setValue: React.Dispatch<React.SetStateAction<string>>
  let setGeneration: React.Dispatch<React.SetStateAction<number>>
  let rerender: () => void
  const onChange = vi.fn()
  const callbackVersions = vi.fn()
  const draft = '原始草稿'
  const Parent = () => {
    const [value, update] = useState(draft)
    const [generation, reset] = useState(0)
    const [renderVersion, render] = useState(0)
    setValue = update
    setGeneration = reset
    rerender = () => render((count) => count + 1)
    return (
      <>
        <output>{value}</output>
        <button type="button" onClick={() => update('外部填入简介')}>
          填入简介
        </button>
        <KunDualEditorProvider
          key={generation}
          value={value}
          onChange={(markdown) => {
            callbackVersions(renderVersion)
            onChange(markdown)
            update(markdown)
          }}
        />
      </>
    )
  }
  beforeEach(() => {
    onChange.mockClear()
    callbackVersions.mockClear()
    fixtures.editorInfo = undefined
    fixtures.queueSave.mockClear()
    usePatchSubmissionStore.getState().reset()
    dom = new JSDOM('<!doctype html><div id="root"></div>', {
      url: 'http://localhost',
      pretendToBeVisual: true
    })
    for (const key of [
      'window',
      'document',
      'Node',
      'Text',
      'Element',
      'HTMLElement',
      'MutationObserver',
      'Event',
      'CustomEvent',
      'KeyboardEvent',
      'DOMRect',
      'navigator'
    ] as const) {
      vi.stubGlobal(key, key === 'window' ? dom.window : dom.window[key])
    }
    for (const key of [
      'getComputedStyle',
      'addEventListener',
      'removeEventListener',
      'dispatchEvent',
      'requestAnimationFrame',
      'cancelAnimationFrame'
    ] as const)
      vi.stubGlobal(key, dom.window[key].bind(dom.window))
    vi.stubGlobal('React', React)
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.stubGlobal(
      'fetch',
      vi.fn(() => {
        throw new Error('Unexpected network access')
      })
    )
    // JSDOM has no layout; retain actual selection, focus and editor transactions.
    dom.window.Range.prototype.getClientRects = () =>
      [] as unknown as DOMRectList
    dom.window.Range.prototype.getBoundingClientRect = () =>
      new dom.window.DOMRect()
    container = document.getElementById('root')!
    root = createRoot(container)
  })
  afterEach(async () => {
    await act(async () => root.unmount())
    // Milkdown destruction is asynchronous; keep the DOM globals until it settles.
    await new Promise((resolve) => setTimeout(resolve, 20))
    dom.window.close()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })
  const mount = async () => act(async () => root.render(<Parent />))
  const codeView = () => {
    const content = container.querySelector<HTMLElement>('.cm-content')!
    expect(content).not.toBeNull()
    return CodeMirrorView.findFromDOM(content)!
  }
  const switchTab = async (label: string) => {
    await act(async () => {
      const tab = [
        ...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')
      ].find((item) => item.textContent === label)!
      tab.click()
    })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30))
    })
  }
  const milkdownView = () => {
    expect(fixtures.editorInfo?.loading).toBe(false)
    return fixtures.editorInfo!.get()!.ctx.get(editorViewCtx)
  }
  const output = () => container.querySelector('output')!.textContent

  it('keeps one CodeMirror view, focus and an advancing cursor across inline callbacks and parent renders', async () => {
    await mount()
    const view = codeView()
    view.focus()
    await act(async () =>
      view.dispatch({ selection: { anchor: view.state.doc.length } })
    )
    let expected = draft
    for (const character of ['一', '二', '三']) {
      expected += character
      await act(async () => {
        const from = view.state.selection.main.head
        view.dispatch({
          changes: { from, insert: character },
          selection: { anchor: from + 1 },
          userEvent: 'input.type'
        })
        rerender()
      })
      expect(codeView() === view).toBe(true)
      expect(document.activeElement).toBe(view.contentDOM)
      expect(view.state.selection.main.head).toBe(expected.length)
      expect(output()).toBe(expected)
      expect(onChange).toHaveBeenLastCalledWith(expected)
    }
    expect(onChange).toHaveBeenCalledTimes(3)
  })

  it('replaces CodeMirror external values silently and isolates undo and redo without a feedback loop', async () => {
    await mount()
    const view = codeView()
    await act(async () =>
      view.dispatch({
        changes: { from: draft.length, insert: '续写' },
        userEvent: 'input.type'
      })
    )
    const original = draft + '续写'
    onChange.mockClear()
    await act(async () => setValue('填入简介'))
    expect(codeView() === view).toBe(true)
    expect(view.state.doc.toString()).toBe('填入简介')
    expect(onChange).not.toHaveBeenCalled()
    await act(async () => expect(undo(view)).toBe(true))
    expect(view.state.doc.toString()).toBe(original)
    expect(output()).toBe(original)
    expect(onChange).toHaveBeenCalledExactlyOnceWith(original)
    await act(async () => expect(redo(view)).toBe(true))
    expect(view.state.doc.toString()).toBe('填入简介')
    expect(output()).toBe('填入简介')
    expect(onChange).toHaveBeenCalledTimes(2)
    await act(async () => rerender())
    expect(onChange).toHaveBeenCalledTimes(2)
  })

  it('starts a new view with no undo history when its key changes', async () => {
    await mount()
    const previous = codeView()
    await act(async () =>
      previous.dispatch({
        changes: { from: 0, insert: '写入' },
        userEvent: 'input.type'
      })
    )
    expect(undoDepth(previous.state)).toBeGreaterThan(0)
    await act(async () => setGeneration((key) => key + 1))
    const next = codeView()
    expect(next).not.toBe(previous)
    expect(next.state.doc.toString()).toBe('写入' + draft)
    expect(undoDepth(next.state)).toBe(0)
  })

  it('saves Milkdown markdown synchronously without replacing its document or cursor', async () => {
    await mount()
    await switchTab('编辑预览')
    const view = milkdownView()
    const dispatch = vi.spyOn(view, 'dispatch')
    await act(async () => {
      const tr = view.state.tr
        .setSelection(TextSelection.create(view.state.doc, 3))
        .insertText('新增')
      view.dispatch(tr)
      expect(onChange).toHaveBeenCalledExactlyOnceWith(
        draft.slice(0, 2) + '新增' + draft.slice(2) + '\n'
      )
      expect(view.state.doc).toBe(tr.doc)
      expect(view.state.selection.from).toBe(5)
    })
    expect(output()).toBe(
      fixtures.editorInfo!.get()!.ctx.get(serializerCtx)(view.state.doc)
    )
    expect(view.state.selection.from).toBe(5)
    expect(dispatch).toHaveBeenCalledTimes(1)
    await act(async () =>
      view.dispatch(
        view.state.tr.insertText('!', 5).setMeta('addToHistory', false)
      )
    )
    expect(onChange).toHaveBeenCalledTimes(2)
    expect(output()).toContain('新增!')
  })

  it('applies Milkdown external content before an extra render and allows undo to restore the draft', async () => {
    await mount()
    await switchTab('编辑预览')
    const view = milkdownView()
    await act(async () => view.dispatch(view.state.tr.insertText('续写', 1)))
    const original = view.state.doc.textContent
    onChange.mockClear()
    const frame = vi
      .spyOn(globalThis, 'requestAnimationFrame')
      .mockImplementation(() => 1)
    await act(async () => setValue('外部填入简介'))
    await act(async () => rerender())
    expect(milkdownView()).toBe(view)
    expect(view.state.doc.textContent).toBe('外部填入简介')
    expect(onChange).not.toHaveBeenCalled()
    await act(async () =>
      expect(undoMarkdown(view.state, view.dispatch)).toBe(true)
    )
    expect(view.state.doc.textContent).toBe(original)
    expect(output()).toBe(original + '\n')
    expect(onChange).toHaveBeenCalledExactlyOnceWith(original + '\n')
    frame.mockRestore()
  })

  it('applies external Milkdown content from a discrete click without a flushSync error and preserves undo', async () => {
    await mount()
    await switchTab('编辑预览')
    const view = milkdownView()
    const errors = vi.spyOn(console, 'error')
    await act(async () => {
      const button = [...container.querySelectorAll('button')].find(
        (element) => element.textContent === '填入简介'
      )!
      button.click()
    })
    expect(view.state.doc.textContent).toBe('外部填入简介')
    expect(onChange).not.toHaveBeenCalled()
    await act(async () =>
      expect(undoMarkdown(view.state, view.dispatch)).toBe(true)
    )
    expect(view.state.doc.textContent).toBe(draft)
    expect(output()).toBe(draft + '\n')
    expect(onChange).toHaveBeenCalledExactlyOnceWith(draft + '\n')
    expect(
      errors.mock.calls
        .flat()
        .map(String)
        .filter((message) => message.includes('flushSync'))
    ).toEqual([])
  })

  it('uses the latest inline Milkdown callback after the parent rerenders', async () => {
    await mount()
    await switchTab('编辑预览')
    const view = milkdownView()
    await act(async () => rerender())
    await act(async () =>
      view.dispatch(view.state.tr.insertText('最新回调', 1))
    )
    expect(callbackVersions).toHaveBeenCalledExactlyOnceWith(1)
    expect(output()).toBe('最新回调' + draft + '\n')
    expect(milkdownView()).toBe(view)
  })

  it('never saves again or reads a destroyed editorView after immediate Milkdown unmount', async () => {
    await mount()
    await switchTab('编辑预览')
    const view = milkdownView()
    const errors = vi.spyOn(console, 'error')
    await act(async () => {
      view.dispatch(view.state.tr.insertText('立即输入', 1))
      expect(onChange).toHaveBeenCalledTimes(1)
      root.render(null)
    })
    const callsAtUnmount = onChange.mock.calls.length
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 350))
    })
    expect(onChange).toHaveBeenCalledTimes(callsAtUnmount)
    expect(errors.mock.calls.flat().map(String).join(' ')).not.toContain(
      'editorView'
    )
  })

  it('keeps latest content while switching modes and resets each mode history', async () => {
    await mount()
    const firstCodeView = codeView()
    await act(async () =>
      firstCodeView.dispatch({
        changes: { from: draft.length, insert: '代码' },
        userEvent: 'input.type'
      })
    )
    await switchTab('编辑预览')
    expect(container.querySelector('.cm-content')).toBeNull()
    const preview = milkdownView()
    expect(preview.state.doc.textContent).toBe(draft + '代码')
    expect(markdownUndoDepth(preview.state)).toBe(0)
    await act(async () =>
      preview.dispatch(preview.state.tr.insertText('预览', 1))
    )
    const latest = output()
    await switchTab('代码编辑')
    expect(container.querySelector('.ProseMirror')).toBeNull()
    const nextCodeView = codeView()
    expect(nextCodeView).not.toBe(firstCodeView)
    expect(nextCodeView.state.doc.toString()).toBe(latest)
    expect(undoDepth(nextCodeView.state)).toBe(0)
    await switchTab('编辑预览')
    expect(milkdownView()).not.toBe(preview)
    expect(milkdownView().state.doc.textContent).toBe('预览' + draft + '代码')
    expect(markdownUndoDepth(milkdownView().state)).toBe(0)
  })

  const submission = (introduction: string, revision = 1): PatchSubmission => ({
    id: 41,
    status: 'draft',
    revision,
    heldAmount: 10,
    payload: { ...emptyPatchSubmissionPayload, name: '原名称', introduction },
    bannerUrl: null,
    gallery: [],
    externalSource: null,
    externalFetchedAt: null,
    reviewReason: null,
    payloadVersion: 1,
    roleAtCreation: 1,
    reviewedAt: null,
    patchUniqueId: null,
    submittedAt: null,
    created: '2026-12-01T00:00:00.000Z',
    updated: '2026-12-01T00:00:00.000Z'
  })

  it('preserves a changed submission name when Milkdown saves after preview mount', async () => {
    const saved = submission(draft)
    await act(async () => root.render(<SubmissionEditor submission={saved} />))
    await switchTab('编辑预览')
    const view = milkdownView()
    await act(async () => fixtures.nameChange!('最新名称'))
    expect(usePatchSubmissionStore.getState().payload.name).toBe('最新名称')
    await act(async () => view.dispatch(view.state.tr.insertText('补充', 1)))
    expect(usePatchSubmissionStore.getState().payload).toMatchObject({
      name: '最新名称',
      introduction: '补充' + draft + '\n'
    })
    expect(fixtures.queueSave).toHaveBeenLastCalledWith(
      expect.objectContaining({
        name: '最新名称',
        introduction: '补充' + draft + '\n'
      })
    )
  })

  it('remounts the submission introduction without undo history after server hydration', async () => {
    const saved = submission(draft)
    await act(async () => root.render(<SubmissionEditor submission={saved} />))
    const previous = codeView()
    await act(async () =>
      previous.dispatch({
        changes: { from: 0, insert: '本机编辑' },
        userEvent: 'input.type'
      })
    )
    expect(undoDepth(previous.state)).toBeGreaterThan(0)
    await act(async () =>
      root.render(<SubmissionEditor submission={submission('服务器内容', 2)} />)
    )
    const next = codeView()
    expect(next).not.toBe(previous)
    expect(next.state.doc.toString()).toBe('服务器内容')
    expect(undoDepth(next.state)).toBe(0)
    expect(undo(next)).toBe(false)
  })
})
