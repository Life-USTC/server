-- Materialize the school's series key for existing rows and subsequent imports.
ALTER TABLE "YoungEvent"
  ADD COLUMN "seriesParentYoungId" TEXT GENERATED ALWAYS AS (
    CASE
      WHEN jsonb_typeof("rawJson"->'pid') IN ('string', 'number')
        AND btrim("rawJson"->>'pid') NOT IN ('', '0', '-1', "youngId")
      THEN btrim("rawJson"->>'pid')
      ELSE NULL
    END
  ) STORED;

CREATE INDEX "YoungEvent_seriesParentYoungId_startAt_youngId_idx"
ON "YoungEvent" ("seriesParentYoungId", "startAt", "youngId");
