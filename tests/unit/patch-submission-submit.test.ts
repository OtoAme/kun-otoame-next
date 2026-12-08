import { beforeEach, describe, expect, it, vi } from 'vitest'

const prismaMocks = vi.hoisted(() => ({
  patch_submission: {
    findFirst: vi.fn(),
    updateMany: vi.fn()
  },
  patch: { findFirst: vi.fn(), findMany: vi.fn() },
  user: { findMany: vi.fn() }
}))
vi.mock('~/prisma/index', () => ({ prisma: prismaMocks }))

const createMessageMock = vi.hoisted(() => vi.fn())
vi.mock('~/app/api/utils/message', () => ({
  createMessage: createMessageMock,
  createNotificationBatch: async (
    data: Record<string, unknown>[],
    tx: unknown
  ) =>
    Promise.all(
      data.map((item) =>
        tx === undefined ? createMessageMock(item) : createMessageMock(item, tx)
      )
    )
}))

import {
  submitPatchSubmission,
  withdrawPatchSubmission
} from '~/app/api/patch-submission/submit'
import { buildSoftExternalIdSignature } from '~/utils/softExternalIds'

const payload = {
  name: 'Notification game',
  introduction: 'A sufficiently long introduction.',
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
  officialUrl: '',
  alias: [],
  tag: [],
  released: '',
  contentLimit: 'sfw',
  isDuplicate: false
}

describe('shared external ID confirmation and submit revision', () => {
  it.each(['bangumiId', 'steamId'] as const)(
    'accepts %s shared with another entry after signature confirmation without checking own drafts',
    async (field) => {
      const content = {
        ...payload,
        [field]: '42',
        isDuplicate: true,
        duplicateConfirmedKey: ''
      }
      content.duplicateConfirmedKey = buildSoftExternalIdSignature(content)
      prismaMocks.patch_submission.findFirst.mockResolvedValue({
        status: 'draft',
        revision: 7,
        patch_id: 8,
        payload: content,
        banner_key: 'cover',
        gallery: [],
        user: { name: 'Author' }
      })
      prismaMocks.patch.findMany.mockResolvedValue([
        { id: 3, unique_id: 'shared01', name: 'Shared' }
      ])
      await expect(submitPatchSubmission(1, 2)).resolves.toEqual({})
      expect(prismaMocks.patch_submission.findFirst).toHaveBeenCalledOnce()
      expect(prismaMocks.patch_submission.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: 1,
            user_id: 2,
            revision: 7,
            status: { in: ['draft', 'changes_requested'] }
          }
        })
      )
      expect(prismaMocks.patch.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ id: { not: 8 } })
        })
      )
    }
  )
  it('does not freeze a payload modified after its duplicate checks', async () => {
    prismaMocks.patch_submission.updateMany.mockResolvedValue({ count: 0 })
    await expect(submitPatchSubmission(1, 2)).resolves.toContain('内容已变化')
    expect(createMessageMock).not.toHaveBeenCalled()
  })
})

beforeEach(() => {
  vi.clearAllMocks()
  prismaMocks.patch.findMany.mockResolvedValue([])
  prismaMocks.patch_submission.findFirst.mockResolvedValue({
    status: 'draft',
    revision: 2,
    payload,
    banner_key: 'patch-submission/1/banner/banner.avif',
    gallery: [],
    user: { name: 'Author' }
  })
  prismaMocks.patch_submission.updateMany.mockResolvedValue({ count: 1 })
  prismaMocks.user.findMany.mockResolvedValue([{ id: 3 }, { id: 4 }])
  createMessageMock.mockResolvedValue({})
})

