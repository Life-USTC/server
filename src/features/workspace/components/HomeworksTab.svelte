<script lang="ts">
import * as Alert from "#lib/components/ui/alert/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import { commentTargetPermalinkBaseHref } from "@/features/comments/lib/comment-panel-controller";
import HomeworkCreateDialog from "@/features/homeworks/components/HomeworkCreateDialog.svelte";
import HomeworkDetailDialog from "@/features/homeworks/components/HomeworkDetailDialog.svelte";
import { canCompletePersonalHomework } from "@/features/homeworks/lib/homework-capabilities";
import {
  formatHomeworkDetailDateTime,
  formatHomeworkDueRelativeTime,
  normalizeHomeworkDetail,
} from "@/features/homeworks/lib/homework-presentation";
import { createHomeworkTabDisplayActions } from "@/features/workspace/lib/homeworks-tab-display";
import type {
  SignedWorkspaceData,
  WorkspaceHomeworkItem,
} from "@/features/workspace/lib/workspace-controller-types";
import { hasWorkspaceSubscriptions } from "@/features/workspace/lib/workspace-subscription-state";
import type { SubmitFunction } from "$app/forms";
import { referenceDate as workspaceReferenceDate } from "../lib/overview-dates";
import {
  filterHomeworkTable,
  homeworkTableFields,
} from "../lib/workspace-task-table-filters";
import HomeworkCreateFormFields from "./HomeworkCreateFormFields.svelte";
import HomeworksCollection from "./HomeworksCollection.svelte";
import WorkspaceFilteredList from "./WorkspaceFilteredList.svelte";
import WorkspaceNoSubscriptionsState from "./WorkspaceNoSubscriptionsState.svelte";

let {
  view,
  signedData,
  homeworkActionError,
  toggleHomeworkCompletion,
  createHomeworkAction,
  showCreateHomework = $bindable(),
  createHomeworkAdvancedOpen = $bindable(),
  createHomeworkPublishedAt = $bindable(),
  createHomeworkSectionId = $bindable(),
  createHomeworkSubmissionDueAt = $bindable(),
  createHomeworkSubmissionStartAt = $bindable(),
  selectedHomework = $bindable(),
  homeworkSavingById,
  createHomeworkError = $bindable(),
  isCreatingHomework,
}: {
  view: "cards" | "list";
  signedData: SignedWorkspaceData;
  homeworkActionError: string;
  toggleHomeworkCompletion: (
    homework: WorkspaceHomeworkItem,
  ) => void | Promise<void>;
  createHomeworkAction: SubmitFunction;
  showCreateHomework: boolean;
  createHomeworkAdvancedOpen: boolean;
  createHomeworkPublishedAt: string;
  createHomeworkSectionId: string;
  createHomeworkSubmissionDueAt: string;
  createHomeworkSubmissionStartAt: string;
  selectedHomework: WorkspaceHomeworkItem | null;
  homeworkSavingById: Record<string, boolean>;
  createHomeworkError: string;
  isCreatingHomework: boolean;
} = $props();

const { locale, copy } = $derived(signedData);
const {
  common: commonCopy,
  workspace: workspaceCopy,
  sectionDetail: sectionCopy,
  homeworks: homeworksCopy,
  myHomeworks: homeworkCopy,
  comments: commentsCopy,
} = $derived(copy);
const canWriteShared = $derived(
  signedData.homeworkCapabilities?.canWriteShared === true,
);
const referenceDate = $derived(workspaceReferenceDate(signedData.referenceNow));
const homeworkItems = $derived(signedData.homeworks?.homeworkSummaries ?? []);
let applied = $state<Record<string, string>>({ completion: "incomplete" });
const fields = $derived(homeworkTableFields(copy, homeworkItems));
const filteredHomeworkItems = $derived(
  filterHomeworkTable(homeworkItems, fields, applied, referenceDate),
);
const hasHomeworkItems = $derived(homeworkItems.length > 0);
const showClearHomeworkFilter = $derived(
  hasHomeworkItems &&
    (applied.completion !== "incomplete" ||
      fields.some(
        ({ name }) => name !== "completion" && applied[name]?.trim(),
      )),
);

