<script lang="ts">
import CollectionEmpty from "#lib/components/CollectionEmpty.svelte";
import MobileListCard from "#lib/components/MobileListCard.svelte";
import RecordCollection from "#lib/components/RecordCollection.svelte";
import TableControlsRow from "#lib/components/TableControlsRow.svelte";
import TableFieldFilter from "#lib/components/TableFieldFilter.svelte";
import TruncatedText from "#lib/components/TruncatedText.svelte";
import { Badge } from "#lib/components/ui/badge/index.js";
import * as Item from "#lib/components/ui/item/index.js";
import { adminUserTableFields } from "../lib/admin-user-table-filters";
import AdminEditAction from "./AdminEditAction.svelte";
import AdminUsersSearchCard from "./AdminUsersSearchCard.svelte";
import type {
  AdminUserFormatter,
  AdminUserRow,
  AdminUsersCommonCopy,
  AdminUsersCopy,
} from "./admin-user-types";

let {
  commonCopy,
  values,
  onchange,
  onapply,
  copy,
  displayName,
  formatDate,
  onSelect,
  suspensionLabel,
  users,
}: {
  commonCopy: AdminUsersCommonCopy;
  values: Record<string, string>;
  onchange: (patch: Record<string, string>) => void;
  onapply: (event: SubmitEvent) => void;
  copy: AdminUsersCopy & { noResults: string };
  displayName: AdminUserFormatter;
  formatDate: (value: Date | string | null | undefined) => string;
  onSelect: (user: AdminUserRow) => void;
  suspensionLabel: AdminUserFormatter;
  users: AdminUserRow[];
} = $props();
const fields = $derived(adminUserTableFields(copy));
</script>

{#snippet roleBadge(user: AdminUserRow)}
  <Badge variant={user.isAdmin ? "secondary" : "ghost"}>{user.isAdmin ? copy.adminRole : copy.userRole}</Badge>
{/snippet}

{#snippet suspension(user: AdminUserRow)}
  {#if user.activeSuspension}
    <div class="grid min-w-0 justify-items-start gap-1">
      <Badge class="w-fit" variant="destructive">{copy.suspendedStatus}</Badge>
      <TruncatedText class="text-muted-foreground text-xs" text={suspensionLabel(user)} />
    </div>
  {:else}
    <Badge class="w-fit" variant="ghost">{copy.clearStatus}</Badge>
  {/if}
{/snippet}

{#snippet column(index: number, view: "mobile" | "desktop" = "desktop")}
  {@const field = fields[index]}
  <TableFieldFilter
    label={field.label}
    fields={[field]}
    {values}
    {onchange}
    labels={commonCopy.tableFilters}
    idPrefix={`admin-users-${view}-${field.name}`}
    formId={`admin-user-search-${view}-form`}
  />
{/snippet}

<section class="grid min-w-0 gap-3">
  <RecordCollection
    rows={users}
    rowKey={(user) => user.id}
    label={copy.title}
    columns={7}
    tableClass="min-w-[56rem]"
  >
    {#snippet empty()}
      <CollectionEmpty variant="compact" description={copy.noResults} />
    {/snippet}
    {#snippet mobileHeader()}
      <AdminUsersSearchCard id="admin-user-search-mobile" {commonCopy} {copy} {values} {onchange} {onapply} />
      {#each fields as field, index (field.name)}
        {@render column(index, "mobile")}
      {/each}
    {/snippet}
    {#snippet card(user)}
      <MobileListCard>
        <Item.Content class="min-w-0">
          <Item.Title class="block line-clamp-none">{displayName(user)}</Item.Title>
          <Item.Description class="line-clamp-none wrap-anywhere">
            {user.username ? `@${user.username}` : copy.noUsername}
          </Item.Description>
        </Item.Content>
        <Item.Actions>
          <AdminEditAction layout="card" label={copy.editTitle} onclick={() => onSelect(user)} />
        </Item.Actions>
        <Item.Footer class="block min-w-0">
          <div class="record-meta wrap-anywhere">{user.email ?? copy.noVerifiedEmail}</div>
          <dl class="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs">
            <div>
              <dt class="text-muted-foreground">{copy.role}</dt>
              <dd>{@render roleBadge(user)}</dd>
            </div>
            <div class="min-w-0">
              <dt class="text-muted-foreground">{copy.suspension}</dt>
              <dd>{@render suspension(user)}</dd>
            </div>
            <div>
              <dt class="text-muted-foreground">{copy.createdAt}</dt>
              <dd class="tabular-nums">{formatDate(user.createdAt)}</dd>
            </div>
          </dl>
        </Item.Footer>
      </MobileListCard>
    {/snippet}
    {#snippet header()}
      <thead>
        <TableControlsRow colspan={7}>
          <AdminUsersSearchCard id="admin-user-search-desktop" {commonCopy} {copy} {values} {onchange} {onapply} />
        </TableControlsRow>
        <tr>
          <th scope="col" class="w-[22%]">{@render column(0)}</th>
          <th scope="col" class="w-[18%]">{@render column(1)}</th>
          <th scope="col" class="w-[25%]">{@render column(2)}</th>
          <th scope="col" class="w-[9%]">{@render column(3)}</th>
          <th scope="col" class="w-[14%]">{@render column(4)}</th>
          <th scope="col" class="w-[12%]">{@render column(5)}</th>
          <th scope="col" class="w-14 min-w-14">
            <span class="sr-only">{copy.editTitle}</span>
          </th>
        </tr>
      </thead>
    {/snippet}
    {#snippet cells(user)}
      {@const name = displayName(user)}
      {@const username = user.username ?? copy.noUsername}
      {@const email = user.email ?? copy.noVerifiedEmail}
      <td class="max-w-0">
        <span class="block max-w-full" title={name}>
          <TruncatedText class="font-medium" text={name} />
        </span>
      </td>
      <td class="max-w-0">
        <span class="block max-w-full truncate text-sm" title={username}>
          {username}
        </span>
      </td>
      <td class="max-w-0">
        <span class="block max-w-full" title={email}>
          <TruncatedText text={email} />
        </span>
      </td>
      <td class="text-left">
        {@render roleBadge(user)}
      </td>
      <td class="text-left">
        {@render suspension(user)}
      </td>
      <td class="whitespace-nowrap text-left tabular-nums text-muted-foreground">
        {formatDate(user.createdAt)}
      </td>
      <td class="w-14 min-w-14 text-left">
        <AdminEditAction layout="table" label={copy.editTitle} onclick={() => onSelect(user)} />
      </td>
    {/snippet}
  </RecordCollection>
</section>
