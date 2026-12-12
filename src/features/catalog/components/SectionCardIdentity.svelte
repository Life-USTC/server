<script lang="ts">
import ClassIcon from "@lucide/svelte/icons/graduation-cap";
import type { Snippet } from "svelte";
import * as Item from "#lib/components/ui/item/index.js";
import {
  type CatalogNamed,
  catalogLocalizedNames,
  sectionSummary,
} from "@/features/catalog/lib/catalog-list-display";

export let title: Snippet<[string]> | undefined = undefined;
export let course: CatalogNamed | null | undefined;
export let teachers: CatalogNamed[] = [];
export let code: string;
export let semester: { nameCn?: string | null } | null | undefined;
export let locale: string;
export let separateTeachers = false;

$: summary = sectionSummary(
  { course, semester, teachers: separateTeachers ? [] : teachers, code },
  locale,
);
</script>

<Item.Content class="min-w-0 basis-full gap-1">
  <Item.Title class="block w-full line-clamp-none break-words [overflow-wrap:anywhere]">
    {#if title}{@render title(summary)}{:else}<ClassIcon aria-hidden="true" class="me-1 inline size-4 shrink-0 align-[-0.125em]" />{summary}{/if}
  </Item.Title>
  {#if separateTeachers && teachers.length}
    <span class="text-sm text-muted-foreground group-hover/item:text-foreground [overflow-wrap:anywhere]">
      {catalogLocalizedNames(teachers.slice(0, 3), locale)}{#if teachers.length > 3} <span class="whitespace-nowrap">+{teachers.length - 3}</span>{/if}
    </span>
  {/if}
  {#if code && summary !== code}
    <span class="font-mono text-xs text-muted-foreground group-hover/item:text-foreground" data-slot="catalog-code">{code}</span>
  {/if}
</Item.Content>
