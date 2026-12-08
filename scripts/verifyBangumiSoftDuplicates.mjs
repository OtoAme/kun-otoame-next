// Only this script's newly created, labelled loopback container is ever used.
// No dotenv, project database client, Redis or object-storage imports.
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { spawn, spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import {
  classifyPrismaDiff,
  isExpectedReleasedPatternIndex
} from './prismaProductionSchemaGuard.ts'

const token = randomBytes(10).toString('hex')
const name = `otoame-bangumi-${token}`
const password = randomBytes(24).toString('hex')
const database = `bangumi_${token}_e2e`
const label = `otoame.bangumi-acceptance=${token}`
let container = ''
let stage = 'create isolated container'
const run = (command, args, options = {}) => {
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
    ...options
  })
  if (result.status !== 0)
    throw new Error(
      `${stage}: command failed (exit ${result.status}): ${String(
        result.stderr ?? ''
      )
        .replaceAll(password, '<temporary password>')
        .slice(-1800)}`
    )
  return result.stdout.trim()
}
const psqlArgs = () => [
  'exec',
  '-i',
  container,
  'psql',
  '-X',
  '-q',
  '-v',
  'ON_ERROR_STOP=1',
  '-U',
  'postgres',
  '-d',
  database,
  '-At'
]
const sql = (input) => run('docker', psqlArgs(), { input })
const migration = (kind) =>
  readFileSync(
    new URL(
      `../migration/production-bangumi-id-soft-duplicate-${kind}-2026-12-08.sql`,
      import.meta.url
    ),
    'utf8'
  )
const expectSqlFailure = (input) =>
  assert.notEqual(
    spawnSync('docker', psqlArgs(), { input, encoding: 'utf8' }).status,
    0
  )
const fixture = (constraint) =>
  sql(`
  CREATE TABLE patch (id serial PRIMARY KEY, unique_id varchar(8) UNIQUE NOT NULL,
    bangumi_id integer ${constraint ? 'CONSTRAINT legacy_subject_unique UNIQUE' : ''},
    steam_id integer, vndb_id varchar(107), vndb_relation_id varchar(107) UNIQUE,
    dlsite_code varchar(107) UNIQUE, UNIQUE(vndb_id, vndb_relation_id),
    CONSTRAINT patch_vndb_relation_id_normalized CHECK(vndb_relation_id IS NULL OR vndb_relation_id = lower(btrim(vndb_relation_id))));
  ${constraint ? '' : 'CREATE UNIQUE INDEX patch_bangumi_id_key ON patch(bangumi_id);'}
  INSERT INTO patch(unique_id,bangumi_id) VALUES ('sample01', 1), ('sample02', 2);
`)

