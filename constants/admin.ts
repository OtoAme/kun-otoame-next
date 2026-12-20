import type { OverviewData } from '~/types/api/admin'

export const APPLICANT_STATUS_MAP: Record<number, string> = {
  0: '待处理',
  1: '已读',
  2: '已通过',
  3: '已拒绝'
}

export const RESOURCE_STATUS_MAP: Record<number, string> = {
  0: '正常',
  1: '封禁',
  2: '待审核'
}

export const MAX_PUBLIC_PATCH_ID = 9_999_999
export const RESOURCE_REVIEW_CHANGED =
  '该资源信息或所属条目已变更，请刷新后重新审核'

export const RESOURCE_MOVE_REASONS = [
  'wrong_patch',
  'split_edition',
  'dedup_entry',
  'other'
] as const

export type ResourceMoveReason = (typeof RESOURCE_MOVE_REASONS)[number]

export const RESOURCE_MOVE_REASON_MAP: Record<ResourceMoveReason, string> = {
  wrong_patch: '发错游戏条目',
  split_edition: '拆分本体、FD 或合集',
  dedup_entry: '整理重复收录条目',
  other: '其他站务整理'
}

export const ADMIN_LOG_TYPE_MAP: Record<string, string> = {
  create: '创建',
  delete: '删除',
  approve: '通过',
  creator_review: '创作者申请审核',
  decline: '拒绝',
  submission_review: '投稿审核',
  resource_apply_approve: '资源申请通过',
  resource_apply_decline: '资源申请拒绝',
  shoutbox_official_publish: '发布官方小喇叭',
  shoutbox_official_update: '更新官方小喇叭',
  shoutbox_moderate: '复核小喇叭',
  shoutbox_case_moderate: '事项处置小喇叭',
  case_close: '事项结案',
  case_content_delete: '事项删除内容',
  case_content_hide: '事项隐藏求助内容',
  case_content_restore: '事项恢复求助内容',
  case_resource_hide: '事项隐藏资源',
  case_resource_restore: '事项恢复资源',
  case_resource_move: '事项移动资源',
  case_message_hide: '隐藏事项对话',
  case_message_unhide: '取消隐藏事项对话',
  update: '更新',
  grant: '发放',
  resource_handover: '资源交由站方维护',
  resource_move: '移动资源',
  resource_merge: '资源合并',
  resource_merge_dismiss: '驳回资源合并',
  resource_merge_reopen: '重开资源合并',
  backup_ignore: '忽略站方备份',
  backup_unignore: '撤销忽略站方备份',
  backup_dismiss: '无需重新备份'
}

export const ALLOWED_VIDEO_MIME_TYPES = ['video/mp4', 'video/wmv', 'video/webm']

export const ALLOWED_VIDEO_EXTENSIONS = ['.mp4', '.wmv', '.webm']

export const ADMIN_STATS_MAP: Record<keyof OverviewData, string> = {
  newUser: '新注册用户',
  newActiveUser: '新活跃用户',
  newGalgame: '新发布 OtomeGame',
  newGalgameResource: '新发布资源',
  newComment: '新发布评论'
}

export const ADMIN_STATS_SUM_MAP: Record<string, string> = {
  userCount: '用户总数',
  galgameCount: 'OtomeGame 总数',
  galgameResourceCount: 'OtomeGame 资源总数',
  galgamePatchResourceCount: 'OtomeGame 补丁总数',
  galgameCommentCount: '评论总数'
}
