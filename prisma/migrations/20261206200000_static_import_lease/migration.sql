CREATE TABLE "StaticImportLease" (
    "id" INTEGER PRIMARY KEY CHECK ("id" = 1)
);

INSERT INTO "StaticImportLease" ("id") VALUES (1);

-- Keep old Bridge workers that acquire the advisory lock directly in the
-- same lock domain as new workers. The insert trigger runs before the
-- existing singleton makes Prisma createMany(skipDuplicates) a no-op.
CREATE FUNCTION public.acquire_static_import_lease() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
    IF NOT pg_try_advisory_xact_lock(hashtext('life-ustc'), hashtext('static-loader')) THEN
        RAISE EXCEPTION 'Another static import is already running' USING ERRCODE = '55P03';
    END IF;
    RETURN NEW;
END
$$;

CREATE TRIGGER static_import_lease_lock
BEFORE INSERT ON "StaticImportLease"
FOR EACH ROW EXECUTE FUNCTION public.acquire_static_import_lease();

REVOKE ALL ON TABLE "StaticImportLease" FROM PUBLIC;
REVOKE ALL ON FUNCTION public.acquire_static_import_lease() FROM PUBLIC;

DO $$
DECLARE runtime_role TEXT;
BEGIN
    FOREACH runtime_role IN ARRAY ARRAY[
        'life_ustc_runtime', 'life_ustc_auth_runtime',
        'life_ustc_maintenance_runtime', 'life_ustc_function_owner',
        'life_ustc_importer'
    ] LOOP
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = runtime_role) THEN
            EXECUTE format('REVOKE ALL ON TABLE "StaticImportLease" FROM %I', runtime_role);
        END IF;
    END LOOP;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'life_ustc_importer') THEN
        GRANT INSERT ("id") ON TABLE "StaticImportLease" TO life_ustc_importer;
    END IF;
END
$$;
