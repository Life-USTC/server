<script lang="ts">
import ClassIcon from "@lucide/svelte/icons/graduation-cap";
import RecordMetadata from "#lib/components/RecordMetadata.svelte";
import * as Item from "#lib/components/ui/item/index.js";
import {
  type CatalogNamed,
  catalogLocalizedNames,
  sectionSummary,
} from "@/features/catalog/lib/catalog-list-display";

let {
  course,
  teachers = [],
  code,
  semester,
  credits,
  locale,
}: {
  course: CatalogNamed | null | undefined;
  teachers?: CatalogNamed[];
  code: string;
  semester: { nameCn?: string | null } | null | undefined;
  credits?: string;
  locale: string;
} = $props();

const summary = $derived(sectionSummary({ course, semester, code }, locale));
</script>

<Item.Content class="min-w-0 basis-full gap-1">
  <Item.Title class="block w-full line-clamp-none wrap-anywhere">
    <ClassIcon aria-hidden="true" class="me-1 inline size-4 shrink-0 align-[-0.125em]" />{summary}
  </Item.Title>
  {#if teachers.length}
    <span class="text-sm text-muted-foreground group-hover/item:text-foreground wrap-anywhere">
      {catalogLocalizedNames(teachers.slice(0, 3), locale)}{#if teachers.length > 3} <span class="whitespace-nowrap">+{teachers.length - 3}</span>{/if}
    </span>
  {/if}
  <RecordMetadata code={summary === code ? undefined : code} values={[credits]} />
</Item.Content>
