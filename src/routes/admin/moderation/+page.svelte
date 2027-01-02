<script lang="ts">
import { toast } from "@ui-sdk/svelte/toast";
import { toStore } from "svelte/store";
import ConfirmationDialog from "#lib/components/ConfirmationDialog.svelte";
import SearchField from "#lib/components/SearchField.svelte";
import TableFieldFilter from "#lib/components/TableFieldFilter.svelte";
import AdminModerationCommentDialog from "@/features/admin/components/AdminModerationCommentDialog.svelte";
import AdminModerationComments from "@/features/admin/components/AdminModerationComments.svelte";
import AdminModerationDescriptionDialog from "@/features/admin/components/AdminModerationDescriptionDialog.svelte";
import AdminModerationDescriptions from "@/features/admin/components/AdminModerationDescriptions.svelte";
import AdminModerationFilters from "@/features/admin/components/AdminModerationFilters.svelte";
import AdminModerationHeader from "@/features/admin/components/AdminModerationHeader.svelte";
import AdminModerationHomeworks from "@/features/admin/components/AdminModerationHomeworks.svelte";
import AdminModerationStatusAlerts from "@/features/admin/components/AdminModerationStatusAlerts.svelte";
import AdminModerationSuspensions from "@/features/admin/components/AdminModerationSuspensions.svelte";
import AdminWorkspace from "@/features/admin/components/AdminWorkspace.svelte";
import type { AdminModerationComment } from "@/features/admin/components/admin-moderation-comment-types";
import type { AdminModerationDescription } from "@/features/admin/components/admin-moderation-description-types";
import type {
  AdminModerationFilterKind,
  AdminModerationHomework,
  AdminModerationTab,
} from "@/features/admin/components/admin-moderation-page-types";
import { createPendingEnhancedAction } from "@/features/admin/lib/admin-enhanced-action";
import { moderationTableFields } from "@/features/admin/lib/admin-moderation-table-fields";
import {
  moderationCommentAuthorLabel,
  moderationDescriptionEditedAt,
  moderationDescriptionTargetHref,
  moderationStatusLabel,
  moderationTargetHref,
  moderationTargetLabel,
} from "@/features/admin/lib/moderation-display";
import { createModerationPageActions } from "@/features/admin/lib/moderation-page-actions";
import {
  buildCommentStatusOptions,
  buildSuspensionDurationOptions,
} from "@/features/admin/lib/moderation-page-options";
import { createFilterDraft } from "@/lib/navigation/filter-draft.svelte";
import { createCampusTimestampFormatter } from "@/lib/time/shanghai-format";
import { formatMessage } from "@/shared/lib/format-message";
import { invalidateAll } from "$app/navigation";

import type { ActionData, PageData } from "./$types";

export let data: PageData;
export let form: ActionData;

let _commentStatus: "active" | "softbanned" | "deleted" = "active";
let _customExpiresAt = "";
let _descriptionDraft = "";
let _dialogMessage = "";
let _dialogMessageVariant: "default" | "destructive" = "default";
let _isRefreshingQueue = false;
let _isSavingComment = false;
let _isSuspendingUser = false;
let _moderationNote = "";
let _pendingDeleteHomework: AdminModerationHomework | null = null;
let savingDescription = false;
let _refreshError = "";
let _selectedComment: AdminModerationComment | null = null;
let _selectedDescription: AdminModerationDescription | null = null;
let _suspensionDuration = "7d";
let _suspensionReason = "";

$: _copy = data.copy.moderation;
$: _formatDate = createCampusTimestampFormatter(data.locale);
$: _commentStatusOptions = buildCommentStatusOptions(_copy);
$: suspensionDurationOptions = buildSuspensionDurationOptions(_copy);

const filters = createFilterDraft(() =>
  Object.fromEntries(
    Object.entries(data.filters).map(([key, value]) => [
      key,
      value === "all" ? "" : value,
    ]),
  ),
);
$: common = data.copy.common;
$: filterFields = moderationTableFields(data.tab, _copy, common.tableFilters);
const draft = toStore(() => filters.values);
const change = filters.update;

function _closeCommentDialog() {
  _selectedComment = null;
}

