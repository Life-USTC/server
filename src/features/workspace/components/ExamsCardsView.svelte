<script lang="ts">
import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
import CalendarDays from "@lucide/svelte/icons/calendar-days";
import type { Snippet } from "svelte";
import MobileListCard from "#lib/components/MobileListCard.svelte";
import TableIconButton from "#lib/components/TableIconButton.svelte";
import * as Item from "#lib/components/ui/item/index.js";
import type { WorkspaceTabCopy } from "@/features/workspace/lib/workspace-controller-types";
import type { ExamDisplayRow } from "../lib/exam-display";

let {
  exams,
  roomLinks,
  empty,
  sectionCopy,
}: {
  exams: ExamDisplayRow[];
  roomLinks: Snippet<[ExamDisplayRow["rooms"], ExamDisplayRow["date"]]>;
  empty: Snippet;
  sectionCopy: WorkspaceTabCopy<"exams">["sectionDetail"];
} = $props();
</script>

{#if exams.length}
  <Item.Group class="grid min-w-0 gap-3 md:grid-cols-2 xl:grid-cols-3">
    {#each exams as exam (exam.id)}
      <MobileListCard variant="outline" class="flex-col gap-3 p-4 [overflow-wrap:anywhere]">
        <div class="flex w-full min-w-0 items-start justify-between gap-2">
          <a
            class="button-touch-target min-w-0 text-foreground hover:[&>span:first-child]:underline"
            href={exam.href}
            aria-label={`${exam.summary} · ${exam.section}`}
          >
            <span class="block text-base font-semibold leading-snug">{exam.course}</span>
            <span class="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm text-muted-foreground">
              <span class="font-mono text-[0.8125rem]">{exam.section}</span>
              <span>{exam.semester}</span>
              {#if exam.teachers}<span>{exam.teachers}</span>{/if}
            </span>
          </a>
          <TableIconButton href={exam.href} label={sectionCopy.moreDetails} icon={ArrowUpRight} />
        </div>
        <div class="mt-auto grid w-full min-w-0 gap-0.5 md:gap-1.5">
          <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium tabular-nums">
            <span class="inline-flex items-center gap-1.5" class:text-primary-text={exam.date !== null}>
              <CalendarDays class="size-4" aria-hidden="true" />
              {#if exam.date}<time datetime={exam.date}>{exam.date}</time>{:else}{sectionCopy.examDateTBD}{/if}
            </span>
            {#if exam.time}<span>{exam.time}</span>{/if}
          </div>
          <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
            <span class="sr-only">{sectionCopy.room}</span>
            {@render roomLinks(exam.rooms, exam.date)}
            {#if exam.mode}<span class="text-muted-foreground">{exam.mode}</span>{/if}
            {#if exam.status}<span class="ml-auto text-xs text-muted-foreground">{exam.status}</span>{/if}
          </div>
          {#if exam.metadata.length}
            <p class="text-xs leading-relaxed text-muted-foreground">{exam.metadata.join(" · ")}</p>
          {/if}
        </div>
      </MobileListCard>
    {/each}
  </Item.Group>
{:else}
  {@render empty()}
{/if}
