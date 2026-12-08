import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Prisma } from '@prisma/client'
const mocks = vi.hoisted(() => {
  const tx = {
    $queryRaw: vi.fn(),
    patch_submission: { findUniqueOrThrow: vi.fn(), update: vi.fn() },
    patch_submission_gallery: { deleteMany: vi.fn() }
  }
  return {
    tx,
    prisma: { $transaction: vi.fn() },
    enqueue: vi.fn(),
    process: vi.fn(),
    auth: vi.fn()
  }
})
vi.mock('~/prisma/index', () => ({ prisma: mocks.prisma }))
vi.mock('~/middleware/_verifyHeaderCookie', () => ({
  verifyHeaderCookie: mocks.auth
}))
vi.mock('~/lib/s3', () => ({ getS3PublicUrl: (key: string) => key }))
vi.mock('~/app/api/patch-submission/orphanCleanup', () => ({
  enqueueSubmissionOrphanCleanupJobs: mocks.enqueue,
  processSubmissionOrphanCleanupJobsBestEffort: mocks.process
}))
import { clearPatchSubmissionDraft } from '~/app/api/patch-submission/service'
import { POST } from '~/app/api/patch-submission/[id]/clear/route'
import { NextRequest } from 'next/server'

beforeEach(() => {
  vi.resetAllMocks()
  mocks.prisma.$transaction.mockImplementation(async (fn) => fn(mocks.tx))
  mocks.tx.$queryRaw.mockResolvedValue([{ id: 1, status: 'draft' }])
  mocks.tx.patch_submission.findUniqueOrThrow.mockResolvedValue({
    banner_key: 'cover',
    banner_thumbnail_key: 'mini',
    banner_original_key: 'full',
    gallery: [
      { image_key: 'image', thumbnail_key: 'thumb', upload_status: 'ready' }
    ]
  })
  mocks.tx.patch_submission.update.mockImplementation(async ({ data }) => ({
    ...data,
    id: 1,
    status: 'draft',
    revision: 3,
    held_amount: 10,
    role_at_creation: 1,
    payload_version: 1,
    gallery: [],
    patch: null,
    reviewed_at: null,
    submitted_at: null,
    created: new Date(0),
    updated: new Date(0)
  }))
})
describe('clear editable submission in place', () => {
  it('outboxes all asset keys before detaching them and leaves state/deposit intact', async () => {
    const result = await clearPatchSubmissionDraft(1, 2)
    const lock = mocks.tx.$queryRaw.mock.calls[0][0]
    expect(lock.strings.join(' ')).toContain('FOR UPDATE')
    expect(lock.values).toEqual([1, 2])
    expect(mocks.enqueue).toHaveBeenCalledWith(
      mocks.tx,
      ['cover', 'mini', 'full', 'image', 'thumb'],
      'draft_clear'
    )
    expect(mocks.enqueue).toHaveBeenCalledBefore(
      mocks.tx.patch_submission_gallery.deleteMany
    )
    expect(mocks.tx.patch_submission_gallery.deleteMany).toHaveBeenCalledWith({
      where: { submission_id: 1 }
    })
    const data = mocks.tx.patch_submission.update.mock.calls[0][0].data
    expect(data).toMatchObject({
      name: '',
      vndb_id: null,
      bangumi_id: null,
      steam_id: null,
      vndb_relation_id: null,
      dlsite_code: null,
      company_candidates: Prisma.DbNull,
      revision: { increment: 1 }
    })
    for (const field of ['status', 'reservation_id', 'held_amount'])
      expect(data).not.toHaveProperty(field)
    expect(result).toMatchObject({
      status: 'draft',
      heldAmount: 10,
      revision: 3,
      gallery: [],
      fetchedExternalIds: {},
      payload: { name: '', isDuplicate: false, duplicateConfirmedKey: '' }
    })
    expect(mocks.tx.patch_submission.update).toHaveBeenCalledBefore(
      mocks.process
    )
  })
  it.each(['pending', 'published', 'rejected', 'violation', 'deleted'])(
    'refuses %s without detaching or scheduling files',
    async (status) => {
      mocks.tx.$queryRaw.mockResolvedValue([{ id: 1, status }])
      await expect(clearPatchSubmissionDraft(1, 2)).rejects.toThrow('只有草稿')
      expect(mocks.enqueue).not.toHaveBeenCalled()
      expect(mocks.tx.patch_submission.update).not.toHaveBeenCalled()
    }
  )
  it('refuses a foreign/missing submission and does not touch files', async () => {
    mocks.tx.$queryRaw.mockResolvedValue([])
    await expect(clearPatchSubmissionDraft(1, 9)).rejects.toThrow('投稿不存在')
    expect(mocks.enqueue).not.toHaveBeenCalled()
  })
  it('refuses to detach an upload in progress', async () => {
    mocks.tx.patch_submission.findUniqueOrThrow.mockResolvedValue({
      gallery: [{ upload_status: 'uploading', status_changed_at: new Date() }]
    })
    await expect(clearPatchSubmissionDraft(1, 2)).rejects.toThrow('正在上传')
    expect(mocks.enqueue).not.toHaveBeenCalled()
  })

  it('allows clearing abandoned upload placeholders without creating empty cleanup jobs', async () => {
    mocks.tx.patch_submission.findUniqueOrThrow.mockResolvedValue({
      banner_key: null,
      banner_thumbnail_key: null,
      banner_original_key: null,
      gallery: [
        {
          image_key: null,
          thumbnail_key: null,
          upload_status: 'uploading',
          status_changed_at: new Date(0)
        }
      ]
    })
    await expect(clearPatchSubmissionDraft(1, 2)).resolves.toMatchObject({
      payload: { name: '' }
    })
    expect(mocks.tx.patch_submission_gallery.deleteMany).toHaveBeenCalled()
    expect(mocks.enqueue).not.toHaveBeenCalled()
  })
  it('does not detach assets or process cleanup if outbox persistence fails', async () => {
    mocks.enqueue.mockRejectedValue(new Error('outbox unavailable'))
    await expect(clearPatchSubmissionDraft(1, 2)).rejects.toThrow(
      'outbox unavailable'
    )
    expect(mocks.tx.patch_submission_gallery.deleteMany).not.toHaveBeenCalled()
    expect(mocks.process).not.toHaveBeenCalled()
  })
  it('requires authentication at the callable HTTP boundary', async () => {
    mocks.auth.mockResolvedValue(null)
    const response = await POST(
      new NextRequest('http://localhost/api/patch-submission/1/clear', {
        method: 'POST'
      }),
      { params: Promise.resolve({ id: '1' }) }
    )
    expect(await response.json()).toBe('用户未登录')
    expect(mocks.prisma.$transaction).not.toHaveBeenCalled()
    expect(response.headers.get('Cache-Control')).toBe('private, no-store')
  })
})
