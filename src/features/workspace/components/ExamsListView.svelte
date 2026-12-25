<script lang="ts">
import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
import type { Snippet } from "svelte";
import TableIconButton from "#lib/components/TableIconButton.svelte";
import TableRowActions from "#lib/components/TableRowActions.svelte";
import TruncatedText from "#lib/components/TruncatedText.svelte";
import Table from "#lib/components/ui/table/table.svelte";
import type { WorkspaceTabCopy } from "@/features/workspace/lib/workspace-controller-types";
import type { ExamDisplayRow } from "../lib/exam-display";

let {
  exams,
  roomLinks,
  empty,
  sectionCopy,
  columns,
  filterControls,
}: {
  exams: ExamDisplayRow[];
  roomLinks: Snippet<[ExamDisplayRow["rooms"], ExamDisplayRow["date"]]>;
  empty: Snippet;
  sectionCopy: WorkspaceTabCopy<"exams">["sectionDetail"];
  columns: Record<
    "course" | "section" | "date" | "time" | "rooms",
    { names: string[]; label: string }
  >;
  filterControls: Snippet<[string[], string, string]>;
} = $props();
</script>

{#snippet filter(column: (typeof columns)["course"])}
  {@render filterControls(column.names, column.label, "desktop")}
{/snippet}

<Table containerLabel={sectionCopy.examEvent} class="w-full min-w-[42rem]">
  <thead>
    <tr>
      <th>{@render filter(columns.course)}</th>
      <th>{@render filter(columns.section)}</th>
      <th>{@render filter(columns.date)}</th>
      <th>{@render filter(columns.time)}</th>
      <th>{@render filter(columns.rooms)}</th>
      <th><span class="sr-only">{sectionCopy.moreDetails}</span></th>
    </tr>
  </thead>
  <tbody>
    {#each exams as exam (exam.id)}
      <tr class="group">
        <td>
          <a
            class="button-touch-target flex min-w-0 max-w-full items-center overflow-hidden py-0.5 font-medium text-foreground hover:underline"
            href={exam.href}
            aria-label={exam.summary}
          >
            <TruncatedText text={exam.course}>{exam.course}</TruncatedText>
          </a>
          {#if exam.teachers}<span class="block text-sm text-muted-foreground">{exam.teachers}</span>{/if}
          {#if exam.metadata.length}
            <details class="mt-1 text-xs text-muted-foreground">
              <summary class="min-h-11 cursor-pointer content-center md:pointer-fine:min-h-8">{sectionCopy.moreDetails}</summary>
              <ul class="mt-1 grid gap-1">
                {#each exam.metadata as label, i (i)}<li>{label}</li>{/each}
              </ul>
            </details>
          {/if}
        </td>
        <td>
          <span class="font-mono text-sm">{exam.section}</span>
          <span class="block text-muted-foreground text-sm">{exam.semester}</span>
        </td>
        <td>
          {#if exam.date}
            <time class="whitespace-nowrap tabular-nums" datetime={exam.date}>{exam.date}</time>
            <span class="block text-xs text-muted-foreground">{exam.status}</span>
          {:else}
            {sectionCopy.examDateTBD}
          {/if}
        </td>
        <td>
          <span class="whitespace-nowrap tabular-nums">{exam.time || "—"}</span>
          {#if exam.mode}<span class="block text-xs text-muted-foreground">{exam.mode}</span>{/if}
        </td>
        <td>
          {@render roomLinks(exam.rooms, exam.date)}
        </td>
        <td>
          <TableRowActions>
            <TableIconButton href={exam.href} label={sectionCopy.moreDetails} icon={ArrowUpRight} />
          </TableRowActions>
        </td>
      </tr>
    {:else}
      <tr class="hover:bg-transparent">
        <td class="p-0" colspan={6}>
          {@render empty()}
        </td>
      </tr>
    {/each}
  </tbody>
</Table>
