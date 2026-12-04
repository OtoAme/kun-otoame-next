import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { ResourceLinkEditor } from '~/components/dashboard/resource/ResourceLinkEditor'
import { requireDashboardUser } from '~/lib/dashboard/auth'

export const metadata: Metadata = {
  title: '编辑资源链接',
  robots: { index: false, follow: false }
}

export default async function DashboardResourceLinkPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ linkId?: string | string[] }>
}) {
  const reviewer = await requireDashboardUser()
  const { id } = await params
  const resourceId = Number(id)
  if (
    !/^[1-9]\d*$/.test(id) ||
    !Number.isSafeInteger(resourceId) ||
    resourceId > 2147483647
  ) {
    notFound()
  }
  const { linkId } = await searchParams
  const focusLinkId =
    typeof linkId === 'string' &&
    /^[1-9]\d*$/.test(linkId) &&
    Number(linkId) <= 2147483647
      ? Number(linkId)
      : undefined

  return (
    <ResourceLinkEditor
      resourceId={resourceId}
      focusLinkId={focusLinkId}
      reviewerId={reviewer.id}
      reviewerRole={reviewer.role}
    />
  )
}