try {
  run('docker', ['image', 'inspect', '--format', '{{.Id}}', 'postgres:16'])
  container = run(
    'docker',
    [
      'run',
      '-d',
      '--pull',
      'never',
      '--name',
      name,
      '--label',
      label,
      '-p',
      '127.0.0.1::5432',
      '-e',
      'POSTGRES_PASSWORD',
      '-e',
      `POSTGRES_DB=${database}`,
      'postgres:16'
    ],
    {
      env: { ...process.env, POSTGRES_PASSWORD: password }
    }
  )
  assert.match(container, /^[a-f0-9]{64}$/)
  const identity = JSON.parse(
    run('docker', ['inspect', '--format', '{{json .Config.Labels}}', container])
  )
  assert.equal(identity['otoame.bangumi-acceptance'], token)
  const binding = run('docker', ['port', container, '5432/tcp'])
  assert.match(binding, /^127\.0\.0\.1:\d+$/)
  for (let attempt = 0; ; attempt++) {
    const ready = spawnSync('docker', psqlArgs(), {
      input: 'SELECT current_database()',
      encoding: 'utf8'
    })
    if (ready.status === 0) break
    if (attempt >= 80)
      throw new Error('isolated PostgreSQL did not become ready')
    await delay(250)
  }
  assert.equal(sql('SELECT current_database()'), database)
  stage = 'missing-table preflight'
  expectSqlFailure(migration('preflight'))
  console.log('PASS missing-table preflight refuses an uninitialized database')

  for (const constraint of [true, false]) {
    stage = constraint ? 'legacy constraint' : 'standalone unique index'
    fixture(constraint)
    assert.match(sql(migration('preflight')), /preflight OK/)
    assert.match(sql(migration('sync')), /sync OK/)
    assert.match(sql(migration('sync')), /sync OK/)
    sql("INSERT INTO patch(unique_id,bangumi_id) VALUES ('sample03',1)")
    assert.equal(sql('SELECT COUNT(*) FROM patch WHERE bangumi_id=1'), '2')
    console.log(
      `PASS ${stage}: nonempty migration, repeated execution, duplicate subject allowed`
    )
    sql('DROP TABLE patch')
  }

  stage = 'cancelled concurrent index recovery'
  fixture(false)
  const writer = spawn('docker', psqlArgs(), {
    stdio: ['pipe', 'ignore', 'ignore']
  })
  writer.stdin.end(
    "SET application_name='bangumi_writer'; BEGIN; UPDATE patch SET bangumi_id=bangumi_id WHERE id=1; SELECT pg_sleep(30); ROLLBACK;"
  )
  for (let attempt = 0; ; attempt++) {
    if (
      sql(
        "SELECT COUNT(*) FROM pg_stat_activity WHERE application_name='bangumi_writer' AND wait_event='PgSleep'"
      ) === '1'
    )
      break
    if (attempt > 100)
      throw new Error('writer did not reach the isolated test wait')
    await delay(50)
  }
  const builder = spawn('docker', psqlArgs(), {
    stdio: ['pipe', 'ignore', 'ignore']
  })
  const builderDone = new Promise((resolve) => builder.on('close', resolve))
  const writerDone = new Promise((resolve) => writer.on('close', resolve))
  builder.stdin.end(
    "SET application_name='bangumi_index_builder'; CREATE INDEX CONCURRENTLY patch_bangumi_id_idx ON patch(bangumi_id);"
  )
  for (let attempt = 0; ; attempt++) {
    if (
      sql(
        "SELECT COUNT(*) FROM pg_index WHERE indexrelid=to_regclass('public.patch_bangumi_id_idx') AND NOT indisvalid"
      ) === '1'
    )
      break
    if (attempt > 100)
      throw new Error('could not observe interrupted-index window')
    await delay(50)
  }
  sql(
    "SELECT pg_cancel_backend(pid) FROM pg_stat_activity WHERE application_name IN ('bangumi_writer','bangumi_index_builder')"
  )
  await Promise.all([builderDone, writerDone])
  assert.match(sql(migration('sync')), /sync OK/)
  assert.equal(
    sql(
      "SELECT indisready AND indisvalid AND indislive AND NOT indisunique FROM pg_index WHERE indexrelid='patch_bangumi_id_idx'::regclass"
    ),
    't'
  )
  console.log('PASS actual cancelled concurrent index is repaired')
  sql('DROP TABLE patch')

  stage = 'incompatible index and foreign-key prechecks'
  fixture(false)
  sql('CREATE INDEX patch_bangumi_id_idx ON patch(steam_id)')
  expectSqlFailure(migration('sync'))
  assert.equal(
    sql(
      "SELECT COUNT(*) FROM pg_index WHERE indexrelid='patch_bangumi_id_key'::regclass AND indisunique"
    ),
    '1'
  )
  sql(
    'DROP INDEX patch_bangumi_id_idx; CREATE TABLE dependency (subject integer REFERENCES patch(bangumi_id))'
  )
  expectSqlFailure(migration('sync'))
  sql(
    'DROP TABLE dependency; CREATE UNIQUE INDEX unknown_subject_expression ON patch((bangumi_id + 0))'
  )
  expectSqlFailure(migration('sync'))
  assert.equal(
    sql(
      "SELECT COUNT(*) FROM pg_index WHERE indexrelid='patch_bangumi_id_key'::regclass AND indisunique"
    ),
    '1'
  )
  sql('DROP INDEX unknown_subject_expression; DROP TABLE patch')
  console.log(
    'PASS incompatible object, foreign-key dependency and unknown expression index refuse migration before uniqueness changes'
  )

  stage = 'full Prisma schema and real constraints'
  const connection = `postgresql://postgres:${password}@${binding}/${database}`
  const isolatedEnv = {
    ...process.env,
    KUN_DATABASE_URL: connection,
    DOTENV_CONFIG_PATH: '/dev/null'
  }
  const schemaSql = run(
    'pnpm',
    [
      'prisma',
      'migrate',
      'diff',
      '--from-empty',
      '--to-schema',
      'prisma/schema',
      '--script'
    ],
    { env: isolatedEnv }
  )
  stage = 'install full Prisma schema'
  sql(schemaSql)
  // Exercise the migration from an empty table and then from the former unique shape.
  sql(
    'DROP INDEX patch_bangumi_id_idx; CREATE UNIQUE INDEX patch_bangumi_id_key ON patch(bangumi_id)'
  )
  assert.match(sql(migration('preflight')), /preflight OK/)
  sql(migration('sync'))
  stage = 'seed full schema constraint samples'
  sql(`INSERT INTO "user"(name,email,password,updated) VALUES ('acceptance','acceptance@example.invalid','synthetic',now());
    ALTER TABLE patch ADD CONSTRAINT patch_vndb_relation_id_normalized CHECK(vndb_relation_id IS NULL OR vndb_relation_id=lower(btrim(vndb_relation_id)));
    INSERT INTO patch(unique_id,name,user_id,updated,vndb_id,vndb_relation_id,bangumi_id,steam_id,type,language,engine,platform) VALUES
    ('verify01','One',1,now(),'v1',NULL,10,20,'{}','{}','{}','{}'),
    ('verify02','Two',1,now(),'v1',NULL,10,20,'{}','{}','{}','{}'),
    ('verify03','Three',1,now(),'v1','r1',10,20,'{}','{}','{}','{}'),
    ('verify04','Four',1,now(),'v1','r2',10,20,'{}','{}','{}','{}');`)
  expectSqlFailure(
    "UPDATE patch SET vndb_relation_id='r1' WHERE unique_id='verify04'"
  )
  expectSqlFailure(
    "UPDATE patch SET vndb_relation_id='R3' WHERE unique_id='verify04'"
  )
  assert.equal(
    sql('SELECT COUNT(*) FROM patch WHERE bangumi_id=10 AND steam_id=20'),
    '4'
  )
  console.log(
    'PASS shared v/NULL r, shared v/distinct r, shared Bangumi/Steam; duplicate r and uppercase r rejected'
  )
  const diff = spawnSync(
    'pnpm',
    [
      'prisma',
      'migrate',
      'diff',
      '--from-config-datasource',
      '--to-schema',
      'prisma/schema',
      '--script',
      '--exit-code'
    ],
    { env: isolatedEnv, encoding: 'utf8' }
  )
  const classification = classifyPrismaDiff({
    exitCode: diff.status,
    stdout: diff.stdout
  })
  assert.notEqual(classification, 'unexpected')
  if (classification === 'known-released-pattern-index') {
    const metadata = JSON.parse(
      sql(`SELECT json_build_object(
      'schema_name', n.nspname, 'table_name', t.relname, 'index_name', c.relname,
      'column_name', a.attname, 'access_method', am.amname, 'operator_class', op.opcname,
      'key_attribute_count', i.indnkeyatts, 'total_attribute_count', i.indnatts,
      'is_unique', i.indisunique, 'is_primary', i.indisprimary,
      'is_valid', i.indisvalid, 'is_ready', i.indisready, 'is_live', i.indislive,
      'has_no_predicate', i.indpred IS NULL, 'has_no_expression', i.indexprs IS NULL)
      FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid
      JOIN pg_class t ON t.oid=i.indrelid JOIN pg_namespace n ON n.oid=t.relnamespace
      JOIN pg_attribute a ON a.attrelid=t.oid AND a.attnum=i.indkey[0]
      JOIN pg_am am ON am.oid=c.relam JOIN pg_opclass op ON op.oid=i.indclass[0]
      WHERE c.oid='public.patch_released_idx'::regclass`)
    )
    assert.equal(isExpectedReleasedPatternIndex(metadata), true)
  }
  console.log(
    `PASS full schema alignment: ${classification} (external-ID drift zero)`
  )
} catch (error) {
  console.error(
    `FAIL ${stage}: ${error instanceof Error ? error.message : 'unknown error'}`
  )
  process.exitCode = 1
} finally {
  if (container) {
    const owned = run('docker', [
      'inspect',
      '--format',
      '{{index .Config.Labels "otoame.bangumi-acceptance"}}',
      container
    ])
    assert.equal(owned, token)
    run('docker', ['rm', '--force', '--volumes', container])
    console.log('CLEANUP isolated container and its volumes removed')
  }
}
