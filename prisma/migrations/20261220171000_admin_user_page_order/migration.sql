-- A backward scan matches the stable newest-first admin user page.
CREATE INDEX CONCURRENTLY "User_createdAt_id_idx" ON "User" ("createdAt", "id");
