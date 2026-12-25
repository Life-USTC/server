# Young organizer membership and existing follows

[Server #1577](https://github.com/Life-USTC/server/issues/1577) remains open. The school directory uses organization IDs. A follow still points to its original `YoungOrganizer.id`, even for a combined label or a label with no activities left. **Production inspection and follow conversion remain on hold.** The former one-off inventory did not establish an accepted production baseline.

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

## Check the scope of existing follows

Before converting any follow, compare all events linked to the original organizer ID with the union of directory results for its verified hosts. Include ended events and those missing from the latest source. Count follows that would gain events, lose events or both. Flag missing hosts, ambiguous names and overlapping memberships for review. Matching current event sets does not establish future intent.

## Source evidence and rollback

The [original Young business bundle](https://young.ustc.edu.cn/login/sc-wisdom-group-learning/static/js/chunk-04730e1f.f833b409.js) (5,849,215 bytes, SHA256 `6f80fb8904e7e699e40b46ec2d7fc7e70ddf96f2ca4026017b35ad6c99922253`) uses separate multiple-selection tree controls for sponsors and hosts. It joins each selected ID array separately as CSV. The [app bundle](https://young.ustc.edu.cn/login/sc-wisdom-group-learning/static/js/app.6a3a219d.js) (173,674 bytes, SHA256 `0f435c3bf273efa95aa0bedcd4299887ef2ee3b7f3cd77313d26f17fd0ab5f69`) resolves the tree loader through `jb` and `S` to GET `/sysdepart/sysDepart/queryTreeList`.

[Static #118](https://github.com/Life-USTC/static/issues/118) retains names for referenced IDs visible in the source session. This gives no guarantee of complete historical or tenant coverage. The [Bridge writer](https://github.com/Life-USTC/static-import-bridge/blob/main/internal/importer/young_organization_writes.go) prefers verified tree names. A consistent exact-ID organizing-unit observation can fill a gap. `YoungOrganization` records the name’s observation time and tree hash or source activity ID. Keep different IDs distinct when names coincide.

For accepted snapshots, [Bridge restores string-list children](https://github.com/Life-USTC/static-import-bridge/blob/main/internal/importer/young_children.go) by parent and position into raw JSON. The [role parser](https://github.com/Life-USTC/static-import-bridge/blob/main/internal/importer/young_mapping.go) preserves opaque array members, including embedded commas. It splits and trims CSV only. Missing child rows cannot establish an empty list. A complete role observation may reconcile its own edges. Incomplete evidence preserves prior links. The private `YoungEventOrganizationSource` observations and canonical members now cover all three roles. The legacy projection and saved arrays still come from the parent row. Never infer pairs by splitting names or zipping them to deduplicated IDs.

Equal event sets today cannot establish future intent. Before any conversion, retain the original targets, URLs, timestamps and an auditable mapping with unresolved and conflicting identities. Define how people choose new targets, how co-hosted events are deduplicated and which remaining reasons survive a partial unfollow. Verify direct subscriptions, discovery times, revisions, reminder keys and read history before and after rollback. Keep legacy readers and writers until that rehearsal succeeds. A schema rollback cannot undo delivered messages or reconstruct lost follows.