describe('patch submission reviewer notification', () => {
  it('fans out after the pending transition and isolates recipient failures', async () => {
    createMessageMock
      .mockRejectedValueOnce(new Error('recipient unavailable'))
      .mockResolvedValueOnce({})
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

    await expect(submitPatchSubmission(1, 2)).resolves.toEqual({})

    expect(prismaMocks.patch_submission.updateMany).toHaveBeenCalledBefore(
      prismaMocks.user.findMany
    )
    expect(prismaMocks.user.findMany).toHaveBeenCalledWith({
      where: { role: { gte: 3 } },
      select: { id: true }
    })
    expect(createMessageMock).toHaveBeenCalledTimes(2)
    expect(createMessageMock).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'system',
        recipient_id: 3,
        link: '/dashboard/inbox?kinds=submission&kind=submission&id=1'
      })
    )
    expect(consoleError).toHaveBeenCalledWith(
      'Failed to notify patch submission reviewers',
      expect.objectContaining({ submissionId: 1, error: expect.any(Error) })
    )
  })

  it('does not roll back a successful submission when reviewer lookup fails', async () => {
    prismaMocks.user.findMany.mockRejectedValue(
      new Error('database unavailable')
    )
    vi.spyOn(console, 'error').mockImplementation(() => {})

    await expect(submitPatchSubmission(1, 2)).resolves.toEqual({})

    expect(prismaMocks.patch_submission.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'pending' })
      })
    )
    expect(createMessageMock).not.toHaveBeenCalled()
  })
})

describe('patch submission withdrawal notification', () => {
  beforeEach(() => {
    prismaMocks.patch_submission.findFirst.mockResolvedValue({
      status: 'pending',
      name: 'Notification game',
      user: { name: 'Author' }
    })
  })

  it('fans out only after the pending-to-draft transition succeeds', async () => {
    await expect(withdrawPatchSubmission(1, 2)).resolves.toEqual({})

    expect(prismaMocks.patch_submission.updateMany).toHaveBeenCalledBefore(
      prismaMocks.user.findMany
    )
    expect(prismaMocks.user.findMany).toHaveBeenCalledWith({
      where: { role: { gte: 3 } },
      select: { id: true }
    })
    expect(createMessageMock).toHaveBeenCalledTimes(2)
    expect(createMessageMock).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'system',
        content: expect.stringContaining('撤回了游戏条目《Notification game》'),
        sender_id: 2,
        recipient_id: 3,
        link: '/dashboard/inbox?kinds=submission&kind=submission&id=1&submissionStatus=draft'
      })
    )
  })

  it('does not notify when the guarded withdrawal loses the race', async () => {
    prismaMocks.patch_submission.updateMany.mockResolvedValue({ count: 0 })

    await expect(withdrawPatchSubmission(1, 2)).resolves.toBeTypeOf('string')

    expect(prismaMocks.user.findMany).not.toHaveBeenCalled()
    expect(createMessageMock).not.toHaveBeenCalled()
  })

  it('does not turn a successful withdrawal into a failure when notifications fail', async () => {
    prismaMocks.user.findMany.mockRejectedValue(
      new Error('reviewer lookup unavailable')
    )
    vi.spyOn(console, 'error').mockImplementation(() => {})

    await expect(withdrawPatchSubmission(1, 2)).resolves.toEqual({})

    expect(prismaMocks.patch_submission.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'draft' })
      })
    )
    expect(createMessageMock).not.toHaveBeenCalled()
  })

  it('isolates one unavailable reviewer from the successful withdrawal', async () => {
    createMessageMock
      .mockRejectedValueOnce(new Error('recipient unavailable'))
      .mockResolvedValueOnce({})
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

    await expect(withdrawPatchSubmission(1, 2)).resolves.toEqual({})

    expect(createMessageMock).toHaveBeenCalledTimes(2)
    expect(consoleError).toHaveBeenCalledWith(
      'Failed to notify patch submission withdrawal reviewers',
      expect.objectContaining({ submissionId: 1, error: expect.any(Error) })
    )
  })
})

