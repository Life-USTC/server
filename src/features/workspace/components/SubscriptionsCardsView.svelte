<script lang="ts">
import ClassIcon from "@lucide/svelte/icons/graduation-cap";
import type { Snippet } from "svelte";
import MobileListCard from "#lib/components/MobileListCard.svelte";
import TruncatedText from "#lib/components/TruncatedText.svelte";
import { Badge } from "#lib/components/ui/badge/index.js";
import * as Item from "#lib/components/ui/item/index.js";
import { formatMessage } from "@/features/workspace/lib/overview-formatters";
import type {
  SubscribedSection,
  WorkspaceTabCopy,
} from "@/features/workspace/lib/workspace-controller-types";

let {
  courseName,
  teacherNames,
  copy,
  sectionActions,
  sections,
}: {
  courseName: (section: SubscribedSection) => string;
  teacherNames: (section: SubscribedSection) => string;
  copy: Pick<WorkspaceTabCopy<"subscriptions">, "subscriptions">;
  sectionActions: Snippet<[SubscribedSection]>;
  sections: SubscribedSection[];
} = $props();

function credits(value: SubscribedSection["credits"]) {
  const labels = copy.subscriptions;
  if (value == null) return labels.unknownCredits;
  if (value === 1) return labels.oneCredit;
  return formatMessage(labels.creditCount, { count: value });
}
</script>

<Item.Group rows>
  {#each sections as section (section.id)}
    <MobileListCard class="gap-y-1">
      <Item.Content class="min-w-0 basis-full">
        <Item.Title class="block w-full line-clamp-none text-sm">
          <a class="flex min-h-11 min-w-0 items-center gap-1.5 wrap-anywhere" href={`/catalog/sections/${section.jwId}`}>
            <ClassIcon aria-hidden="true" class="size-4 shrink-0" />
            {courseName(section)}
          </a>
        </Item.Title>
        <TruncatedText class="text-sm text-muted-foreground" text={teacherNames(section)} />
      </Item.Content>
      <Item.Footer class="flex-wrap gap-y-1">
        <span class="flex flex-wrap items-center gap-2">
          {#if section.kind !== "regular"}
            <Badge variant="secondary" class="h-auto min-h-5 max-w-full py-0 text-center whitespace-normal">
              {copy.subscriptions.kindEditor[section.kind]}
            </Badge>
          {/if}
          <span class="text-sm text-muted-foreground">{credits(section.credits)}</span>
        </span>
        <Item.Actions role="group" aria-label={courseName(section)} class="ms-auto flex-wrap justify-end gap-1">
          {@render sectionActions(section)}
        </Item.Actions>
      </Item.Footer>
    </MobileListCard>
  {/each}
</Item.Group>