function _openDescriptionDialog(description: AdminModerationDescription) {
  _selectedDescription = description;
  _descriptionDraft = description.content ?? "";
}

function _closeDescriptionDialog() {
  _selectedDescription = null;
  _descriptionDraft = "";
}

const {
  openCommentDialog: _openCommentDialog,
  refreshQueue: _refreshQueue,
  saveCommentModeration: _saveCommentModeration,
  suspendCommentAuthor: _suspendCommentAuthor,
} = createModerationPageActions<AdminModerationComment>({
  closeCommentDialog: _closeCommentDialog,
  formatDate: (value) => _formatDate(value),
  getCommentStatus: () => _commentStatus,
  getCopy: () => _copy,
  getCustomExpiresAt: () => _customExpiresAt,
  getModerationNote: () => _moderationNote,
  getSelectedComment: () => _selectedComment,
  getSuspensionDuration: () => _suspensionDuration,
  getSuspensionReason: () => _suspensionReason,
  invalidateAll,
  onSuccess: (action) => {
    toast.success(
      action === "comment" ? _copy.commentUpdateSuccess : _copy.suspendSuccess,
    );
    _dialogMessage = "";
  },
  setCommentStatus: (value) => {
    _commentStatus = value;
  },
  setCustomExpiresAt: (value) => {
    _customExpiresAt = value;
  },
  setDialogMessage: (value) => {
    _dialogMessage = value;
  },
  setDialogMessageVariant: (value) => {
    _dialogMessageVariant = value;
  },
  setIsRefreshingQueue: (value) => {
    _isRefreshingQueue = value;
  },
  setIsSavingComment: (value) => {
    _isSavingComment = value;
  },
  setIsSuspendingUser: (value) => {
    _isSuspendingUser = value;
  },
  setModerationNote: (value) => {
    _moderationNote = value;
  },
  setRefreshError: (value) => {
    _refreshError = value;
  },
  setSelectedComment: (value) => {
    _selectedComment = value;
  },
  setSuspensionDuration: (value) => {
    _suspensionDuration = value;
  },
  setSuspensionReason: (value) => {
    _suspensionReason = value;
  },
});

const enhanceDescription = createPendingEnhancedAction({
  setPendingAction: (action) => {
    savingDescription = Boolean(action);
  },
});
</script>

<svelte:head><title>{_copy[`${data.tab}Tab`]} - Life@USTC</title></svelte:head>

