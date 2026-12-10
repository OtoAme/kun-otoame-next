import { Chip } from '@heroui/chip'
import { Card, CardBody } from '@heroui/card'
import { Image } from '@heroui/image'
import { formatTimeDifference } from '~/utils/time'
import { resourceCardHref } from '~/utils/patch/resourceHref'
import Link from 'next/link'
import { KunPatchAttribute } from '~/components/kun/PatchAttribute'

import type { UserResource as UserResourceType } from '~/types/api/user'

interface Props {
  resource: UserResourceType
}

export const UserResourceCard = ({ resource }: Props) => {
  const bannerImageSrc = resource.patchBanner
    ? resource.patchBanner.replace(/\.avif$/, '-mini.avif')
    : '/otoame.avif'

  return (
    <Card
      isPressable
      as={Link}
      href={resourceCardHref(resource.patchUniqueId, resource.id)}
      className="w-full"
    >
      <CardBody className="p-4">
        <div className="flex flex-col gap-4 sm:flex-row">
          <div className="relative w-full sm:h-auto sm:w-40">
            <Image
              src={bannerImageSrc}
              alt={resource.patchName}
              className="object-cover rounded-lg size-full max-h-52"
              radius="lg"
            />
          </div>
          <div className="flex-1 space-y-3">
            <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
              <h2 className="text-lg font-semibold transition-colors line-clamp-2 hover:text-primary-500">
                {resource.patchName}
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                {resource.staffMaintained ? (
                  <Chip size="sm" variant="flat">
                    站方维护
                  </Chip>
                ) : null}
                <Chip variant="flat">
                  {formatTimeDifference(resource.created)}
                </Chip>
              </div>
            </div>

            <KunPatchAttribute
              types={resource.type}
              languages={resource.language}
              platforms={resource.platform}
              size="sm"
            />
          </div>
        </div>
      </CardBody>
    </Card>
  )
}
