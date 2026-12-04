import type { Metadata } from 'next'
import { DashboardResources } from '~/components/dashboard/resource/DashboardResources'
import { requireDashboardUser } from '~/lib/dashboard/auth'

export const metadata: Metadata = { title: '下载资源' }

export default async function DashboardResourcesPage() {
  const user = await requireDashboardUser()
  return <DashboardResources reviewer={{ id: user.id, role: user.role }} />
}
