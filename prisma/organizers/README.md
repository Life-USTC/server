# School organizer links

Young supplies the school identities and event roles. Publications supply source
IDs and aliases. Web reads both directories at request time. An exact name or
alias of at least three characters can identify a single school organization.
University-level sources require review. Only organizations with a current
directory entry receive links. Legacy organizer IDs and follows are separate.

## Initial import

After migrating and loading the two catalogs, run from the server root with
a PostgreSQL 16 client and a trusted database owner connection. Use a separate
connection from the read-only application role.

```sh
psql -X "$MIGRATOR_DATABASE_URL" -f prisma/organizers/import.sql
psql -X "$MIGRATOR_DATABASE_URL" -v apply=true -f prisma/organizers/import.sql
```

The first run rolls back. Review any returned rows before applying. The second
run inserts matching rows only. Missing IDs, changed names and conflicting
assignments remain unresolved. Re-running preserves existing decisions.
Neither the Worker nor the migration reads this CSV.

## Maintenance

Treat the CSV as a reviewed bootstrap snapshot. Keep later corrections in the
database. One publication source has at most one reviewed owner. Set the
organization ID to NULL with evidence to suppress automatic matching. Deleting
the decision restores name matching. Multiple sources may share an owner.

CampusPlace.key identifies a map destination. Store a shared building once
and put the room or floor in YoungOrganizationPlace.detail. Only import
confirmed addresses. A meeting venue alone does not establish an address.
Remove obsolete assignments explicitly when an organization moves. Keep
review evidence internal.
