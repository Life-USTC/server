CREATE UNIQUE INDEX CONCURRENTLY "ScheduleGroup_sectionId_id_key"
  ON public."ScheduleGroup" ("sectionId", id);

-- The importer upserts groups before writing meetings in the same transaction.
-- Keep the existing ID-based cascades. Compare sections at commit.
ALTER TABLE public."Schedule"
  ADD CONSTRAINT "Schedule_sectionId_scheduleGroupId_fkey"
  FOREIGN KEY ("sectionId", "scheduleGroupId")
  REFERENCES public."ScheduleGroup" ("sectionId", id)
  DEFERRABLE INITIALLY DEFERRED NOT VALID;

ALTER TABLE public."Schedule"
  VALIDATE CONSTRAINT "Schedule_sectionId_scheduleGroupId_fkey";
