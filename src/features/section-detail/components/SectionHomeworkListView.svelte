<script lang="ts">
import { onMount } from "svelte";
import CollectionEmpty from "#lib/components/CollectionEmpty.svelte";
import ResponsiveCollection from "#lib/components/ResponsiveCollection.svelte";
import { Badge } from "#lib/components/ui/badge/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import Table from "#lib/components/ui/table/table.svelte";
import HomeworkPersonalStatus from "@/features/homeworks/components/HomeworkPersonalStatus.svelte";
import {
  formatHomeworkDueRelativeTime,
  homeworkDeadlineState,
} from "@/features/homeworks/lib/homework-presentation";
import { toCampusDateKey } from "@/lib/time/campus-date";
import { formatShanghaiTime } from "@/lib/time/shanghai-format";
import SectionDatedTimeline from "./SectionDatedTimeline.svelte";
import type {
  SectionCopy,
  SectionHomework,
  SectionHomeworkCopy,
} from "./section-homework-tab-types";
export let fmtDateTime: (value: string | Date | null | undefined) => string;
export let homeworkCopy: SectionHomeworkCopy;
export let homeworks: SectionHomework[];
export let locale: string;
export let showPersonalStatus = false;
export let sectionCopy: SectionCopy;
export let view: "cards" | "list";
export let selectHomework: (homework: SectionHomework) => void | Promise<void>;
let referenceDate = new Date();
$: timelineItems = homeworks.map((homework) => ({
  key: homework.id,
  title: homework.title,
  date: toCampusDateKey(homework.submissionDueAt),
  meta: homework.submissionDueAt
    ? formatShanghaiTime(homework.submissionDueAt)
    : "",
  done: Boolean(homework.completion),
  tone: "warning" as const,
  homework,
}));
onMount(() => {
  const timer = window.setInterval(() => (referenceDate = new Date()), 60_000);
  return () => window.clearInterval(timer);
});
</script>

{#snippet personalStatus(homework: SectionHomework, showDetails = true)}
  <div class="flex min-w-0 flex-wrap items-center gap-2">
    <HomeworkPersonalStatus
      completed={Boolean(homework.completion)}
      completionRequired={homework.completionRequired !== false}
      copy={homeworkCopy}
      relativeLabel={homework.submissionDueAt ? formatHomeworkDueRelativeTime(homework.submissionDueAt, referenceDate, locale, homeworkCopy.dateTBD) : ""}
      overdue={homeworkDeadlineState(homework.submissionDueAt, referenceDate) === "overdue"}
    />
    {#if showDetails}
      <Button size="sm" variant="link" onclick={() => selectHomework(homework)}>{homeworkCopy.viewDetails}</Button>
    {/if}
  </div>
{/snippet}

<div >
  {#if homeworks.length === 0}
    <CollectionEmpty variant="quiet" description={sectionCopy.noHomework} />
  {:else}
    <ResponsiveCollection {view}>
      {#snippet mobile()}
        <SectionDatedTimeline items={timelineItems} {locale} undatedLabel={`${sectionCopy.due}: ${fmtDateTime(null)}`}>
          {#snippet itemContent({ homework })}
            <button class="record-title min-h-6 w-full text-left [overflow-wrap:anywhere] hover:underline pointer-coarse:-my-2 pointer-coarse:min-h-10" type="button" onclick={() => selectHomework(homework)}>
              {homework.title}
            </button>
            {#if homework.descriptionPreview}
              <p class="record-meta line-clamp-3 max-w-prose [overflow-wrap:anywhere]">{homework.descriptionPreview}</p>
            {/if}
            {#if (!showPersonalStatus && homework.completionRequired === false) || homework.isMajor || homework.requiresTeam}
              <div class="flex flex-wrap gap-1">
                {#if !showPersonalStatus && homework.completionRequired === false}
                  <Badge variant="outline">{homeworkCopy.noCompletionRequired}</Badge>
                {/if}
                {#if homework.isMajor}<Badge variant="outline">{homeworkCopy.tagMajor}</Badge>{/if}
                {#if homework.requiresTeam}<Badge variant="outline">{homeworkCopy.tagTeam}</Badge>{/if}
              </div>
            {/if}
            {#if showPersonalStatus}
              <div role="group" aria-label={homeworkCopy.myStatus}>
                {@render personalStatus(homework, false)}
              </div>
            {/if}
          {/snippet}
        </SectionDatedTimeline>
      {/snippet}
      {#snippet desktop()}
        <div class="min-w-0">
          <Table>
            <thead>
              <tr>
                <th>{sectionCopy.title}</th>
                <th>{sectionCopy.due}</th>
                <th>{sectionCopy.flags}</th>
                {#if showPersonalStatus}<th>{homeworkCopy.myStatus}</th>{/if}
              </tr>
            </thead>
            <tbody>
              {#each homeworks as homework}
                <tr>
                  <td>
                    <button
                      class="min-h-11 max-w-full text-left break-words hover:underline"
                      type="button"
                      onclick={() => {
                        selectHomework(homework);
                      }}
                    >
                      {homework.title}
                    </button>
                  </td>
                  <td
                    >{fmtDateTime(homework.submissionDueAt)}</td
                  >
                  <td>
                    <div class="flex min-w-0 flex-wrap gap-2">
                      {#if !showPersonalStatus && homework.completionRequired === false}
                        <Badge variant="outline">{homeworkCopy.noCompletionRequired}</Badge>
                      {/if}
                      {#if homework.isMajor}<Badge variant="outline"
                          >{homeworkCopy.tagMajor}</Badge
                        >{/if}
                      {#if homework.requiresTeam}<Badge variant="outline"
                          >{homeworkCopy.tagTeam}</Badge
                        >{/if}
                    </div>
                  </td>
                  {#if showPersonalStatus}
                    <td><div role="group" aria-label={homeworkCopy.myStatus}>{@render personalStatus(homework)}</div></td>
                  {/if}
                </tr>
              {/each}
            </tbody>
          </Table>
        </div>
      {/snippet}
    </ResponsiveCollection>
  {/if}
</div>
