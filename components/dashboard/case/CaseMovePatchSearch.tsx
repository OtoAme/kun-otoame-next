'use client'

import {
  AdminPatchLookupPicker,
  type AdminPatchLookupPickerProps
} from '~/components/dashboard/resource/AdminPatchLookupPicker'
export type { AdminPatchLookupItem as CaseMovePatchOption } from '~/types/api/admin'

export function CaseMovePatchSearch(props: AdminPatchLookupPickerProps) {
  return <AdminPatchLookupPicker {...props} id="case-move-search" />
}
