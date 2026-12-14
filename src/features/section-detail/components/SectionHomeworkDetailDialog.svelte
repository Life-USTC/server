<script lang="ts">
import MoreActionsMenu from "#lib/components/MoreActionsMenu.svelte";
import * as DropdownMenu from "#lib/components/ui/dropdown-menu/index.js";
import { commentTargetPermalinkBaseHref } from "@/features/comments/lib/comment-panel-controller";
import HomeworkDetailDialog from "@/features/homeworks/components/HomeworkDetailDialog.svelte";
import { canCompletePersonalHomework } from "@/features/homeworks/lib/homework-capabilities";
import {
  formatHomeworkDetailDateTime,
  formatHomeworkDueRelativeTime,
  normalizeHomeworkDetail,
} from "@/features/homeworks/lib/homework-presentation";
import type {
  SectionDetailCopy,
  SectionDetailSection,
  SectionHomework,
} from "../lib/section-detail-controller-types";
import SectionHomeworkDeleteDialog from "./SectionHomeworkDeleteDialog.svelte";
import SectionHomeworkEditor from "./SectionHomeworkEditor.svelte";

let {
  homework,
  copy,
  locale,
  section,
  sectionLabel,
  viewerId,
  canWrite,
  canDelete,
  showPersonalStatus,
  completionSaving,
  onClose,
  onToggleCompletion,
  onUpdated,
  onDeleted,
}: {
  homework: SectionHomework;
  copy: SectionDetailCopy;
  locale: string;
  section: SectionDetailSection;
  sectionLabel: string;
  viewerId: string | null;
  canWrite: boolean;
  canDelete: boolean;
  showPersonalStatus: boolean;
  completionSaving: boolean;
  onClose: () => void;
  onToggleCompletion: (homework: SectionHomework) => Promise<void>;
  onUpdated: (homework: SectionHomework) => void;
  onDeleted: (id: string) => void;
} = $props();

let action = $state<"edit" | "delete" | null>(null);
const labels = $derived(copy.homeworks);
const fallback = $derived(copy.sectionDetail.notAvailable);
const detail = $derived(
  normalizeHomeworkDetail(homework, { contextLabel: sectionLabel }),
);
const permalinkBaseHref = $derived(
  commentTargetPermalinkBaseHref({
    homeworkId: homework.id,
    sectionJwId: section.jwId,
    type: "homework",
  }),
);
</script>

<HomeworkDetailDialog
  eventLabel={copy.sectionDetail.routeTabs.homework}
  {showPersonalStatus}
  {completionSaving}
  copy={labels}
  dateFallback={fallback}
  fmtDate={(value) => formatHomeworkDetailDateTime(value, locale, fallback)}
  homework={detail}
  {onClose}
  onToggleCompletion={() => onToggleCompletion(homework)}
  {permalinkBaseHref}
  relativeEtaLabel={(value, reference) => formatHomeworkDueRelativeTime(value, reference, locale, fallback)}
  contextLabel={sectionLabel}
  showContextActions={canWrite && !!viewerId}
  showCompletion={canCompletePersonalHomework({ isAuthenticated: showPersonalStatus })}
>
  {#snippet contextActions()}
    <MoreActionsMenu label={labels.moreDetails}>
      <DropdownMenu.Group>
        <DropdownMenu.Item disabled={completionSaving} onSelect={() => { action = "edit"; }}>
          {labels.editAction}
        </DropdownMenu.Item>
        {#if canDelete}
          <DropdownMenu.Separator />
          <DropdownMenu.Item
            disabled={completionSaving}
            onSelect={() => { action = "delete"; }}
            variant="destructive"
          >
            {labels.deleteAction}
          </DropdownMenu.Item>
        {/if}
      </DropdownMenu.Group>
    </MoreActionsMenu>
  {/snippet}
</HomeworkDetailDialog>

{#if action === "edit" && canWrite && viewerId}
  <SectionHomeworkEditor
    {section}
    {sectionLabel}
    {locale}
    {copy}
    {homework}
    {viewerId}
    onClose={() => { action = null; }}
    onSaved={onUpdated}
  />
{:else if action === "delete" && canDelete && viewerId}
  <SectionHomeworkDeleteDialog
    {homework}
    copy={labels}
    editorCopy={copy.editor}
    {viewerId}
    onCancel={() => { action = null; }}
    onDeleted={() => onDeleted(homework.id)}
  />
{/if}
