import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { GET } from '~/app/api/cloudreve/share-size/route'

const SHARE_API = 'https://pan.otoame.top/api/v3/share'

const requestSize = (key: string) =>
  GET(
    new NextRequest(
      `https://example.test/api/cloudreve/share-size?key=${encodeURIComponent(key)}`
    )
  )

const folderInfo = (key: string) => ({
  code: 0,
  msg: '',
  data: {
    key,
    is_dir: true,
    locked: false,
    source: { name: 'Folder', size: 0 }
  }
})

const fetchMock = vi.fn()

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('cloudreve share size route', () => {
  it('sums every file under nested folders of a folder share', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url === `${SHARE_API}/info/nested1`) {
        return Response.json(folderInfo('nested1'))
      }
      if (url === `${SHARE_API}/search/nested1/keywords/%25`) {
        return Response.json({
          code: 0,
          data: {
            parent: 0,
            objects: [
              { type: 'file', name: 'game.nsp', path: '/', size: 2378970363 },
              { type: 'file', name: '100%.nsz', path: '/', size: 439025605 }
            ]
          }
        })
      }
      if (url.startsWith(`${SHARE_API}/list/nested1`)) {
        return Response.json({
          code: 0,
          data: {
            objects: [
              { type: 'dir', name: 'base', path: '/', size: 0 },
              { type: 'dir', name: 'update', path: '/', size: 0 }
            ]
          }
        })
      }
      return new Response('not found', { status: 404 })
    })

    const response = await requestSize('nested1')

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({ size: 2817995968 })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock).toHaveBeenLastCalledWith(
      `${SHARE_API}/search/nested1/keywords/%25`,
      { cache: 'no-store' }
    )
  })

  it('returns the source size of a single-file share without searching', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({
        code: 0,
        data: {
          key: 'file1',
          is_dir: false,
          source: { name: 'game.zip', size: 1024 }
        }
      })
    )

    const response = await requestSize('file1')

    await expect(response.json()).resolves.toEqual({ size: 1024 })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('reports failure when the share search is rejected', async () => {
    fetchMock
      .mockResolvedValueOnce(Response.json(folderInfo('locked1')))
      .mockResolvedValueOnce(
        Response.json({ code: 40001, msg: 'no permission', data: null })
      )

    const response = await requestSize('locked1')

    expect(response.status).toBe(404)
    await expect(response.json()).resolves.toEqual({
      error: '无法获取文件大小'
    })
  })

  it('rejects malformed keys before contacting Cloudreve', async () => {
    const response = await requestSize('../admin')

    expect(response.status).toBe(400)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
