# Young organizer membership and existing follows

[Server #1577](https://github.com/Life-USTC/server/issues/1577) remains open. The school directory uses organization IDs. A follow still points to its original `YoungOrganizer.id`, even for a combined label or a label with no activities left. **Production inspection and follow conversion remain on hold.** No import, migration or deployment runs the manual inspection.

## Why a directory entry and a follow can disagree

The [directory filter](../src/features/young/server/young-organization-query.ts) accepts a school ID in any of three roles. [Server #1810](https://github.com/Life-USTC/server/pull/1810) and [#1817](https://github.com/Life-USTC/server/pull/1817) introduced this shared membership and the public school filters.

| Source field     | School role              | Stored role       |
| ---------------- | ------------------------ | ----------------- |
| `businessDeptId` | Organizing unit (组织方) | `organizing_unit` |
| `sponsor`        | Sponsor (主办单位)       | `sponsor`         |
| `organizer`      | Host (承办单位)          | `organizer`       |

`YoungEventOrganizationMember` records distinct (integer event ID, role, school ID) links. An event can have multiple hosts and sponsors, and at most one organizing unit. When there is no organizing-unit member, the directory also checks the exact `YoungEvent.departmentId`. An event counts once even when several roles match.

The [legacy writer](https://github.com/Life-USTC/static-import-bridge/blob/main/internal/importer/young_writes.go) looks up the whole display label after NFKC normalization, whitespace collapse and lowercasing. It uses `organizer_dictText` with a `sponsor_dictText` fallback. The unique `YoungOrganizer.normalizedName` identifies this legacy projection. Names can contain commas and distinct school IDs can have the same name. Changes in spelling, order or available labels can leave a follow with a different set of activities or none at all.

The [digest query](../src/features/young/server/young-notification-service.ts) still joins the exact legacy `organizerId`. It groups by recipient and organizer for the previous Shanghai day, using first discovery strictly after the follow and excluding missing or already started activities. An activity whose start or eligible signup deadline would precede the next daily sweep may be announced individually on discovery and is omitted from the next digest. [The authenticated workflow](../tests/workflows/young-notifications.api.spec.ts) checks separate joint and single-organization digests, direct reminders, unfollowing and read history.

## Read the manual inventory

The [fixed operation](../.github/workflows/db-migrate-deploy.yml) requires separate authorization for the target and revision. Only a manual dispatch of `inspect-young-organizers` on `Life-USTC/server` at `main` selects it. The default `deploy` operation runs migrations. The earlier [failed upload](https://github.com/Life-USTC/server/actions/runs/43351135377) and [CLI completion fix](https://github.com/Life-USTC/server/pull/1594) provide no accepted production inventory.

- Verify the intended target independently. The existing `MIGRATOR_DATABASE_URL` profile must have complete reads of the five legacy relations, `YoungEventOrganizationMember` and `YoungOrganization` at the expected schema revision. The five-table fingerprint covers only the original relations. Compare it and the database and endpoint fingerprints out of band. Check the school tables against [the migrations](../prisma/migrations/) separately. Stop on missing evidence, privilege or row-policy errors. Do not grant extra access to application roles.
- The [CLI](../scripts/inspect-young-organizers.ts) accepts no arguments and verifies the [fixed SQL](../scripts/young-organizer-inventory.sql) checksum. One read-only, repeatable-read transaction uses a two-second lock timeout, a 30-second statement timeout and `row_security=off` to fail on policy-filtered reads. It ends in `ROLLBACK`. Reject missing, partial or stale artifacts.
- The job uploads `young-organizer-inventory-<run_id>-<run_attempt>` for seven days. Treat the aggregates as private. The file remains `life-young-organizer-inventory-report.json` in format version 1, with the same nine entries in `reports`. The new top-level `followScope` contains only decimal count strings. Older files without this key have **unknown** follow exposure.

### What the counts measure

Report 8 measures exposure to multiple saved upstream IDs on one event. It can miss separate events with different hosts and memberships restored from source arrays. `followScope` asks what would change if every legacy follow were replaced with the union of its hosts’ school directory results.

For each legacy target, start with **all** events carrying that exact scalar ID, including ended and source-missing history. Collect distinct canonical `organizer` IDs on those events. A sponsor, organizing unit, display name or saved array alone never creates a candidate. Compare the original event set with the full directory union for those IDs across all three roles and the department fallback. This measures catalog scope. Digest timing and recipient preferences are outside this model.

Each counter measures **follow rows**. Two people following one label contribute twice. A person following two labels also contributes twice. The conditions overlap.

| Field                       | Count a follow when                                                                                      |
| --------------------------- | -------------------------------------------------------------------------------------------------------- |
| `follows`                   | Always. Must equal `row_totals.organizer_follows`.                                                       |
| `no_linked_events`          | Its legacy target has no events. Keep the follow even if the current scope is empty.                     |
| `no_host_candidate`         | Events exist but none has a canonical host.                                                              |
| `multiple_host_candidates`  | At least two distinct host IDs occur across its events.                                                  |
| `unnamed_host`              | At least one candidate has no stored name.                                                               |
| `same_name_hosts`           | Another school ID in `YoungOrganization` has the same exact stored name as a candidate.                  |
| `overlapping_legacy_events` | At least one original event would match two or more candidate IDs. Repeated roles for one ID count once. |
| `would_gain_events`         | The replacement includes at least one extra event, even one with no legacy link.                         |
| `would_lose_events`         | At least one original event disappears, including every case with events and no host candidate.          |
| `would_gain_and_lose`       | Both changes occur. This is the intersection of the preceding counts.                                    |

For a local check on a [disposable database](test-runtime.md#local-setup), give two synthetic users follows of the same joint label and one of them a separate solo follow. Link a concert hosted by A and B and an unassigned rehearsal to the joint label. Link an audition hosted by A to the solo label. Leave the saved ID arrays empty. Report 8 sees zero candidate follows. All three follows would gain an event. Both joint follows would lose the rehearsal and match the concert twice before deduplication. Setting the rehearsal’s department to B removes both losses. Adding an explicit organizing unit C suppresses that fallback and restores both losses.

## Source evidence and rollback

The [original Young business bundle](https://young.ustc.edu.cn/login/sc-wisdom-group-learning/static/js/chunk-04730e1f.f833b409.js) (5,849,215 bytes, SHA256 `6f80fb8904e7e699e40b46ec2d7fc7e70ddf96f2ca4026017b35ad6c99922253`) uses separate multiple-selection tree controls for sponsors and hosts. It joins each selected ID array separately as CSV. The [app bundle](https://young.ustc.edu.cn/login/sc-wisdom-group-learning/static/js/app.6a3a219d.js) (173,674 bytes, SHA256 `0f435c3bf273efa95aa0bedcd4299887ef2ee3b7f3cd77313d26f17fd0ab5f69`) resolves the tree loader through `jb` and `S` to GET `/sysdepart/sysDepart/queryTreeList`.

[Static #118](https://github.com/Life-USTC/static/issues/118) retains names for referenced IDs visible in the source session. This gives no guarantee of complete historical or tenant coverage. The [Bridge writer](https://github.com/Life-USTC/static-import-bridge/blob/main/internal/importer/young_organization_writes.go) prefers verified tree names. A consistent exact-ID organizing-unit observation can fill a gap. `YoungOrganization` records the name’s observation time and tree hash or source activity ID. Keep different IDs distinct when names coincide.

For accepted snapshots, [Bridge restores string-list children](https://github.com/Life-USTC/static-import-bridge/blob/main/internal/importer/young_children.go) by parent and position into raw JSON. The [role parser](https://github.com/Life-USTC/static-import-bridge/blob/main/internal/importer/young_mapping.go) preserves opaque array members, including embedded commas. It splits and trims CSV only. Missing child rows cannot establish an empty list. A complete role observation may reconcile its own edges. Incomplete evidence preserves prior links. The private `YoungEventOrganizationSource` observations and canonical members now cover all three roles. The legacy projection and saved arrays still come from the parent row. Never infer pairs by splitting names or zipping them to deduplicated IDs.

Equal event sets today cannot establish future intent. Before any conversion, retain the original targets, URLs, timestamps and an auditable mapping with unresolved and conflicting identities. Define how people choose new targets, how co-hosted events are deduplicated and which remaining reasons survive a partial unfollow. Verify direct subscriptions, discovery times, revisions, reminder keys and read history before and after rollback. Keep legacy readers and writers until that rehearsal succeeds. A schema rollback cannot undo delivered messages or reconstruct lost follows.
