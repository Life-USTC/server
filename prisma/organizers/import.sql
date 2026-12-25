-- From the repository root, use psql -X -f prisma/organizers/import.sql.
-- The default run validates and rolls back. Pass -v apply=true to persist.
\set ON_ERROR_STOP on
\if :{?apply}
\else
  \set apply false
\endif
BEGIN;
CREATE TEMP TABLE incoming (
  school_id text NOT NULL, school_name text NOT NULL,
  source_id text, source_name text, place_key text, place_name text, detail text,
  CHECK ((source_id IS NULL) <> (place_key IS NULL)),
  CHECK ((source_id IS NULL) = (source_name IS NULL)),
  CHECK ((place_key IS NULL) = (place_name IS NULL))
) ON COMMIT DROP;
\copy incoming FROM 'prisma/organizers/links.csv' WITH (FORMAT csv, HEADER MATCH)

-- Never replace an operator decision or attach data to a renamed identity.
CREATE TEMP VIEW eligible AS
SELECT i.* FROM incoming i
JOIN "YoungOrganization" o ON o."sourceId" = i.school_id AND o.name = i.school_name
LEFT JOIN "PublicationSource" s ON s.id = i.source_id
WHERE i.source_id IS NULL OR s.name = i.source_name;

INSERT INTO "YoungPublicationLink" ("sourceId", "organizationSourceId", evidence)
SELECT source_id, school_id, 'catalog-review' FROM eligible WHERE source_id IS NOT NULL
ON CONFLICT DO NOTHING;

INSERT INTO "CampusPlace" (key, name)
SELECT DISTINCT place_key, place_name FROM eligible WHERE place_key IS NOT NULL
ON CONFLICT DO NOTHING;

INSERT INTO "YoungOrganizationPlace" ("organizationSourceId", "placeKey", detail, evidence)
SELECT school_id, place_key, coalesce(detail, ''), 'catalog-review'
FROM eligible JOIN "CampusPlace" p ON p.key = place_key AND p.name = place_name
ON CONFLICT DO NOTHING;

-- Report unresolved rows, including conflicts with previous decisions.
SELECT * FROM incoming
EXCEPT
SELECT e.* FROM eligible e
JOIN "YoungPublicationLink" l ON l."sourceId" = e.source_id AND l."organizationSourceId" = e.school_id
EXCEPT
SELECT e.* FROM eligible e
JOIN "YoungOrganizationPlace" a ON a."organizationSourceId" = e.school_id
  AND a."placeKey" = e.place_key AND a.detail = coalesce(e.detail, '')
JOIN "CampusPlace" p ON p.key = e.place_key AND p.name = e.place_name;
\if :apply
  COMMIT;
\else
  ROLLBACK;
\endif
