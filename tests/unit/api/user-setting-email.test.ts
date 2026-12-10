import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { kunMoyuMoe } from '~/config/moyu-moe'

const mocks = vi.hoisted(() => ({
  prisma: { user: { findUnique: vi.fn(), update: vi.fn() } },
  auth: vi.fn(),
  verifyPassword: vi.fn(),
  verifyCode: vi.fn(),
  validateTotp: vi.fn(),
  setKv: vi.fn(),
  delKv: vi.fn(),
  createTransport: vi.fn(),
  smtpTransport: vi.fn(),
  sendMail: vi.fn(),
  fetch: vi.fn()
}))

vi.mock('~/prisma/index', () => ({ prisma: mocks.prisma }))
vi.mock('~/middleware/_verifyHeaderCookie', () => ({
  verifyHeaderCookie: mocks.auth
}))
vi.mock('~/app/api/utils/algorithm', () => ({
  verifyPassword: mocks.verifyPassword
}))
vi.mock('~/app/api/utils/verifyVerificationCode', () => ({
  verifyVerificationCode: mocks.verifyCode
}))
vi.mock('time2fa', () => ({ Totp: { validate: mocks.validateTotp } }))
vi.mock('~/lib/redis', () => ({ setKv: mocks.setKv, delKv: mocks.delKv }))
vi.mock('nodemailer', () => ({ createTransport: mocks.createTransport }))
vi.mock('nodemailer-smtp-transport', () => ({ default: mocks.smtpTransport }))

import { POST } from '~/app/api/user/setting/email/route'
import { sendEmailChangeNotification } from '~/app/api/user/setting/email/_emailChange'

const oldEmail = "old'notice@example.test"
const newEmail = "new'notice@example.test"
const initialUser = {
  id: 1,
  email: oldEmail,
  password: 'test-password-hash',
  enable_2fa: false,
  two_factor_secret: 'test-totp-secret'
}
const input = {
  email: newEmail,
  code: 'Ab12345',
  currentPassword: 'test-current-password'
}
const request = (body: object = input) =>
  new NextRequest('https://www.otoame.top/api/user/setting/email', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-forwarded-for': '192.0.2.1'
    },
    body: JSON.stringify(body)
  })

let user = { ...initialUser }
const cache = new Map<string, { value: string; ttl: number }>()

const expectNoEmailChange = () => {
  expect(mocks.setKv).not.toHaveBeenCalled()
  expect(mocks.sendMail).not.toHaveBeenCalled()
  expect(mocks.prisma.user.update).not.toHaveBeenCalled()
  expect(mocks.delKv).not.toHaveBeenCalled()
  expect(user.email).toBe(oldEmail)
}