{#snippet filterControls(kind: AdminModerationFilterKind, viewport: "mobile" | "desktop")}
  <AdminModerationFilters
    fields={filterFields.fields[kind] ?? []}
    filters={$draft}
    onchange={change}
    labels={common.tableFilters}
    {kind}
    {viewport}
  />
{/snippet}

<AdminWorkspace>
  {#snippet header()}
    <AdminModerationHeader
      title={_copy[`${data.tab}Tab`]}
      copy={_copy}
      isRefreshing={_isRefreshingQueue}
      refreshQueue={_refreshQueue}
    />
  {/snippet}
  {#snippet feedback()}
    <AdminModerationStatusAlerts {form} refreshError={_refreshError} />
  {/snippet}
  <form id="moderation-filters" data-slot="collection-header" method="get" action="/admin/moderation" use:filters.autoSubmit onsubmit={filters.submit} data-sveltekit-reset="false" data-sveltekit-replacestate class="flex min-w-0 flex-wrap items-center gap-2">
    <div class="w-full min-w-0 sm:w-auto sm:flex-1">
      <SearchField id="moderation-search" label={data.tab === "comments" ? _copy.searchPlaceholder : _copy.searchAllPlaceholder} placeholder={data.tab === "comments" ? _copy.searchPlaceholder : _copy.searchAllPlaceholder} bind:value={() => $draft.search ?? "", (value) => change({search: value})} />
    </div>
    {#if filterFields.extras.length}<TableFieldFilter label={common.taskFilters.more} fields={filterFields.extras} values={$draft} onchange={change} labels={common.tableFilters} idPrefix="moderation-extra" formId="moderation-filters" />{/if}
    <input type="hidden" name="tab" value={data.tab} />
    {#each Object.entries($draft) as [name, value] (name)}
      {#if value && name !== "tab" && !["status","descriptionContent","descriptionTarget"].includes(name)}<input type="hidden" {name} {value} />{/if}
    {/each}
    {#each ["status","descriptionContent","descriptionTarget"] as name (name)}
      <input type="hidden" {name} value={$draft[name] || "all"} />
    {/each}
  </form>
  {#if data.tab === "descriptions"}
    <AdminModerationDescriptions
      {filterControls}
      copy={_copy}
      descriptions={data.descriptions}
      descriptionTargetHref={moderationDescriptionTargetHref}
      formatDate={_formatDate}
      onManage={_openDescriptionDialog}
      targetLabel={(item) => moderationTargetLabel(item, _copy)}
    />
  {:else if data.tab === "homeworks"}
    <AdminModerationHomeworks
      {filterControls}
      copy={_copy}
      formatDate={_formatDate}
      homeworks={data.homeworks}
      onDelete={(homework) => { _pendingDeleteHomework = homework; }}
    />
  {:else if data.tab === "suspensions"}
    <AdminModerationSuspensions
      {filterControls}
      copy={_copy}
      labels={data.copy.confirmation}
      formatDate={_formatDate}
      suspensions={data.suspensions}
    />
  {:else}
    <AdminModerationComments
      {filterControls}
      commentAuthorLabel={(comment) =>
        moderationCommentAuthorLabel(comment as AdminModerationComment, _copy.guestLabel)}
      comments={data.comments}
      copy={_copy}
      formatDate={_formatDate}
      onManage={_openCommentDialog}
      statusLabel={(status) => moderationStatusLabel(status, _copy)}
      targetHref={moderationTargetHref}
      targetLabel={(item) => moderationTargetLabel(item, _copy)}
    />
  {/if}
</AdminWorkspace>

<AdminModerationCommentDialog
  bind:commentStatus={_commentStatus}
  bind:customExpiresAt={_customExpiresAt}
  bind:moderationNote={_moderationNote}
  bind:suspensionDuration={_suspensionDuration}
  bind:suspensionReason={_suspensionReason}
  close={_closeCommentDialog}
  comment={_selectedComment}
  commentAuthorLabel={(comment) => moderationCommentAuthorLabel(comment, _copy.guestLabel)}
  commentStatusOptions={_commentStatusOptions}
  copy={_copy}
  dialogMessage={_dialogMessage}
  dialogMessageVariant={_dialogMessageVariant}
  isSavingComment={_isSavingComment}
  isSuspendingUser={_isSuspendingUser}
  saveCommentModeration={_saveCommentModeration}
  suspendCommentAuthor={_suspendCommentAuthor}
  suspensionDurationOptions={suspensionDurationOptions}
  targetHref={moderationTargetHref}
  targetLabel={(item) => moderationTargetLabel(item, _copy)}
/>

{#if _pendingDeleteHomework}
  <ConfirmationDialog
    labels={data.copy.confirmation}
    titleId="moderation-delete-homework-title"
    title={_copy.deleteHomeworkTitle}
    description={formatMessage(_copy.deleteHomeworkDescription, { title: _pendingDeleteHomework.title })}
    cancelLabel={_copy.cancelButton}
    confirmLabel={_copy.deleteHomeworkAction}
    pendingLabel={data.copy.confirmation.deleting}
    close={() => { _pendingDeleteHomework = null; }}
    action="?/deleteHomework"
  >
    <input type="hidden" name="id" value={_pendingDeleteHomework.id} />
    <p class="text-sm text-muted-foreground">{_copy.deleteHomeworkAuditDescription}</p>
  </ConfirmationDialog>
{/if}

<AdminModerationDescriptionDialog
  bind:descriptionDraft={_descriptionDraft}
  close={_closeDescriptionDialog}
  copy={_copy}
  description={_selectedDescription}
  descriptionEditedAt={moderationDescriptionEditedAt}
  descriptionTargetHref={moderationDescriptionTargetHref}
  enhanceAction={enhanceDescription("description", () => {
    _closeDescriptionDialog();
    toast.success(_copy.descriptionUpdateSuccess);
  })}
  formatDate={_formatDate}
  isSaving={savingDescription}
  targetLabel={(item) => moderationTargetLabel(item, _copy)}
/>
