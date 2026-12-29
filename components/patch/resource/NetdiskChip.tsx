'use client'

import { Chip } from '@heroui/chip'
import { Database, Link2 } from 'lucide-react'
import {
  RESOURCE_DISK_KIND_LABELS,
  type ResourceDiskKind
} from '~/utils/resourceDiskKind'
import type { LinkCheckProvider } from '~/types/api/linkHealth'

// App-icon logos (Baidu, UC, Caiyun, 123) carry their own rounded tile, so
// they get no extra backing; a white backing would show at their corners.
const appIconClass = 'size-4 shrink-0 rounded-[4px] object-contain'

// Bare marks and generic icons sit on a neutral tile that follows the theme.
const BrandTile = ({ children }: { children: React.ReactNode }) => (
  <span className="flex size-4 shrink-0 items-center justify-center rounded-[4px] border border-black/[0.08] bg-white dark:border-white/10 dark:bg-default-100">
    {children}
  </span>
)

const NetdiskMark = ({ id }: { id: LinkCheckProvider }) => {
  switch (id) {
    case 'baidu':
      return <img src="/brand/baidu.svg" alt="" className={appIconClass} />
    case 'quark':
      return (
        <BrandTile>
          <img
            src="/brand/quark.svg"
            alt=""
            width={12}
            height={9}
            className="w-3 shrink-0 object-contain"
          />
        </BrandTile>
      )
    case 'uc':
      return <img src="/brand/uc.svg" alt="" className={appIconClass} />
    case 'caiyun':
      return <img src="/brand/caiyun.svg" alt="" className={appIconClass} />
    case 'pan123':
      return <img src="/brand/pan123.svg" alt="" className={appIconClass} />
  }
}

const DiskMark = ({ kind }: { kind: ResourceDiskKind }) => {
  if (kind === 'otoame') {
    return (
      <BrandTile>
        <img
          src="/brand/cloudreve.svg"
          alt=""
          className="size-3.5 shrink-0 object-contain"
        />
      </BrandTile>
    )
  }
  if (kind === 'object') {
    return (
      <BrandTile>
        <Database className="size-3 text-default-700" aria-hidden />
      </BrandTile>
    )
  }
  if (kind === 'other') {
    return (
      <BrandTile>
        <Link2 className="size-3 text-default-700" aria-hidden />
      </BrandTile>
    )
  }
  return <NetdiskMark id={kind} />
}

interface Props {
  kind: ResourceDiskKind
}

export const NetdiskChip = ({ kind }: Props) => (
  <Chip
    size="sm"
    color="secondary"
    variant="flat"
    startContent={<DiskMark kind={kind} />}
    className="pl-1"
  >
    {RESOURCE_DISK_KIND_LABELS[kind]}
  </Chip>
)
