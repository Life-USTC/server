BEGIN;

ALTER TABLE "YoungEventOrganizationSource"
    DROP CONSTRAINT "YoungEventOrganizationSource_role_check",
    ADD CONSTRAINT "YoungEventOrganizationSource_role_check"
        CHECK (role IN ('sponsor', 'organizer', 'organizing_unit'));

ALTER TABLE "YoungEventOrganizationMember"
    DROP CONSTRAINT "YoungEventOrganizationMember_role_check",
    ADD CONSTRAINT "YoungEventOrganizationMember_role_check"
        CHECK (role IN ('sponsor', 'organizer', 'organizing_unit'));

CREATE UNIQUE INDEX "YoungEventOrganizationSource_one_organizing_unit"
    ON "YoungEventOrganizationSource" ("eventId") WHERE role = 'organizing_unit';
CREATE UNIQUE INDEX "YoungEventOrganizationMember_one_organizing_unit"
    ON "YoungEventOrganizationMember" ("eventId") WHERE role = 'organizing_unit';

-- Preserve compatibility with older importers. A tree digest takes precedence
-- if a tree observation replaces an activity-sourced name during deployment.
ALTER TABLE "YoungOrganization"
    ADD COLUMN "nameSourceYoungId" TEXT CHECK (length("nameSourceYoungId") > 0),
    DROP CONSTRAINT "YoungOrganization_name_evidence_check",
    ADD CONSTRAINT "YoungOrganization_name_evidence_check" CHECK (
        (name IS NULL AND "nameObservedAt" IS NULL AND "nameSourceSha256" IS NULL AND "nameSourceYoungId" IS NULL)
        OR (name IS NOT NULL AND length(btrim(name)) > 0 AND "nameObservedAt" IS NOT NULL
            AND (("nameSourceSha256" IS NOT NULL AND "nameSourceSha256" ~ '^[0-9a-f]{64}$')
                OR ("nameSourceSha256" IS NULL AND "nameSourceYoungId" IS NOT NULL)))
    );

INSERT INTO "YoungOrganization" ("sourceId")
SELECT DISTINCT btrim("departmentId") FROM "YoungEvent" WHERE btrim("departmentId") <> ''
ON CONFLICT DO NOTHING;

INSERT INTO "YoungEventOrganizationSource" ("eventId", role, "sourceId", "sourceObservedAt")
SELECT id, 'organizing_unit', btrim("departmentId"), COALESCE("lastSeenAt", "createdAt")
FROM "YoungEvent" WHERE btrim("departmentId") <> ''
ON CONFLICT DO NOTHING;

INSERT INTO "YoungEventOrganizationMember" ("eventId", role, "organizationSourceId")
SELECT "eventId", role, "sourceId" FROM "YoungEventOrganizationSource"
WHERE role = 'organizing_unit'
ON CONFLICT DO NOTHING;

WITH names AS (
    SELECT DISTINCT ON (btrim("departmentId")) btrim("departmentId") AS "sourceId",
           btrim(department) AS name, "youngId", COALESCE("lastSeenAt", "createdAt") AS observed
    FROM "YoungEvent"
    WHERE btrim("departmentId") <> '' AND btrim(department) <> ''
      AND btrim("rawJson"->>'businessDeptId') = btrim("departmentId")
      AND btrim(COALESCE("rawJson"->>'businessDeptName', "rawJson"->>'bussinessDeptName')) = btrim(department)
    ORDER BY btrim("departmentId"), COALESCE("lastSeenAt", "createdAt") DESC, "youngId"
)
UPDATE "YoungOrganization" o
SET name = names.name, "nameObservedAt" = names.observed, "nameSourceYoungId" = names."youngId"
FROM names WHERE o."sourceId" = names."sourceId" AND o.name IS NULL;

COMMIT;
