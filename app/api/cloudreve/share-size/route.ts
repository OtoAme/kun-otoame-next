import { NextRequest, NextResponse } from 'next/server'
import { CLOUDREVE_PAN_DOMAIN } from '~/utils/cloudreveShareSize'

// Cloudreve 3.8.3 share search matches `name LIKE '%<keyword>%'` across the
// shared folder and all of its subfolders without escaping LIKE wildcards, so
// the keyword `%` returns every file in the share.
const SEARCH_ALL_FILES_KEYWORD = encodeURIComponent('%')

export const GET = async (req: NextRequest) => {
  const key = req.nextUrl.searchParams.get('key')
  if (!key || !/^[a-zA-Z0-9_-]+$/.test(key)) {
    return NextResponse.json({ error: '无效的分享 key' }, { status: 400 })
  }

  try {
    const infoRes = await fetch(
      `https://${CLOUDREVE_PAN_DOMAIN}/api/v3/share/info/${key}`,
      { cache: 'no-store' }
    )
    if (!infoRes.ok) {
      return NextResponse.json(
        { error: '获取分享信息失败' },
        { status: infoRes.status }
      )
    }
    const infoData = await infoRes.json()

    if (infoData.code !== 0) {
      return NextResponse.json(
        { error: infoData.msg || '获取分享信息失败' },
        { status: 400 }
      )
    }

    if (infoData.data?.source?.size > 0) {
      return NextResponse.json({ size: infoData.data.source.size })
    }

    const searchRes = await fetch(
      `https://${CLOUDREVE_PAN_DOMAIN}/api/v3/share/search/${infoData.data?.key ?? key}/keywords/${SEARCH_ALL_FILES_KEYWORD}`,
      { cache: 'no-store' }
    )
    if (!searchRes.ok) {
      return NextResponse.json(
        { error: '获取文件列表失败' },
        { status: searchRes.status }
      )
    }
    const searchData = await searchRes.json()

    if (
      searchData.code === 0 &&
      searchData.data.objects &&
      searchData.data.objects.length > 0
    ) {
      const totalSize = searchData.data.objects.reduce(
        (sum: number, obj: { size: number }) => sum + obj.size,
        0
      )
      return NextResponse.json({ size: totalSize })
    }

    return NextResponse.json({ error: '无法获取文件大小' }, { status: 404 })
  } catch {
    return NextResponse.json({ error: '请求失败' }, { status: 500 })
  }
}
