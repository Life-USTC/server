<script lang="ts">
import ArrowRightIcon from "@lucide/svelte/icons/arrow-right";
import type { Snippet } from "svelte";
import { getShellCopy } from "#lib/components/shell/app-shell-actions.js";
import { Button } from "#lib/components/ui/button/index.js";
import {
  catalogLocalizedNames,
  catalogPrimaryName,
} from "@/features/catalog/lib/catalog-list-display";
import type { directorySections } from "@/features/catalog/server/directory-read";
import SaveButton from "@/features/saved-items/components/SaveButton.svelte";
import { directoryHref } from "@/lib/navigation/directory";
import { formatSemesterName } from "@/lib/text/format-semester-name";
import { formatMessage } from "@/shared/lib/format-message";
import { page } from "$app/state";
import DirectoryEmpty from "./DirectoryEmpty.svelte";

type Result = Awaited<ReturnType<typeof directorySections>>;
type Grouped = NonNullable<Result["grouped"]>;
let {
  grouped,
  pagination,
  actions,
}: {
  grouped: Grouped;
  pagination: Result["pagination"];
  actions?: Snippet<[number]>;
} = $props();
const shell = getShellCopy();
const labels = $derived(shell().shell.directory);
const teacher = $derived(grouped.groupBy === "teacher");
const locale = $derived(page.data.locale);
function focus(key: number | null) {
  return directoryHref(page.url, {
    groupBy: page.url.searchParams.get("list") === "joined" ? "flat" : null,
    ...(teacher
      ? key === null
        ? { teacherCount: 0, teacherCountOp: null, teacherCountMax: null }
        : { teacherId: key }
      : key === null
        ? { noSemester: 1 }
        : { semesterJwId: key, semesterId: null }),
  });
}
</script>

<div class="grid min-w-0 gap-4" data-grouped-by={grouped.groupBy}>
  {#if !grouped.groups.length}
    <DirectoryEmpty title={labels.noSections} />
  {:else}
    <p class="text-sm text-muted-foreground">{formatMessage(labels.sectionCount,{count:grouped.sectionCount})}</p>
  {/if}
  {#each grouped.groups as group (group.key)}
    <section class="min-w-0 overflow-hidden rounded-xl border bg-card">
      <header class="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/50 px-3 py-2 sm:px-4">
        <h2 class="flex min-w-0 flex-wrap items-baseline gap-2 text-sm font-semibold sm:text-base">
          {#if teacher && group.key}
            <a href={`/catalog/teachers/${group.key}`} class="text-primary-text hover:underline">{group.name}</a>
          {:else}
            {group.name ? formatSemesterName(locale,group.name) : teacher ? labels.unknownTeacher : labels.unknownSemester}
          {/if}
          <span class="text-sm font-normal text-muted-foreground">{formatMessage(labels.sectionCount,{count:group.count})}</span>
        </h2>
        <a class="flex min-h-9 items-center gap-1 text-sm font-medium text-primary-text hover:underline" href={focus(group.key)}>
          {group.key === null ? labels.onlyUnknown : teacher ? labels.onlyTeacher : labels.onlySemester}<ArrowRightIcon class="size-4" aria-hidden="true" />
        </a>
      </header>
      <ul class="divide-y">
        {#each group.rows as row (row.id)}
          {@const name = catalogPrimaryName(row.course) || row.code}
          <li class="@container/section flex min-w-0 flex-wrap items-center gap-2 px-3 py-2 [overflow-wrap:anywhere] hover:bg-muted/20 sm:px-4">
            <a href={`/catalog/sections/${row.jwId}`} class="grid min-h-11 min-w-0 flex-1 grid-cols-1 items-center gap-x-4 text-sm hover:text-primary-text @max-[18rem]/section:basis-full @min-[37rem]/section:grid-cols-[minmax(0,1fr)_auto_7rem]">
              <span class="grid min-w-0 gap-0.5"><span class="font-medium [overflow-wrap:anywhere]">{name}</span>
              <span class="font-mono text-xs text-muted-foreground">{row.code}</span></span>
              <span class="text-muted-foreground">{teacher ? row.semester ? formatSemesterName(locale,row.semester.nameCn) : labels.unknownSemester : catalogLocalizedNames(row.teachers,locale) || labels.unknownTeacher}</span>
              <span class="text-muted-foreground">{catalogPrimaryName(row.campus)}</span>
            </a>
            <div class="flex min-w-0 max-w-full flex-wrap items-center gap-1">
              {@render actions?.(row.jwId)}
              <SaveButton type="section" id={row.jwId} {name} compact showJoined={!actions} />
            </div>
          </li>
        {/each}
      </ul>
    </section>
  {/each}
  {#if pagination.totalPages>1 || pagination.page>1}
    <nav aria-label={labels.page.replace("{page}", String(pagination.page)).replace("{pages}",String(pagination.totalPages))} class="flex items-center justify-center gap-3">
      {#if pagination.page>1}<Button variant="outline" href={directoryHref(page.url,{page:pagination.page-1})}>{labels.previous}</Button>{/if}
      <span class="text-sm tabular-nums">{pagination.page} / {pagination.totalPages}</span>
      {#if pagination.page < pagination.totalPages}<Button variant="outline" href={directoryHref(page.url,{page:pagination.page+1})}>{labels.next}</Button>{/if}
    </nav>
  {/if}
</div>
