-- Run outside an explicit transaction: concurrent index operations are required.
-- Build and verify the lookup index before removing any unique object.
\set ON_ERROR_STOP on
DO $preflight$
DECLARE
  patch_table oid := to_regclass('public.patch');
  column_number smallint;
  item record;
BEGIN
  IF patch_table IS NULL OR (SELECT relkind FROM pg_class WHERE oid = patch_table) <> 'r' THEN
    RAISE EXCEPTION 'Missing required ordinary table public.patch';
  END IF;
  SELECT attnum INTO column_number FROM pg_attribute
  WHERE attrelid = patch_table AND attname = 'bangumi_id'
    AND attnum > 0 AND NOT attisdropped AND NOT attnotnull
    AND format_type(atttypid, atttypmod) = 'integer';
  IF column_number IS NULL THEN
    RAISE EXCEPTION 'public.patch.bangumi_id must be nullable integer';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_class WHERE relnamespace = 'public'::regnamespace
      AND relname IN ('patch_bangumi_id_key', 'patch_bangumi_id_idx') AND relkind <> 'i'
  ) THEN
    RAISE EXCEPTION 'A Bangumi index name exists but is not an index';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_index i ON i.indexrelid = c.oid
    WHERE c.relnamespace = 'public'::regnamespace AND c.relname = 'patch_bangumi_id_idx'
      AND pg_get_indexdef(i.indexrelid) <>
        'CREATE INDEX patch_bangumi_id_idx ON public.patch USING btree (bangumi_id)'
  ) THEN
    RAISE EXCEPTION 'Incompatible patch_bangumi_id_idx definition';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_index i ON i.indexrelid = c.oid
    WHERE c.relnamespace = 'public'::regnamespace AND c.relname = 'patch_bangumi_id_key'
      AND pg_get_indexdef(i.indexrelid) <>
        'CREATE UNIQUE INDEX patch_bangumi_id_key ON public.patch USING btree (bangumi_id)'
  ) THEN
    RAISE EXCEPTION 'Incompatible patch_bangumi_id_key definition';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE (conrelid = patch_table AND column_number = ANY(conkey)
      AND NOT (contype = 'u' AND conkey = ARRAY[column_number]::smallint[]))
      OR (confrelid = patch_table AND column_number = ANY(confkey))
  ) THEN
    RAISE EXCEPTION 'Unknown bangumi_id constraint or foreign-key dependency must be reviewed';
  END IF;
  FOR item IN
    SELECT c.relname, i.*, pg_get_indexdef(i.indexrelid) AS definition,
      EXISTS (SELECT 1 FROM pg_constraint WHERE conindid = i.indexrelid) AS owned
    FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
    WHERE i.indrelid = patch_table AND (
      column_number = ANY(i.indkey)
      OR EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = i.indexrelid
        AND d.refobjid = patch_table AND d.refobjsubid = column_number)
    )
  LOOP
    IF item.owned THEN
      IF NOT item.indisunique OR item.indnkeyatts <> 1 OR item.indnatts <> 1
        OR item.indkey[0] <> column_number OR item.indpred IS NOT NULL OR item.indexprs IS NOT NULL THEN
        RAISE EXCEPTION 'Incompatible constraint-owned Bangumi index';
      END IF;
    ELSIF item.relname = 'patch_bangumi_id_key' THEN
      IF item.definition <> 'CREATE UNIQUE INDEX patch_bangumi_id_key ON public.patch USING btree (bangumi_id)' THEN
        RAISE EXCEPTION 'Unknown standalone patch_bangumi_id_key definition';
      END IF;
    ELSIF item.relname = 'patch_bangumi_id_idx' THEN
      IF item.definition <> 'CREATE INDEX patch_bangumi_id_idx ON public.patch USING btree (bangumi_id)' THEN
        RAISE EXCEPTION 'Incompatible patch_bangumi_id_idx definition';
      END IF;
    ELSE
      RAISE EXCEPTION 'Unknown standalone bangumi_id index: %', item.relname;
    END IF;
  END LOOP;
  -- Named objects on another table must never be adopted or dropped.
  IF EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_index i ON i.indexrelid = c.oid
    WHERE c.relnamespace = 'public'::regnamespace
      AND c.relname IN ('patch_bangumi_id_key', 'patch_bangumi_id_idx')
      AND i.indrelid <> patch_table
  ) THEN
    RAISE EXCEPTION 'Bangumi index name belongs to another table';
  END IF;