const display = $derived(
  createHomeworkTabDisplayActions({
    workspaceCopy,
    homeworkCopy,
    homeworksCopy,
    locale,
    referenceDate,
    sectionCopy,
  }),
);
const selectedHomeworkDetail = $derived(
  selectedHomework
    ? normalizeHomeworkDetail(selectedHomework, {
        contextHref: display.homeworkSectionHref(selectedHomework),
        contextLabel: display.homeworkCourseLabel(selectedHomework),
      })
    : null,
);
const selectedHomeworkPermalinkBaseHref = $derived(
  selectedHomework?.section?.jwId
    ? commentTargetPermalinkBaseHref({
        homeworkId: selectedHomework.id,
        sectionJwId: selectedHomework.section.jwId,
        type: "homework",
      })
    : null,
);
</script>

<section class="grid gap-4">
  {#if !signedData.homeworks || !hasWorkspaceSubscriptions(signedData)}
    <WorkspaceNoSubscriptionsState
      title={homeworkCopy.noSubscriptions}
      description={homeworkCopy.noSubscriptionsDescription}
      actions={[
        { href: "/catalog/sections", label: commonCopy.sections },
        { href: "/catalog/courses", label: commonCopy.courses, variant: "outline" },
      ]}
    />
  {:else}
    {#if signedData.homeworkCapabilities?.canComplete && !canWriteShared}
      <Alert.Message>{homeworksCopy.suspended}</Alert.Message>
    {/if}

    {#if homeworkActionError}
      <Alert.Message variant="destructive">{homeworkActionError}</Alert.Message>
    {/if}

    <WorkspaceFilteredList id="homework-table-filters" {fields} copy={commonCopy} bind:applied>
      {#snippet results(reset)}
        <HomeworksCollection
          {view}
          {copy}
          {locale}
          {display}
          {filteredHomeworkItems}
          {hasHomeworkItems}
          showClearFilter={showClearHomeworkFilter}
          onClearFilter={reset}
          {homeworkSavingById}
          bind:selectedHomework
          {toggleHomeworkCompletion}
        />
      {/snippet}
    </WorkspaceFilteredList>

    {#if canWriteShared}
      <HomeworkCreateDialog
        open={showCreateHomework}
        copy={homeworksCopy}
        submitAction={createHomeworkAction}
        saving={isCreatingHomework}
        onClose={() => {
          showCreateHomework = false;
          createHomeworkError = "";
        }}
      >
        <HomeworkCreateFormFields
          {locale}
          {commentsCopy}
          {createHomeworkError}
          bind:createHomeworkAdvancedOpen
          bind:createHomeworkPublishedAt
          bind:createHomeworkSectionId
          bind:createHomeworkSubmissionDueAt
          bind:createHomeworkSubmissionStartAt
          homeworkSectionLabel={display.homeworkSectionLabel}
          {homeworksCopy}
          {isCreatingHomework}
          sections={signedData.homeworks.sections}
        />
      </HomeworkCreateDialog>
    {/if}

    <HomeworkDetailDialog
      eventLabel={signedData.copy.CalendarEventCard.homework}
      showPersonalStatus
      completionSaving={selectedHomework ? homeworkSavingById[selectedHomework.id] : false}
      contextHref={selectedHomeworkDetail?.contextHref}
      contextLabel={selectedHomeworkDetail?.contextLabel}
      copy={homeworksCopy}
      dateFallback={homeworksCopy.dateTBD}
      fmtDate={(value) =>
        formatHomeworkDetailDateTime(value, locale, homeworksCopy.dateTBD)}
      homework={selectedHomeworkDetail}
      onClose={() => {
        selectedHomework = null;
      }}
      onToggleCompletion={() => {
        if (selectedHomework) return toggleHomeworkCompletion(selectedHomework);
      }}
      permalinkBaseHref={selectedHomeworkPermalinkBaseHref}
      relativeEtaLabel={(value, liveReferenceDate) =>
        formatHomeworkDueRelativeTime(
          value,
          liveReferenceDate,
          locale,
          homeworksCopy.dateTBD,
        )}
      {referenceDate}
      showCompletion={(canCompletePersonalHomework({isAuthenticated: true}) && selectedHomework !== null)}
    >
      {#snippet contextActions()}
        {#if selectedHomeworkPermalinkBaseHref}
          <Button href={selectedHomeworkPermalinkBaseHref} variant="outline" class="w-full whitespace-normal text-center sm:w-auto">
            {homeworksCopy.openFullDetails}
          </Button>
        {/if}
      {/snippet}
    </HomeworkDetailDialog>
  {/if}
</section>
