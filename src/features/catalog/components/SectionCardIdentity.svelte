<script lang="ts">
import ModelIcon from "#lib/components/ModelIcon.svelte";
import RecordMetadata from "#lib/components/RecordMetadata.svelte";
import * as Item from "#lib/components/ui/item/index.js";
import {
  type CatalogNamed,
  sectionSummary,
  sectionTeacherPreview,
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
    <ModelIcon model="section" />{summary}
  </Item.Title>
  {#if teachers.length}
    <span class="text-sm text-muted-foreground group-hover/item:text-foreground wrap-anywhere">
      {sectionTeacherPreview(teachers, locale)}
    </span>
  {/if}
  <RecordMetadata code={summary === code ? undefined : code} values={[credits]} />
</Item.Content>