END
$preflight$;

SELECT EXISTS (SELECT 1 FROM pg_class WHERE oid = to_regclass('public.patch_bangumi_id_idx')) AS exists,
       COALESCE((SELECT NOT indisready OR NOT indisvalid OR NOT indislive
                 FROM pg_index WHERE indexrelid = to_regclass('public.patch_bangumi_id_idx')), false) AS interrupted
\gset bangumi_lookup_
\if :bangumi_lookup_exists
  \if :bangumi_lookup_interrupted
    DROP INDEX CONCURRENTLY public.patch_bangumi_id_idx;
    CREATE INDEX CONCURRENTLY patch_bangumi_id_idx ON public.patch (bangumi_id);
  \endif
\else
  CREATE INDEX CONCURRENTLY patch_bangumi_id_idx ON public.patch (bangumi_id);
\endif

DO $lookup_ready$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_index i
    WHERE i.indexrelid = to_regclass('public.patch_bangumi_id_idx')
      AND i.indrelid = 'public.patch'::regclass
      AND i.indisready AND i.indisvalid AND i.indislive
      AND NOT i.indisunique AND NOT i.indisprimary
      AND i.indnkeyatts = 1 AND i.indnatts = 1
      AND i.indpred IS NULL AND i.indexprs IS NULL
      AND pg_get_indexdef(i.indexrelid) = 'CREATE INDEX patch_bangumi_id_idx ON public.patch USING btree (bangumi_id)'
  ) THEN
    RAISE EXCEPTION 'Bangumi lookup index is not ready; uniqueness was not changed';
  END IF;
END
$lookup_ready$;

SET lock_timeout = '5s';
DO $remove_constraints$
DECLARE
  constraint_name text;
BEGIN
  FOR constraint_name IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.patch'::regclass AND contype = 'u'
      AND conkey = ARRAY[(SELECT attnum FROM pg_attribute
        WHERE attrelid = 'public.patch'::regclass AND attname = 'bangumi_id')]::smallint[]
  LOOP
    EXECUTE format('ALTER TABLE public.patch DROP CONSTRAINT %I', constraint_name);
  END LOOP;
END
$remove_constraints$;
SELECT to_regclass('public.patch_bangumi_id_key') IS NOT NULL AS exists
\gset bangumi_unique_
\if :bangumi_unique_exists
  DROP INDEX CONCURRENTLY public.patch_bangumi_id_key;
\endif
RESET lock_timeout;

DO $postflight$
DECLARE
  column_number smallint;
BEGIN
  SELECT attnum INTO column_number FROM pg_attribute
  WHERE attrelid = 'public.patch'::regclass AND attname = 'bangumi_id';
  IF EXISTS (
    SELECT 1 FROM pg_index WHERE indrelid = 'public.patch'::regclass
      AND indisunique AND (column_number = ANY(indkey)
        OR EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = indexrelid
          AND d.refobjid = 'public.patch'::regclass AND d.refobjsubid = column_number))
  ) OR EXISTS (
    SELECT 1 FROM pg_constraint WHERE conrelid = 'public.patch'::regclass
      AND contype = 'u' AND column_number = ANY(conkey)
  ) THEN
    RAISE EXCEPTION 'bangumi_id index postflight failed: residual uniqueness';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_index i
    WHERE i.indexrelid = to_regclass('public.patch_bangumi_id_idx')
      AND i.indrelid = 'public.patch'::regclass
      AND i.indisready AND i.indisvalid AND i.indislive
      AND NOT i.indisunique AND NOT i.indisprimary
      AND i.indnkeyatts = 1 AND i.indnatts = 1
      AND i.indkey[0] = column_number AND i.indpred IS NULL AND i.indexprs IS NULL
      AND pg_get_indexdef(i.indexrelid) = 'CREATE INDEX patch_bangumi_id_idx ON public.patch USING btree (bangumi_id)'
  ) THEN
    RAISE EXCEPTION 'bangumi_id index postflight failed: invalid lookup index';
  END IF;
END
$postflight$;
\echo 'bangumi_id soft-duplicate sync OK'
