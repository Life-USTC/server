-- The covering index is already valid before this independent migration runs.
DROP INDEX CONCURRENTLY public."Publication_headlines_idx";
