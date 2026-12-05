<script lang="ts">
import { Button } from "#lib/components/ui/button/index.js";
import type { LayoutCopy } from "#lib/shell/layout-server-data.js";
import type { GlobalSearchResultGroupType } from "@/features/search/server/global-search-types";

export let copy: LayoutCopy["globalSearch"];
export let signedIn = false;
export let onPickExample: (query: string) => void = () => {};

const publicTypes: GlobalSearchResultGroupType[] = [
  "courses",
  "sections",
  "teachers",
  "links",
];
const workspaceTypes: GlobalSearchResultGroupType[] = ["homeworks", "todos"];

$: typeChips = signedIn ? [...publicTypes, ...workspaceTypes] : publicTypes;

$: exampleEntries = [
  { key: "course" as const, query: copy.examples.course },
  { key: "section" as const, query: copy.examples.section },
  { key: "teacher" as const, query: copy.examples.teacher },
  { key: "link" as const, query: copy.examples.link },
];
</script>

<div class="grid gap-5" data-search-empty-hints>
  <div class="grid gap-2">
    <p class="text-muted-foreground text-xs font-medium tracking-wide uppercase">
      {copy.examplesLabel}
    </p>
    <div class="flex flex-wrap gap-2">
      {#each exampleEntries as example (example.key)}
        <Button size="sm" variant="secondary" onclick={() => onPickExample(example.query)}>
          {example.query}
        </Button>
      {/each}
    </div>
  </div>

  <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t pt-3 text-sm text-muted-foreground">
    <span>{copy.typesLabel}</span>
    <ul class="flex flex-wrap gap-x-3 gap-y-1">
      {#each typeChips as type (type)}
        <li>{copy.groups[type]}</li>
      {/each}
    </ul>
  </div>
</div>
