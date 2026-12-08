import { NextRequest, NextResponse } from 'next/server'
import { verifyHeaderCookie } from '~/middleware/_verifyHeaderCookie'
import { patchSubmissionIdSchema } from '~/validations/patchSubmission'
import { clearPatchSubmissionDraft } from '../../service'
import { PatchSubmissionError } from '../../quota'

export const POST = async (
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) => {
  const json = (body: unknown) =>
    NextResponse.json(body, {
      headers: { 'Cache-Control': 'private, no-store' }
    })
  const user = await verifyHeaderCookie(req)
  if (!user) return json('用户未登录')
  const parsed = patchSubmissionIdSchema.safeParse({
    submissionId: (await params).id
  })
  if (!parsed.success) return json('投稿 ID 不正确')
  try {
    return json(
      await clearPatchSubmissionDraft(parsed.data.submissionId, user.uid)
    )
  } catch (error) {
    if (error instanceof PatchSubmissionError) return json(error.message)
    throw error
  }
}
