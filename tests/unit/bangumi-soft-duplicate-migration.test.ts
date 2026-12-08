import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { classifyPrismaDiff } from '~/scripts/prismaProductionSchemaGuard'
const read = (name: string) =>
  readFileSync(new URL(`../../${name}`, import.meta.url), 'utf8')
describe('reviewed Bangumi soft duplicate migration', () => {
  it('replaces only Bangumi uniqueness, preserves lookup indexes and checks interrupted states', () => {
    const pre = read(
      'migration/production-bangumi-id-soft-duplicate-preflight-2026-12-08.sql'
    )
    const sync = read(
      'migration/production-bangumi-id-soft-duplicate-sync-2026-12-08.sql'
    )
    expect(pre).toContain('BEGIN READ ONLY')
    expect(pre).not.toMatch(/\b(?:ALTER|CREATE|DROP|UPDATE|INSERT|DELETE)\s/i)
    for (const field of [
      'indisready',
      'indisvalid',
      'indislive',
      'indpred',
      'indexprs'
    ])
      expect(sync).toContain(field)
    expect(sync.indexOf('CREATE INDEX CONCURRENTLY')).toBeLessThan(
      sync.indexOf('ALTER TABLE public.patch DROP CONSTRAINT')
    )
    expect(sync).toContain("SET lock_timeout = '5s'")
    expect(sync).not.toMatch(/CASCADE|CREATE INDEX CONCURRENTLY IF NOT EXISTS/)
    expect(sync).toContain('foreign-key dependency')
    expect(sync).toContain('residual uniqueness')
    const schema = read('prisma/schema/patch.prisma')
    expect(schema).toMatch(/bangumi_id\s+Int\?\s*\n/)
    expect(schema).toContain('@@index([bangumi_id])')
    expect(schema).toMatch(/vndb_relation_id\s+String\?\s+@unique/)
    expect(schema).toContain('@@unique([vndb_id, vndb_relation_id])')
    expect(schema).toMatch(/dlsite_code\s+String\?\s+@unique/)
  })
  it('keeps external ID drift rejected by the production guard', () => {
    expect(
      classifyPrismaDiff({
        exitCode: 2,
        stdout: 'DROP INDEX patch_bangumi_id_key;'
      })
    ).toBe('unexpected')
  })
})
