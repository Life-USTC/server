-- Preserve the source identity, unique index and local Exam.id/ExamRoom links.
-- JSON clients consume numbers, so reject values that would round in transit.
ALTER TABLE "Exam"
  ALTER COLUMN "jwId" TYPE BIGINT,
  ADD CONSTRAINT "Exam_jwId_safe_integer" CHECK ("jwId" BETWEEN 1 AND 9007199254740991);
