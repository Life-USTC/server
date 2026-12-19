CREATE UNIQUE INDEX CONCURRENTLY "PublicationRevision_publicationId_id_key"
  ON public."PublicationRevision" ("publicationId", id);

-- The existing scalar FK handles ID updates and clears the pointer on delete.
-- Check ownership after those actions without cascading into Publication.id.
ALTER TABLE public."Publication"
  ADD CONSTRAINT "Publication_id_currentRevisionId_fkey"
  FOREIGN KEY (id, "currentRevisionId")
  REFERENCES public."PublicationRevision" ("publicationId", id)
  DEFERRABLE INITIALLY DEFERRED NOT VALID;

ALTER TABLE public."Publication"
  VALIDATE CONSTRAINT "Publication_id_currentRevisionId_fkey";
