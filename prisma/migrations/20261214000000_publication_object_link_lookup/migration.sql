-- Public downloads start with the object, while the existing indexes start with its revision.
CREATE INDEX CONCURRENTLY "PublicationObjectLink_objectId_idx" ON "PublicationObjectLink"("objectId");
