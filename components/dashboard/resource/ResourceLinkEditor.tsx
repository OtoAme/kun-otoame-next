'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'

import { ResourceEditForm } from '~/components/dashboard/inbox/ResourceEditForm'
import { DashboardPage } from '~/components/dashboard/page/DashboardPage'
import { Button } from '~/components/dashboard/ui/button'
import { Skeleton } from '~/components/dashboard/ui/skeleton'
import { captureResourceEditContext } from '~/components/patch/resource/accessResourceLinksForEdit'
import { useIsMobile } from '~/hooks/dashboard/use-mobile'
import { kunFetchGet } from '~/utils/kunFetch'
import type { AdminResource } from '~/types/api/admin'

const LIST_HREF = '/dashboard/case?view=broken-link'

interface Props {
  resourceId: number
  focusLinkId?: number
  reviewerId: number
  reviewerRole: number
}

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; resource: AdminResource }

/** Changing resources ends the entire edit session, including pending reads. */
export function ResourceLinkEditor(props: Props) {
  return <EditorSession key={props.resourceId} {...props} />
}

function EditorSession({
  resourceId,
  focusLinkId,
  reviewerId,
  reviewerRole
}: Props) {
  const router = useRouter()
  const isPhone = useIsMobile()
  const [state, setState] = useState<LoadState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    let active = true
    setState({ status: 'loading' })
    const load = async () => {
      try {
        const result = await kunFetchGet<
          { resources: AdminResource[]; total: number } | string
        >('/admin/resource', { page: 1, limit: 1, resourceId, rating: 'all' })
        if (!active) return
        if (typeof result === 'string') {
          setState({
            status: 'error',
            message: result || '读取资源失败，请重试'
          })
          return
        }
        const resource = result?.resources?.[0]
        if (!resource || resource.id !== resourceId || !(result.total > 0)) {
          setState({
            status: 'error',
            message: '该资源不存在或当前不可访问，请返回待办列表查看最新状态。'
          })
          return
        }
        const context = captureResourceEditContext(resource)
        if (!context) {
          setState({
            status: 'error',
            message: '链接版本信息缺失，请重新读取后再编辑。'
          })
          return
        }
        setState({
          status: 'ready',
          resource: { ...resource, baseLinks: context.baseLinks }
        })
      } catch {
        if (active) {
          setState({
            status: 'error',
            message: '网络错误，读取资源失败，请重试'
          })
        }
      }
    }
    void load()
    return () => {
      active = false
    }
  }, [resourceId, attempt])

  const back = () => {
    if (mounted.current) router.push(LIST_HREF)
  }

  return (
    <DashboardPage
      title="编辑资源链接"
      description={
        state.status === 'ready'
          ? `${state.resource.patchName} · ${state.resource.name || '未命名资源'}`
          : '资源盘链接失效处理'
      }
      fill={!isPhone}
    >
      {state.status === 'loading' ? (
        <div role="status" aria-label="正在读取资源" className="space-y-3">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : state.status === 'error' ? (
        <div className="space-y-3">
          <p role="alert" className="text-sm text-destructive">
            {state.message}
          </p>
          <div className="flex gap-2">
            <Button
              variant="outline"
              onClick={() => setAttempt((value) => value + 1)}
            >
              重试
            </Button>
            <Button variant="ghost" onClick={back}>
              返回待办列表
            </Button>
          </div>
        </div>
      ) : (
        <ResourceEditForm
          resource={state.resource}
          focusLinkId={focusLinkId}
          reviewerId={reviewerId}
          reviewerRole={reviewerRole}
          onSaved={back}
          onCancel={back}
          successMessage="资源链接已保存"
          saveHint="保存后返回资源盘链接失效列表"
          isPhone={isPhone}
        />
      )}
    </DashboardPage>
  )
}
