BEGIN;

-- Existing files may be empty. A new reservation must hold positive quota.
ALTER TABLE public."Upload"
  ADD CONSTRAINT "Upload_size_nonnegative" CHECK (size >= 0) NOT VALID;
ALTER TABLE public."UploadPending"
  ADD CONSTRAINT "UploadPending_size_positive" CHECK (size > 0) NOT VALID,
  ADD CONSTRAINT "UploadPending_transfer_lease" CHECK (
    phase NOT IN ('uploading', 'completing') OR "leaseExpiresAt" IS NOT NULL
  ) NOT VALID;

COMMIT;

-- Release the DDL locks before scanning existing rows.
ALTER TABLE public."Upload" VALIDATE CONSTRAINT "Upload_size_nonnegative";
ALTER TABLE public."UploadPending"
  VALIDATE CONSTRAINT "UploadPending_size_positive",
  VALIDATE CONSTRAINT "UploadPending_transfer_lease";
