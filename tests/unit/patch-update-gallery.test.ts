import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const prismaMocks = vi.hoisted(() => {
  const tx = {
    patch_alias: {
      deleteMany: vi.fn(),
      createMany: vi.fn()
    },
    patch: { update: vi.fn() },
    patch_game_image: {
      deleteMany: vi.fn(),
      update: vi.fn()
    }
  }

  return {
    patch: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn()
    },
    patch_alias: tx.patch_alias,
    patch_game_image: {
      findMany: vi.fn(),
      deleteMany: tx.patch_game_image.deleteMany,
      update: tx.patch_game_image.update
    },
    $transaction: vi.fn((fn) => fn(tx)),
    _tx: tx
  }
})
const invalidatePatchContentCacheMock = vi.hoisted(() => vi.fn())
const invalidatePatchListCachesMock = vi.hoisted(() => vi.fn())
const invalidateCompanyCachesMock = vi.hoisted(() => vi.fn())
const processSubmittedExternalDataMock = vi.hoisted(() => vi.fn())
const deleteFileFromS3Mock = vi.hoisted(() => vi.fn())
const uploadPatchBannerMock = vi.hoisted(() => vi.fn())
const purgePatchBannerCacheMock = vi.hoisted(() => vi.fn())
const enqueueSubmissionOrphanCleanupJobsMock = vi.hoisted(() => vi.fn())
const processSubmissionOrphanCleanupJobsBestEffortMock = vi.hoisted(() =>
  vi.fn()
)

vi.mock('~/prisma/index', () => ({
  prisma: prismaMocks
}))

vi.mock('~/app/api/patch/cache', () => ({
  invalidatePatchContentCache: invalidatePatchContentCacheMock,
  invalidatePatchListCaches: invalidatePatchListCachesMock,
  invalidateCompanyCaches: invalidateCompanyCachesMock
}))

vi.mock('~/app/api/utils/purgeCache', () => ({
  purgePatchBannerCache: purgePatchBannerCacheMock
}))

vi.mock('~/app/api/edit/processExternalData', () => ({
  processSubmittedExternalData: processSubmittedExternalDataMock
}))

vi.mock('~/app/api/edit/_upload', () => ({
  uploadPatchBanner: uploadPatchBannerMock
}))

vi.mock('~/app/api/patch-submission/orphanCleanup', () => ({
  PATCH_SUBMISSION_ASSET_PREFIX: 'patch-submission/',
  enqueueSubmissionOrphanCleanupJobs: enqueueSubmissionOrphanCleanupJobsMock,
  processSubmissionOrphanCleanupJobsBestEffort:
    processSubmissionOrphanCleanupJobsBestEffortMock
}))

vi.mock('~/app/api/patch/resource/_helper', () => ({
  extractS3Key: (url: string) =>
    url.startsWith('https://img.example/')
      ? url.slice('https://img.example/'.length)
      : null
}))

vi.mock('~/lib/s3', () => ({
  deleteFileFromS3: deleteFileFromS3Mock
}))

import { updateGalgame } from '~/app/api/edit/update'
import { CompanyResolutionAmbiguityError } from '~/app/api/company/identity/resolver'

const createUpdateInput = () => ({
  id: 123,
  name: 'Updated title',
  vndbId: '',
  vndbRelationId: '',
  bangumiId: '',
  steamId: '',
  dlsiteCode: '',
  dlsiteCircleName: '',
  dlsiteCircleLink: '',
  vndbTags: [],
  vndbDevelopers: [],
  bangumiTags: [],
  bangumiDevelopers: [],
  steamTags: [],
  steamDevelopers: [],
  steamAliases: [],
  introduction: 'Updated introduction text',
  officialUrl: '',
  tag: [],
  alias: [],
  contentLimit: 'sfw',
  released: '',
  isDuplicate: 'false',
  galleryMetadata: JSON.stringify({
    keep: [{ id: 10, is_nsfw: true }],
    order: [10]
  })
})

