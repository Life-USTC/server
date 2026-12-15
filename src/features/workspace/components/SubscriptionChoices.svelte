<script lang="ts">
import ExternalLink from "@lucide/svelte/icons/external-link";
import { Badge } from "#lib/components/ui/badge/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import { Checkbox } from "#lib/components/ui/checkbox/index.js";
import { sectionSummaryParts } from "@/features/catalog/lib/catalog-list-display";
import { sectionDetailPagePath } from "@/features/section-detail/lib/section-detail-tab";
import { namePrimary } from "@/features/workspace/lib/localized-names";
import type { SubscriptionMatches } from "@/features/workspace/lib/subscription-client-actions";
import type { WorkspaceSubscriptionsCopy } from "@/features/workspace/lib/workspace-controller-types";
import { formatMessage } from "@/shared/lib/format-message";

let {
  matches,
  copy,
  locale,
  subscribed,
  selected = $bindable(),
  disabled,
}: {
  matches: SubscriptionMatches;
  copy: WorkspaceSubscriptionsCopy;
  locale: string;
  subscribed: ReadonlySet<number>;
  selected: number[];
  disabled: boolean;
} = $props();

const id = $props.id();
const selectedIds = $derived(new Set(selected));

function toggle(sectionId: number, checked: boolean) {
  if (
    disabled ||
    subscribed.has(sectionId) ||
    selectedIds.has(sectionId) === checked
  )
    return;
  selected = checked
    ? [...selected, sectionId]
    : selected.filter((item) => item !== sectionId);
}
</script>

<ul class="grid min-w-0 gap-2">
  {#each matches.sections as section (section.id)}
    {@const owned = subscribed.has(section.id)}
    {@const chosen = selectedIds.has(section.id)}
    {@const checkboxId = `${id}-${section.id}`}
    {@const campus = namePrimary(section.campus)}
    {@const [course, context] = sectionSummaryParts(
      { code: section.code, course: section.course, teachers: section.teachers },
      locale,
    )}
    <li
      class={[
        "flex min-w-0 flex-wrap rounded-lg border",
        chosen && "border-primary/40 bg-primary/5",
      ]}
    >
      <label
        for={checkboxId}
        class={[
          "flex min-h-11 min-w-0 grow basis-44 flex-wrap items-start gap-2 rounded-lg py-3 ps-3 pe-1 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
          !owned && !disabled && "cursor-pointer hover:bg-muted/60",
        ]}
      >
        <Checkbox
          id={checkboxId}
          class="mt-0.5 shrink-0"
          checked={owned || chosen}
          disabled={owned || disabled}
          onCheckedChange={(checked) => toggle(section.id, checked)}
        />
        <span class="grid min-w-0 grow basis-24 grid-cols-1 gap-1 wrap-anywhere">
          <span class="font-medium leading-snug">
            <span class="sr-only">{formatMessage(copy.quickAdd.selectSection, { code: section.code })} · </span>
            {course}{#if context}<span class="font-normal text-muted-foreground">{context}</span>{/if}
          </span>
          <span class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <span aria-hidden="true" class="font-mono">{section.code}</span>
            {#if campus}<span>{campus}</span>{/if}
            {#if owned}<Badge variant="secondary" class="h-auto min-h-5 max-w-full py-0 whitespace-normal">{copy.quickAdd.alreadySubscribed}</Badge>{/if}
          </span>
        </span>
      </label>
      <Button
        href={sectionDetailPagePath(section.jwId, "schedule")}
        target="_blank"
        rel="noopener noreferrer"
        data-sveltekit-preload-data={false}
        variant="link"
        size="sm"
        class="ms-auto me-1 self-center px-2"
        aria-label={formatMessage(copy.quickAdd.scheduleLabel, { code: section.code })}
      >
        {copy.quickAdd.schedule}
        <ExternalLink aria-hidden="true" />
      </Button>
    </li>
  {/each}
</ul>