describe('POST /api/user/setting/email', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    user = { ...initialUser }
    cache.clear()
    cache.set(newEmail, { value: input.code, ttl: 600 })

    vi.stubEnv('NODE_ENV', 'test')
    vi.stubEnv('KUN_VISUAL_NOVEL_EMAIL_HOST', 'otoame.moe')
    vi.stubEnv('KUN_VISUAL_NOVEL_EMAIL_PORT', '587')
    vi.stubEnv('KUN_VISUAL_NOVEL_EMAIL_FROM', '纸月花雨')
    vi.stubEnv('KUN_VISUAL_NOVEL_EMAIL_ACCOUNT', 'auth@otoame.moe')
    vi.stubEnv('KUN_VISUAL_NOVEL_EMAIL_PASSWORD', 'test-smtp-password')
    vi.stubEnv('NEXT_PUBLIC_KUN_PATCH_ADDRESS_PROD', 'https://www.otoame.top/')
    vi.stubGlobal('fetch', mocks.fetch)
    mocks.fetch.mockImplementation(async (url: string) => {
      new URL(url)
      throw new Error('HTTP requests are forbidden in email setting tests')
    })

    mocks.auth.mockResolvedValue({ uid: user.id })
    mocks.prisma.user.findUnique.mockImplementation(
      async ({ where }: { where: { id?: number; email?: string } }) =>
        where.id === user.id ? { ...user } : null
    )
    mocks.prisma.user.update.mockImplementation(
      async ({ data }: { data: { email: string } }) => {
        user.email = data.email
        return { ...user }
      }
    )
    mocks.verifyPassword.mockResolvedValue(true)
    mocks.validateTotp.mockReturnValue(true)
    mocks.verifyCode.mockResolvedValue(true)
    mocks.setKv.mockImplementation(
      async (key: string, value: string, ttl: number) => {
        cache.set(key, { value, ttl })
      }
    )
    mocks.delKv.mockImplementation(async (key: string) => {
      cache.delete(key)
    })
    mocks.smtpTransport.mockReturnValue({ name: 'test-smtp-transport' })
    mocks.createTransport.mockReturnValue({ sendMail: mocks.sendMail })
    mocks.sendMail.mockResolvedValue({ accepted: [oldEmail] })
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it.each(['password', '2FA'])(
    'changes email after a valid %s challenge and SMTP notice',
    async (challenge) => {
      user.enable_2fa = challenge === '2FA'
      const body = user.enable_2fa
        ? { email: newEmail, code: input.code, totp: '123456' }
        : input

      const response = await POST(request(body))

      expect(await response.json()).toEqual({})
      expect(mocks.fetch).not.toHaveBeenCalled()
      expect(mocks.smtpTransport).toHaveBeenCalledExactlyOnceWith({
        pool: { pool: true },
        host: 'otoame.moe',
        port: 587,
        secure: false,
        requireTLS: true,
        auth: { user: 'auth@otoame.moe', pass: 'test-smtp-password' }
      })
      expect(mocks.createTransport).toHaveBeenCalledExactlyOnceWith({
        name: 'test-smtp-transport'
      })
      expect(mocks.sendMail).toHaveBeenCalledOnce()
      const mail = mocks.sendMail.mock.calls[0][0]
      expect(mail).toMatchObject({
        from: '纸月花雨<auth@otoame.moe>',
        sender: 'auth@otoame.moe',
        to: oldEmail,
        subject: `${kunMoyuMoe.titleShort} - 邮箱变更提醒`
      })

      expect(mocks.setKv).toHaveBeenCalledOnce()
      const [revertKey, payload, ttl] = mocks.setKv.mock.calls[0]
      expect(revertKey).toMatch(/^email-change-revert:[0-9a-f-]{36}$/)
      const token = revertKey.slice('email-change-revert:'.length)
      const revertLink = `https://www.otoame.top/api/user/setting/email/revert?token=${token}`
      expect(JSON.parse(payload)).toEqual({
        uid: user.id,
        oldEmail,
        newEmail,
        createdAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/)
      })
      expect(ttl).toBe(86400)
      expect(cache.get(revertKey)).toEqual({ value: payload, ttl: 86400 })
      expect(mail.html).toContain('old&#39;notice@example.test')
      expect(mail.html).toContain('new&#39;notice@example.test')
      expect(mail.html).toContain(`href="${revertLink}"`)
      expect(mail.html).toContain('src="https://www.otoame.top/favicon.webp"')
      expect(mail.html).not.toContain('https://www.otoame.top//')
      expect(mail.text).toBe(
        `我们收到了将您的账户邮箱从 ${oldEmail} 更改为 ${newEmail} 的请求。如果不是您本人操作, 请在 24 小时内访问此链接撤销: ${revertLink}`
      )
      expect(mocks.verifyCode).toHaveBeenCalledExactlyOnceWith(
        newEmail,
        input.code
      )
      if (user.enable_2fa) {
        expect(mocks.validateTotp).toHaveBeenCalledExactlyOnceWith({
          passcode: '123456',
          secret: initialUser.two_factor_secret
        })
        expect(mocks.verifyPassword).not.toHaveBeenCalled()
      } else {
        expect(mocks.verifyPassword).toHaveBeenCalledExactlyOnceWith(
          input.currentPassword,
          initialUser.password
        )
        expect(mocks.validateTotp).not.toHaveBeenCalled()
      }
      expect(mocks.prisma.user.update).toHaveBeenCalledExactlyOnceWith({
        where: { id: user.id },
        data: { email: newEmail }
      })
      expect(user.email).toBe(newEmail)
      expect(mocks.delKv).toHaveBeenCalledExactlyOnceWith(newEmail)
      expect(cache.has(newEmail)).toBe(false)
      expect(mocks.setKv.mock.invocationCallOrder[0]).toBeLessThan(
        mocks.sendMail.mock.invocationCallOrder[0]
      )
      expect(mocks.sendMail.mock.invocationCallOrder[0]).toBeLessThan(
        mocks.prisma.user.update.mock.invocationCallOrder[0]
      )
    }
  )

  it('removes the revert token and keeps the old email when SMTP fails without exposing its error', async () => {
    mocks.sendMail.mockRejectedValueOnce(
      new Error('SMTP authentication failed: test-smtp-password')
    )

    const response = await POST(request())

    expect(await response.json()).toBe('发送旧邮箱安全通知失败, 请稍后重试')
    expect(mocks.sendMail).toHaveBeenCalledOnce()
    expect(mocks.fetch).not.toHaveBeenCalled()
    const [revertKey] = mocks.setKv.mock.calls[0]
    expect(mocks.delKv).toHaveBeenCalledExactlyOnceWith(revertKey)
    expect(cache.has(revertKey)).toBe(false)
    expect(cache.has(newEmail)).toBe(true)
    expect(mocks.prisma.user.update).not.toHaveBeenCalled()
    expect(user.email).toBe(oldEmail)
  })

  it('removes the revert token when the database update fails after the SMTP notice', async () => {
    mocks.prisma.user.update.mockRejectedValueOnce(
      new Error('database failure')
    )

    const response = await POST(request())

    expect(await response.json()).toBe('更新邮箱失败, 请稍后重试')
    expect(mocks.sendMail).toHaveBeenCalledOnce()
    expect(mocks.prisma.user.update).toHaveBeenCalledOnce()
    const [revertKey] = mocks.setKv.mock.calls[0]
    expect(mocks.delKv).toHaveBeenCalledExactlyOnceWith(revertKey)
    expect(cache.has(revertKey)).toBe(false)
    expect(cache.has(newEmail)).toBe(true)
    expect(user.email).toBe(oldEmail)
  })

  it('rejects a wrong password before creating a revert token or sending mail', async () => {
    mocks.verifyPassword.mockResolvedValueOnce(false)

    const response = await POST(request())

    expect(await response.json()).toBe('当前密码输入错误')
    expect(mocks.verifyCode).not.toHaveBeenCalled()
    expectNoEmailChange()
  })

  it('rejects an invalid new-email verification code before creating a revert token or sending mail', async () => {
    mocks.verifyCode.mockResolvedValueOnce(false)

    const response = await POST(request())

    expect(await response.json()).toBe('您的验证码无效, 请重新输入')
    expectNoEmailChange()
  })

  it('requires a logged-in user before querying the account or sending mail', async () => {
    mocks.auth.mockResolvedValueOnce(null)

    const response = await POST(request())

    expect(await response.json()).toBe('用户未登录')
    expect(mocks.prisma.user.findUnique).not.toHaveBeenCalled()
    expectNoEmailChange()
  })

  it('rejects an occupied new email before verifying challenges or sending mail', async () => {
    mocks.prisma.user.findUnique
      .mockResolvedValueOnce({ ...user })
      .mockResolvedValueOnce({ id: 2 })

    const response = await POST(request())

    expect(await response.json()).toBe('该邮箱已被使用')
    expect(mocks.verifyPassword).not.toHaveBeenCalled()
    expect(mocks.verifyCode).not.toHaveBeenCalled()
    expectNoEmailChange()
  })

  it('rejects a malformed new email before authentication or sending mail', async () => {
    const response = await POST(request({ ...input, email: 'invalid-email' }))

    expect(await response.json()).toContain('请输入合法的邮箱格式')
    expect(mocks.auth).not.toHaveBeenCalled()
    expectNoEmailChange()
  })

  it('returns a sanitized error directly from the notification helper when SMTP rejects', async () => {
    mocks.sendMail.mockRejectedValueOnce(new Error('test-smtp-password'))

    await expect(
      sendEmailChangeNotification(oldEmail, newEmail, 'test-token')
    ).resolves.toBe('发送旧邮箱安全通知失败, 请稍后重试')
  })

  it('escapes HTML email content and encodes the revert token while preserving plain text', async () => {
    const oldAddress = 'old<&"\'>@example.test'
    const newAddress = 'new<&"\'>@example.test'
    const token = 'test-token&next=unsafe/#'

    await expect(
      sendEmailChangeNotification(oldAddress, newAddress, token)
    ).resolves.toBeUndefined()

    const mail = mocks.sendMail.mock.calls[0][0]
    const revertLink = `https://www.otoame.top/api/user/setting/email/revert?token=${encodeURIComponent(token)}`
    expect(mail.to).toBe(oldAddress)
    expect(mail.html).toContain('old&lt;&amp;&quot;&#39;&gt;@example.test')
    expect(mail.html).toContain('new&lt;&amp;&quot;&#39;&gt;@example.test')
    expect(mail.html).toContain(`href="${revertLink}"`)
    expect(mail.html).not.toContain(oldAddress)
    expect(mail.html).not.toContain(newAddress)
    expect(mail.text).toContain(oldAddress)
    expect(mail.text).toContain(newAddress)
    expect(mail.text).toContain(revertLink)
  })
})
