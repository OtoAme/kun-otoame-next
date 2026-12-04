import { redirect } from 'next/navigation'
import { requireDashboardUser } from '~/lib/dashboard/auth'
import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: '处理失效链接',
  robots: { index: false, follow: false }
}

export default async function AdminResourceLinkEditPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ linkId?: string | string[] }>
}) {
  await requireDashboardUser()
  const { id } = await params
  const { linkId } = await searchParams
  const query = new URLSearchParams()
  if (typeof linkId === 'string') query.set('linkId', linkId)
  const search = query.toString()
  redirect(
    `/dashboard/resource/link/${encodeURIComponent(id)}${search ? `?${search}` : ''}`
  )
}