describe('patch update gallery metadata', () => {
  afterEach(() => vi.unstubAllEnvs())

  beforeEach(() => {
    vi.resetAllMocks()
    vi.stubEnv('KUN_VISUAL_NOVEL_IMAGE_BED_URL', 'https://img.example')
    vi.stubEnv('KUN_VISUAL_NOVEL_S3_STORAGE_PREFIX', '')
    process.env.NEXT_PUBLIC_KUN_VISUAL_NOVEL_S3_STORAGE_URL =
      'https://img.example'
    prismaMocks.patch.findUnique.mockResolvedValue({
      id: 123,
      unique_id: 'patch-unique',
      banner: 'https://img.example/patch/123/banner/banner.avif'
    })
    prismaMocks.patch.findFirst.mockResolvedValue(null)
    prismaMocks.patch.findMany.mockResolvedValue([])
    prismaMocks.patch.update.mockResolvedValue({})
    prismaMocks.patch_alias.deleteMany.mockResolvedValue({})
    prismaMocks.patch_alias.createMany.mockResolvedValue({})
    prismaMocks.patch_game_image.findMany.mockResolvedValue([
      {
        id: 10,
        url: 'https://img.example/patch/123/gallery/10.webp',
        thumbnail_url:
          'https://img.example/patch/123/gallery/thumbnail/10.webp',
        patch_id: 123
      }
    ])
    prismaMocks.patch_game_image.deleteMany.mockResolvedValue({})
    prismaMocks.patch_game_image.update.mockResolvedValue({})
    prismaMocks._tx.patch.update.mockResolvedValue({})
    invalidatePatchContentCacheMock.mockResolvedValue(undefined)
    invalidatePatchListCachesMock.mockResolvedValue(undefined)
    invalidateCompanyCachesMock.mockResolvedValue(undefined)
    processSubmittedExternalDataMock.mockResolvedValue({
      companyRelationsChanged: false
    })
    deleteFileFromS3Mock.mockResolvedValue(undefined)
    uploadPatchBannerMock.mockResolvedValue({})
    purgePatchBannerCacheMock.mockResolvedValue(undefined)
    enqueueSubmissionOrphanCleanupJobsMock.mockImplementation((_tx, keys) =>
      Promise.resolve(keys)
    )
    processSubmissionOrphanCleanupJobsBestEffortMock.mockResolvedValue(
      undefined
    )
  })

  it('deletes S3 gallery objects when images are removed during rewrite', async () => {
    const input = createUpdateInput()
    input.galleryMetadata = JSON.stringify({
      keep: [],
      order: []
    })

    prismaMocks.patch_game_image.findMany.mockResolvedValue([
      {
        id: 10,
        url: 'https://img.example/patch/123/gallery/10.avif',
        thumbnail_url:
          'https://img.example/patch/123/gallery/thumbnail/thumb-10.avif',
        patch_id: 123
      },
      {
        id: 11,
        url: 'https://img.example/patch/123/gallery/11.webp',
        thumbnail_url: null,
        patch_id: 123
      }
    ])

    await expect(updateGalgame(input, 1)).resolves.toEqual({ warnings: [] })

    expect(deleteFileFromS3Mock).toHaveBeenCalledWith(
      'patch/123/gallery/10.avif'
    )
    expect(deleteFileFromS3Mock).toHaveBeenCalledWith(
      'patch/123/gallery/thumbnail/thumb-10.avif'
    )
    expect(deleteFileFromS3Mock).toHaveBeenCalledWith(
      'patch/123/gallery/11.webp'
    )
    expect(deleteFileFromS3Mock).toHaveBeenCalledTimes(3)
  })

  it('updates existing gallery state without writing original or thumbnail URLs', async () => {
    await expect(updateGalgame(createUpdateInput(), 1)).resolves.toEqual({
      warnings: []
    })

    expect(prismaMocks.patch_game_image.update).toHaveBeenCalledWith({
      where: { id: 10 },
      data: {
        is_nsfw: true,
        display_order: 0
      }
    })
    expect(prismaMocks.patch_game_image.update).not.toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          url: expect.anything()
        })
      })
    )
    expect(prismaMocks.patch_game_image.update).not.toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          thumbnail_url: expect.anything()
        })
      })
    )
  })

  it('outboxes removed patch-submission gallery objects in the delete transaction', async () => {
    const input = createUpdateInput()
    input.galleryMetadata = JSON.stringify({ keep: [], order: [] })
    prismaMocks.patch_game_image.findMany.mockResolvedValue([
      {
        id: 10,
        url: 'https://img.example/patch-submission/1-secret/gallery/10.avif',
        thumbnail_url:
          'https://img.example/patch-submission/1-secret/gallery/thumb-10.avif',
        patch_id: 123
      }
    ])

    await expect(updateGalgame(input, 1)).resolves.toEqual({ warnings: [] })

    expect(enqueueSubmissionOrphanCleanupJobsMock).toHaveBeenCalledWith(
      prismaMocks._tx,
      [
        'patch-submission/1-secret/gallery/10.avif',
        'patch-submission/1-secret/gallery/thumb-10.avif'
      ],
      'gallery_delete'
    )
    expect(deleteFileFromS3Mock).not.toHaveBeenCalled()
    expect(
      processSubmissionOrphanCleanupJobsBestEffortMock
    ).toHaveBeenCalledWith(
      [
        'patch-submission/1-secret/gallery/10.avif',
        'patch-submission/1-secret/gallery/thumb-10.avif'
      ],
      'patch-rewrite-gallery'
    )
  })

  it('outboxes the old submission banner variants when rewrite installs a canonical banner', async () => {
    prismaMocks.patch.findUnique.mockResolvedValue({
      id: 123,
      unique_id: 'patch-unique',
      banner: 'https://img.example/patch-submission/1-secret/banner/banner.avif'
    })

    await expect(
      updateGalgame(
        {
          ...createUpdateInput(),
          banner: new File([Buffer.from('banner')], 'banner.png')
        },
        1
      )
    ).resolves.toEqual({ warnings: [] })

    expect(enqueueSubmissionOrphanCleanupJobsMock).toHaveBeenCalledWith(
      prismaMocks._tx,
      [
        'patch-submission/1-secret/banner/banner.avif',
        'patch-submission/1-secret/banner/banner-mini.avif',
        'patch-submission/1-secret/banner/banner-full.avif'
      ],
      'banner_replace'
    )
  })

  it('persists the rewritten banner URL with an automatically added environment prefix', async () => {
    vi.stubEnv('KUN_VISUAL_NOVEL_S3_STORAGE_PREFIX', 'worktrees/wt-a')
    await updateGalgame(
      {
        ...createUpdateInput(),
        banner: new File([Buffer.from('banner')], 'banner.png')
      },
      1
    )

    expect(prismaMocks._tx.patch.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          banner:
            'https://img.example/worktrees/wt-a/patch/123/banner/banner.avif'
        })
      })
    )
  })

  it('stores a Steam official URL when rewriting with Steam ID and blank official URL', async () => {
    await expect(
      updateGalgame(
        {
          ...createUpdateInput(),
          steamId: '3655150',
          officialUrl: ''
        },
        1
      )
    ).resolves.toEqual({ warnings: [] })

    expect(prismaMocks.patch.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 123 },
        data: expect.objectContaining({
          official_url: 'https://store.steampowered.com/app/3655150'
        })
      })
    )
  })

  it('preserves a manual official URL when rewriting with Steam ID', async () => {
    await expect(
      updateGalgame(
        {
          ...createUpdateInput(),
          steamId: '3655150',
          officialUrl: 'https://example.com/game'
        },
        1
      )
    ).resolves.toEqual({ warnings: [] })

    expect(prismaMocks.patch.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 123 },
        data: expect.objectContaining({
          official_url: 'https://example.com/game'
        })
      })
    )
  })

  it('allows rewriting with a duplicate Steam ID', async () => {
    prismaMocks.patch.findMany.mockImplementation(
      (args: { where: unknown }) => {
        const where = args.where as { steam_id?: number }
        if (where.steam_id === 3655150) {
          return Promise.resolve([
            { id: 456, unique_id: 'steam123', name: 'Existing' }
          ])
        }
        return Promise.resolve([])
      }
    )

    await expect(
      updateGalgame(
        {
          ...createUpdateInput(),
          steamId: '3655150',
          isDuplicate: 'true',
          duplicateConfirmedKey: '["","","3655150"]'
        },
        1
      )
    ).resolves.toEqual({ warnings: [] })

    expect(prismaMocks.patch.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 123 },
        data: expect.objectContaining({
          steam_id: 3655150
        })
      })
    )
  })

  it('returns a user-visible error before rewriting with a duplicate Bangumi ID', async () => {
    prismaMocks.patch.findMany.mockImplementation(
      (args: { where: unknown }) => {
        const where = args.where as { bangumi_id?: number }
        if (where.bangumi_id === 172612) {
          return Promise.resolve([
            { id: 456, unique_id: 'bangumi1', name: 'Existing' }
          ])
        }
        return Promise.resolve([])
      }
    )

    await expect(
      updateGalgame(
        {
          ...createUpdateInput(),
          bangumiId: '172612'
        },
        1
      )
    ).resolves.toContain('勾选确认')

    expect(prismaMocks.patch.update).not.toHaveBeenCalled()
  })

  it('lets ordinary content edits retain historical shared IDs without another acknowledgement', async () => {
    prismaMocks.patch.findUnique.mockResolvedValue({
      id: 123,
      unique_id: 'patch-unique',
      vndb_id: 'v1',
      bangumi_id: 42,
      steam_id: 20
    })
    await expect(
      updateGalgame(
        {
          ...createUpdateInput(),
          vndbId: 'v1',
          bangumiId: '42',
          steamId: '20'
        },
        1
      )
    ).resolves.toEqual({ warnings: [] })
    expect(prismaMocks.patch.findMany).not.toHaveBeenCalled()
    expect(prismaMocks.patch.update).toHaveBeenCalled()
  })

  it('turns a Release ID unique constraint race into a user-visible rewrite error', async () => {
    prismaMocks.patch.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 456, unique_id: 'bangumi1' })
    prismaMocks.patch.update.mockRejectedValue({
      code: 'P2002',
      meta: { target: ['vndb_relation_id'] }
    })

    await expect(
      updateGalgame(
        {
          ...createUpdateInput(),
          vndbRelationId: 'r12'
        },
        1
      )
    ).resolves.toBe('Release ID 与游戏 ID 为 bangumi1 的游戏重复')
  })

  it('returns a committed rewrite with a warning when company resolution is ambiguous', async () => {
    processSubmittedExternalDataMock.mockRejectedValue(
      new CompanyResolutionAmbiguityError([])
    )

    await expect(updateGalgame(createUpdateInput(), 1)).resolves.toEqual({
      warnings: [
        {
          kind: 'company-ambiguity',
          message: '游戏内容已保存，但部分会社需要管理员维护。'
        }
      ]
    })

    expect(prismaMocks.patch.update).toHaveBeenCalledOnce()
    expect(invalidatePatchContentCacheMock).toHaveBeenCalledOnce()
    expect(invalidatePatchListCachesMock).toHaveBeenCalledOnce()
    expect(invalidateCompanyCachesMock).toHaveBeenCalledOnce()
  })

  it('returns a safe warning when rewrite enrichment fails unexpectedly', async () => {
    processSubmittedExternalDataMock.mockRejectedValue(
      new Error('internal database detail')
    )
    vi.spyOn(console, 'error').mockImplementation(() => {})

    await expect(updateGalgame(createUpdateInput(), 1)).resolves.toEqual({
      warnings: [
        {
          kind: 'external-data-error',
          message: '游戏内容已保存，但部分外部数据未能完成处理，请稍后检查。'
        }
      ]
    })

    expect(console.error).toHaveBeenCalledWith(
      'Failed to process external data after rewriting a patch',
      expect.objectContaining({ patchId: 123, error: expect.any(Error) })
    )
  })

  it('keeps the committed rewrite when final cache invalidation fails', async () => {
    invalidatePatchContentCacheMock.mockRejectedValue(
      new Error('content cache failed')
    )
    invalidatePatchListCachesMock.mockRejectedValue(new Error('list failed'))
    vi.spyOn(console, 'error').mockImplementation(() => {})

    await expect(updateGalgame(createUpdateInput(), 1)).resolves.toEqual({
      warnings: []
    })

    expect(invalidatePatchContentCacheMock).toHaveBeenCalledOnce()
    expect(invalidatePatchListCachesMock).toHaveBeenCalledOnce()
  })

  it('keeps the committed rewrite when banner cache purge fails', async () => {
    purgePatchBannerCacheMock.mockRejectedValue(new Error('purge failed'))
    vi.spyOn(console, 'error').mockImplementation(() => {})

    await expect(
      updateGalgame(
        {
          ...createUpdateInput(),
          galleryMetadata: undefined,
          banner: new File([Buffer.from('banner')], 'banner.png')
        },
        1
      )
    ).resolves.toEqual({ warnings: [] })

    expect(invalidatePatchContentCacheMock).toHaveBeenCalledOnce()
    expect(invalidatePatchListCachesMock).toHaveBeenCalledOnce()
  })
})
