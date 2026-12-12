CREATE TABLE "YoungOrganization" (
    "sourceId" TEXT PRIMARY KEY CHECK (length("sourceId") > 0),
    "name" TEXT,
    "nameObservedAt" TIMESTAMP(3),
    "nameSourceSha256" TEXT,
    CONSTRAINT "YoungOrganization_name_evidence_check" CHECK (
        ("name" IS NULL AND "nameObservedAt" IS NULL AND "nameSourceSha256" IS NULL)
        OR ("name" IS NOT NULL AND length(btrim("name")) > 0 AND "nameObservedAt" IS NOT NULL
            AND "nameSourceSha256" IS NOT NULL AND "nameSourceSha256" ~ '^[0-9a-f]{64}$')
    )
);

CREATE TABLE "YoungEventOrganizationMember" (
    "eventId" INTEGER NOT NULL,
    "role" TEXT NOT NULL CHECK ("role" IN ('sponsor', 'organizer')),
    "organizationSourceId" TEXT NOT NULL,
    CONSTRAINT "YoungEventOrganizationMember_pkey" PRIMARY KEY ("eventId", "role", "organizationSourceId"),
    CONSTRAINT "YoungEventOrganizationMember_eventId_fkey" FOREIGN KEY ("eventId")
        REFERENCES "YoungEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "YoungEventOrganizationMember_organizationSourceId_fkey" FOREIGN KEY ("organizationSourceId")
        REFERENCES "YoungOrganization"("sourceId") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "YoungEventOrganizationMember_org_role_event_idx"
    ON "YoungEventOrganizationMember"("organizationSourceId", "role", "eventId");

-- The old event arrays were populated from source IDs. Retain historical
-- memberships as well as the verified role-local shadow observations.
WITH members AS (
    SELECT "eventId", "role", "sourceId" FROM "YoungEventOrganizationSource"
    UNION
    SELECT e.id, ids.role, ids."sourceId"
      FROM "YoungEvent" e
      CROSS JOIN LATERAL (
          SELECT 'organizer' AS role, unnest(e."upstreamOrganizerIds") AS "sourceId"
          UNION ALL
          SELECT 'sponsor' AS role, unnest(e."upstreamSponsorIds") AS "sourceId"
      ) ids
      WHERE length(ids."sourceId") > 0
      AND CASE jsonb_typeof(e."rawJson"->ids.role)
          WHEN 'string' THEN EXISTS (
              SELECT 1 FROM unnest(string_to_array(e."rawJson"->>ids.role, ',')) AS token(value)
              WHERE btrim(token.value) = ids."sourceId"
          )
          WHEN 'array' THEN (e."rawJson"->ids.role) ? ids."sourceId"
          ELSE false
      END
      AND NOT EXISTS (
          SELECT 1 FROM "YoungEventOrganizationSource" s
          WHERE s."eventId" = e.id AND s."role" = ids.role
      )
), identities AS (
    INSERT INTO "YoungOrganization" ("sourceId") SELECT DISTINCT "sourceId" FROM members
    RETURNING "sourceId"
)
INSERT INTO "YoungEventOrganizationMember" ("eventId", "role", "organizationSourceId")
SELECT m."eventId", m."role", i."sourceId"
FROM members m JOIN identities i ON i."sourceId" = m."sourceId";

REVOKE ALL ON "YoungOrganization", "YoungEventOrganizationMember" FROM PUBLIC;
DO $$
DECLARE runtime_role TEXT;
BEGIN
    FOREACH runtime_role IN ARRAY ARRAY[
        'life_ustc_runtime', 'life_ustc_auth_runtime', 'life_ustc_maintenance_runtime',
        'life_ustc_function_owner', 'life_ustc_importer'
    ] LOOP
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = runtime_role) THEN
            EXECUTE format(
                'REVOKE ALL ON "YoungOrganization", "YoungEventOrganizationMember" FROM %I',
                runtime_role
            );
        END IF;
    END LOOP;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'life_ustc_runtime') THEN
        GRANT SELECT ON "YoungOrganization", "YoungEventOrganizationMember" TO life_ustc_runtime;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'life_ustc_importer') THEN
        GRANT SELECT, INSERT, UPDATE ON "YoungOrganization" TO life_ustc_importer;
        GRANT SELECT, INSERT, DELETE ON "YoungEventOrganizationMember" TO life_ustc_importer;
    END IF;
END
$$;
