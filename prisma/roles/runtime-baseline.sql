\set ON_ERROR_STOP on
\set QUIET on

-- Without repair_database this reads only the system catalogs. Obtain expected
-- from a separate, freshly provisioned database at the same schema revision.
\if :{?repair_database}
  \if :{?expected}
  \else
    DO $$ BEGIN RAISE EXCEPTION 'Repair requires a reference baseline'; END $$;
  \endif
  BEGIN;
  SELECT current_user = session_user AND session_user = :'repair_as' AS correct_login \gset
  \if :correct_login
  \else
    DO $$ BEGIN RAISE EXCEPTION 'Wrong repair login'; END $$;
  \endif
\else
  BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
\endif
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '15s';
SET LOCAL search_path = pg_catalog;

-- Direct grants are comparable only for isolated, unprivileged roles. Never
-- change memberships, login settings or migration owners in the repair path.
WITH managed AS (
  SELECT * FROM pg_roles
  WHERE rolname IN ('life_ustc_runtime', 'life_ustc_auth_runtime',
    'life_ustc_maintenance_runtime', 'life_ustc_function_owner', 'life_ustc_importer')
)
SELECT count(*) = 5 AND bool_and(
    NOT (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication)
    AND (rolname <> 'life_ustc_function_owner' OR NOT rolcanlogin)
    AND NOT EXISTS (SELECT FROM pg_auth_members WHERE member = m.oid OR roleid = m.oid)
    AND NOT EXISTS (SELECT FROM pg_database WHERE datname = current_database() AND datdba = m.oid)
    AND NOT EXISTS (SELECT FROM pg_namespace WHERE nspname = 'public' AND nspowner = m.oid)
    AND NOT EXISTS (SELECT FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relowner = m.oid)
  ) AS isolated, array_agg(rolname)::text AS managed_roles
FROM managed m
\gset
\if :isolated
\else
  DO $$ BEGIN RAISE EXCEPTION 'Check runtime role provisioning and ownership'; END $$;
\endif

\if :{?repair_database}
  SET LOCAL search_path = pg_catalog, public;
  \set runtime_objects_only on
  \set database_name :repair_database
  \ir production-runtime-bootstrap.sql
  SET LOCAL search_path = pg_catalog;
\endif

-- Compare grants by name, never by OID, grantor or ACL array position.
WITH relations AS (
  SELECT * FROM pg_class WHERE relnamespace = 'public'::regnamespace
    AND relkind IN ('r', 'p', 'v', 'm', 'f', 'S')
), routines AS (
  SELECT oid::regprocedure::text AS signature, proacl, proowner, prosecdef
  FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND prokind IN ('f','p')
), objects(kind, object_name, acl) AS (
  SELECT 'database', 'current', coalesce(datacl, acldefault('d', datdba))
  FROM pg_database WHERE datname = current_database()
  UNION ALL SELECT 'schema', 'public', coalesce(nspacl, acldefault('n', nspowner))
  FROM pg_namespace WHERE nspname = 'public'
  UNION ALL SELECT CASE WHEN relkind = 'S' THEN 'sequence' ELSE 'table' END,
    relname::text, relacl FROM relations
  UNION ALL SELECT 'column', format('%I.%I', c.relname, a.attname), a.attacl
  FROM relations c JOIN pg_attribute a ON a.attrelid = c.oid
  WHERE a.attnum > 0 AND NOT a.attisdropped
  UNION ALL SELECT 'function', signature, coalesce(proacl, acldefault('f', proowner))
  FROM routines
), entries(kind, item) AS (
  SELECT kind, jsonb_build_array(object_name, coalesce(r.rolname, 'PUBLIC'), a.privilege_type, a.is_grantable)
  FROM objects CROSS JOIN LATERAL aclexplode(acl) a LEFT JOIN pg_roles r ON r.oid = a.grantee
  WHERE a.grantee = 0 OR r.rolname = ANY(:'managed_roles'::name[])
  UNION ALL SELECT 'rls', jsonb_build_array(relname, relrowsecurity, relforcerowsecurity)
  FROM relations WHERE relrowsecurity OR relforcerowsecurity
  UNION ALL SELECT 'policy', jsonb_build_array(tablename, policyname, permissive, cmd,
    ARRAY(SELECT r FROM unnest(roles) r ORDER BY r COLLATE "C"), qual, with_check)
  FROM pg_policies WHERE schemaname = 'public'
  UNION ALL SELECT 'definer', jsonb_build_array(signature, pg_get_userbyid(proowner))
  FROM routines WHERE prosecdef
), fingerprints AS (
  SELECT kind, encode(sha256(convert_to(
    string_agg(item::text, E'\n' ORDER BY item::text COLLATE "C"), 'UTF8')), 'hex') AS digest
  FROM entries GROUP BY kind
)
SELECT jsonb_object_agg(kind, digest) AS baseline
FROM fingerprints
\gset

\if :{?expected}
  SELECT :'baseline'::jsonb = :'expected'::jsonb AS matches,
         coalesce(string_agg(key, ', ' ORDER BY key), '') AS differences
  FROM jsonb_each_text(:'expected'::jsonb) e
  FULL JOIN jsonb_each_text(:'baseline'::jsonb) b USING (key)
  WHERE e.value IS DISTINCT FROM b.value
  \gset
  \if :matches
  \else
    \echo Runtime baseline mismatch in :differences
    DO $$ BEGIN RAISE EXCEPTION 'Runtime baseline check failed'; END $$;
  \endif
\else
  \echo :baseline
\endif
COMMIT;
