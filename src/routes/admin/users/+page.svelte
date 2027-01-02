<script lang="ts">
import EndlessScroll from "#lib/components/EndlessScroll.svelte";
import PageHeader from "#lib/components/PageHeader.svelte";
import { Badge } from "#lib/components/ui/badge/index.js";
import AdminUserDialog from "@/features/admin/components/AdminUserDialog.svelte";
import AdminUsersTableCard from "@/features/admin/components/AdminUsersTableCard.svelte";
import AdminWorkspace from "@/features/admin/components/AdminWorkspace.svelte";
import type { AdminUserRow } from "@/features/admin/components/admin-user-types";
import { SUSPENSION_DURATION_OPTIONS } from "@/features/admin/constants";
import {
  adminUserDisplayName,
  adminUserSuspensionLabel,
} from "@/features/admin/lib/admin-users-display";
import { createEndlessList } from "@/lib/navigation/endless-list.svelte";
import { createFilterDraft } from "@/lib/navigation/filter-draft.svelte";
import { tableFilterPageHref } from "@/lib/table-filter-query";
import { createCampusTimestampFormatter } from "@/lib/time/shanghai-format";
import type { PageData } from "./$types";

let { data }: { data: PageData } = $props();
const feed = createEndlessList<PageData, AdminUserRow>({
  source: () => data,
  select: (value) => ({ items: value.users, ...value.pagination }),
  key: (row) => row.id,
  pageHref: (next) => tableFilterPageHref("/admin/users", data.filters, next),
});

let selectedUser = $state<AdminUserRow | null>(null);
const copy = $derived(data.copy.adminUsers);
const commonCopy = $derived(data.copy.common);
const moderationCopy = $derived(data.copy.moderation);
const formatDate = $derived(createCampusTimestampFormatter(data.locale));
const suspendDurationOptions = $derived(
  SUSPENSION_DURATION_OPTIONS.map((option) => ({
    value: option.value,
    label: moderationCopy[option.labelKey],
  })),
);

function suspensionLabel(user: AdminUserRow) {
  return adminUserSuspensionLabel(user, copy, moderationCopy, formatDate);
}

function replaceUser(user: AdminUserRow) {
  selectedUser = user;
  feed.updateItem(user);
}

const draft = createFilterDraft(() => data.filters);
</script>

<svelte:head><title>{copy.title} - Life@USTC</title></svelte:head>

<AdminWorkspace>
  {#snippet header()}
    <PageHeader title={copy.title} description={copy.subtitle}>
      {#snippet meta()}
        <div class="flex items-center gap-2 text-sm">
          <span class="text-muted-foreground">{copy.currentFilter}</span>
          <Badge variant="secondary">{data.filters.search || copy.allUsers}</Badge>
        </div>
      {/snippet}
    </PageHeader>
  {/snippet}
  <form id="admin-users-filters" method="get" action="/admin/users" use:draft.autoSubmit onsubmit={draft.submit} data-sveltekit-reset="false" data-sveltekit-replacestate>
    {#each Object.entries(draft.values) as [name, value] (name)}
      {#if value}<input type="hidden" {name} {value} />{/if}
    {/each}
  </form>
  <AdminUsersTableCard
    {commonCopy}
    values={draft.values}
    onchange={draft.update}
    {copy}
    displayName={adminUserDisplayName}
    {formatDate}
    onSelect={(user) => { selectedUser = user; }}
    {suspensionLabel}
    users={feed.items}
  />

  <EndlessScroll state={feed} labels={commonCopy.endlessScroll} />
</AdminWorkspace>

{#if selectedUser}
  <AdminUserDialog
    close={() => { selectedUser = null; }}
    {copy}
    labels={data.copy.confirmation}
    {moderationCopy}
    {replaceUser}
    {selectedUser}
    {suspendDurationOptions}
    {suspensionLabel}
  />
{/if}