describe('patch submission VNDB duplicate confirmation', () => {
  const withVndbId = (isDuplicate: boolean) => {
    prismaMocks.patch_submission.findFirst.mockResolvedValue({
      status: 'draft',
      payload: { ...payload, vndbId: 'v19', isDuplicate },
      banner_key: 'patch-submission/1/banner/banner.avif',
      gallery: [],
      user: { name: 'Author' }
    })
  }

  it('blocks an unconfirmed submission whose VNDB ID is already published', async () => {
    withVndbId(false)
    prismaMocks.patch.findMany.mockResolvedValue([
      { id: 1, unique_id: 'abcd1234', name: 'Existing' }
    ])

    await expect(submitPatchSubmission(1, 2)).resolves.toContain('勾选确认')
    expect(prismaMocks.patch_submission.updateMany).not.toHaveBeenCalled()
  })

  it('lets a confirmed duplicate through as a different release', async () => {
    withVndbId(true)
    prismaMocks.patch.findMany.mockResolvedValue([
      { id: 1, unique_id: 'abcd1234', name: 'Existing' }
    ])

    await expect(submitPatchSubmission(1, 2)).resolves.toEqual({})
    expect(prismaMocks.patch_submission.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'pending' })
      })
    )
  })

  it('does not query for duplicates when no VNDB ID was given', async () => {
    prismaMocks.patch.findFirst.mockResolvedValue(null)

    await expect(submitPatchSubmission(1, 2)).resolves.toEqual({})
    expect(prismaMocks.patch.findFirst).not.toHaveBeenCalled()
  })
})

describe('patch submission gallery order gate', () => {
  const galleryRow = (uploadStatus: string, displayOrder: number) => ({
    upload_status: uploadStatus,
    display_order: displayOrder
  })

  it('refuses to freeze a submission whose ready rows share a display order', async () => {
    prismaMocks.patch_submission.findFirst.mockResolvedValue({
      status: 'draft',
      payload,
      banner_key: 'patch-submission/1/banner/banner.avif',
      gallery: [galleryRow('ready', 1), galleryRow('ready', 1)],
      user: { name: 'Author' }
    })

    await expect(submitPatchSubmission(1, 2)).resolves.toBe(
      '截图顺序存在冲突, 请返回编辑并重新调整顺序'
    )
    expect(prismaMocks.patch_submission.updateMany).not.toHaveBeenCalled()
  })

  it('allows gaps, which is what a still-local screenshot leaves behind', async () => {
    prismaMocks.patch_submission.findFirst.mockResolvedValue({
      status: 'draft',
      payload,
      banner_key: 'patch-submission/1/banner/banner.avif',
      gallery: [galleryRow('ready', 0), galleryRow('ready', 2)],
      user: { name: 'Author' }
    })

    await expect(submitPatchSubmission(1, 2)).resolves.toEqual({})
  })

  it('ignores failed rows, which never reach the published gallery', async () => {
    prismaMocks.patch_submission.findFirst.mockResolvedValue({
      status: 'draft',
      payload,
      banner_key: 'patch-submission/1/banner/banner.avif',
      gallery: [galleryRow('ready', 0), galleryRow('failed', 0)],
      user: { name: 'Author' }
    })

    await expect(submitPatchSubmission(1, 2)).resolves.toEqual({})
  })
})

describe('patch submission database payload decoding', () => {
  it('refuses damaged JSON before entering review', async () => {
    prismaMocks.patch_submission.findFirst.mockResolvedValue({
      status: 'draft',
      payload: { introduction: 'name is missing' },
      banner_key: 'patch-submission/1/banner/banner.avif',
      gallery: [],
      user: { name: 'Author' }
    })

    await expect(submitPatchSubmission(1, 2)).resolves.toEqual(
      expect.any(String)
    )
    expect(prismaMocks.patch_submission.updateMany).not.toHaveBeenCalled()
    expect(prismaMocks.user.findMany).not.toHaveBeenCalled()
  })
})
