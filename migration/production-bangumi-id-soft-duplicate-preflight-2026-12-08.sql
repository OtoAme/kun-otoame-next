-- Read-only inventory. Run sync separately, outside a transaction block.
\set ON_ERROR_STOP on
BEGIN READ ONLY;
DO $preflight$
DECLARE
  patch_table oid := to_regclass('public.patch');
  column_number smallint;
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
END
$preflight$;

SELECT 'bangumi_id_column' AS check_type, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'patch' AND column_name = 'bangumi_id';

SELECT 'bangumi_id_constraint' AS check_type, conname, contype,
       pg_get_constraintdef(oid) AS definition
FROM pg_constraint
WHERE conrelid = 'public.patch'::regclass
  AND pg_get_constraintdef(oid) ILIKE '%bangumi_id%'
ORDER BY conname;

SELECT 'bangumi_id_index' AS check_type, c.relname, i.indisunique,
       i.indisready, i.indisvalid, i.indislive,
       pg_get_expr(i.indpred, i.indrelid) AS predicate,
       pg_get_expr(i.indexprs, i.indrelid) AS expression,
       pg_get_indexdef(i.indexrelid) AS definition
FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
WHERE i.indrelid = 'public.patch'::regclass
  AND pg_get_indexdef(i.indexrelid) ILIKE '%bangumi_id%'
ORDER BY c.relname;

SELECT 'bangumi_id_data' AS check_type, COUNT(*) AS patches,
       COUNT(bangumi_id) AS populated, COUNT(DISTINCT bangumi_id) AS distinct_ids
FROM public.patch;
SELECT 'duplicate_bangumi_id_preview' AS check_type, bangumi_id, COUNT(*) AS patch_count
FROM public.patch WHERE bangumi_id IS NOT NULL
GROUP BY bangumi_id HAVING COUNT(*) > 1 ORDER BY patch_count DESC, bangumi_id LIMIT 50;
COMMIT;
\echo 'bangumi_id soft-duplicate preflight OK'
