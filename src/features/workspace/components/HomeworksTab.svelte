<script lang="ts">
import { toast } from "@ui-sdk/svelte/toast";
import { onDestroy } from "svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import { commentTargetPermalinkBaseHref } from "@/features/comments/lib/comment-panel-links";
import HomeworkDetailDialog from "@/features/homeworks/components/HomeworkDetailDialog.svelte";
import { canCompletePersonalHomework } from "@/features/homeworks/lib/homework-capabilities";
import {
  applyHomeworkCompletionResult,
  updateHomeworkCompletion,
} from "@/features/homeworks/lib/homework-completion-client";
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
import { savedSectionsPath } from "@/lib/navigation/directory";
import { referenceDate as workspaceReferenceDate } from "../lib/overview-dates";
import {
  filterWorkspaceTable,
  homeworkTableFields,
} from "../lib/workspace-task-table-filters";
import HomeworksCollection from "./HomeworksCollection.svelte";
import WorkspaceCreateHomeworkDialog from "./WorkspaceCreateHomeworkDialog.svelte";
import WorkspaceFilteredList from "./WorkspaceFilteredList.svelte";
import WorkspaceNoSubscriptionsState from "./WorkspaceNoSubscriptionsState.svelte";

let {
  view,
  signedData,
  showCreateHomework = $bindable(),
}: {
  view: "cards" | "list";
  signedData: SignedWorkspaceData<"homeworks">;
  showCreateHomework: boolean;
} = $props();

let selectedHomework = $state<WorkspaceHomeworkItem | null>(null);
let homeworkActionError = $state("");
const homeworkSavingById = $state<Record<string, boolean>>({});
const lifetime = new AbortController();
onDestroy(() => {
  lifetime.abort();
  showCreateHomework = false;
});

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
let homeworkItems = $derived(signedData.homeworks?.homeworkSummaries ?? []);
let applied = $state<Record<string, string>>({ completion: "incomplete" });
const fields = $derived(
  homeworkTableFields(copy, homeworkItems, referenceDate),
);
const filteredHomeworkItems = $derived(
  filterWorkspaceTable(homeworkItems, fields, applied),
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

async function toggleHomeworkCompletion(homework: WorkspaceHomeworkItem) {
  const { id } = homework;
  if (homeworkSavingById[id] || homework.completionRequired === false) return;
  homeworkActionError = "";
  homeworkSavingById[id] = true;
  try {
    const result = await updateHomeworkCompletion({
      homeworkId: id,
      completed: !homework.completion,
      fallbackMessage: homeworksCopy.completionFailed,
      signal: lifetime.signal,
    });
    if (lifetime.signal.aborted) return;
    homeworkItems = homeworkItems.map((item) =>
      item.id === id ? applyHomeworkCompletionResult(item, result) : item,
    );
    if (selectedHomework?.id === id) {
      selectedHomework = applyHomeworkCompletionResult(
        selectedHomework,
        result,
      );
    }
    toast.success(
      result.completed
        ? homeworksCopy.markComplete
        : homeworksCopy.markIncomplete,
    );
  } catch {
    if (!lifetime.signal.aborted) {
      homeworkActionError = homeworksCopy.completionFailed;
    }
  } finally {
    delete homeworkSavingById[id];
  }
}
</script>

<section class="grid gap-4">
  {#if !signedData.homeworks || !hasWorkspaceSubscriptions(signedData)}
    <WorkspaceNoSubscriptionsState
      title={homeworkCopy.noSubscriptions}
      description={copy.setup.help}
      actions={[
        { href: savedSectionsPath+"#bulk-homeworks", label: copy.setup.bulk },
        { href: "/catalog/sections", label: copy.setup.sections, variant: "outline" },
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

    {#if canWriteShared && showCreateHomework}
      <WorkspaceCreateHomeworkDialog
        viewerId={signedData.navStats.user.id}
        {locale}
        {commentsCopy}
        copy={homeworksCopy}
        sectionLabel={display.homeworkSectionLabel}
        sections={signedData.homeworks.sections}
        onClose={() => { showCreateHomework = false; }}
      />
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
