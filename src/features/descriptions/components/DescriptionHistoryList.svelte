<script lang="ts">
import { diffWords } from "diff";
import EmptyState from "#lib/components/EmptyState.svelte";
import * as Item from "#lib/components/ui/item/index.js";
import { ScrollArea } from "#lib/components/ui/scroll-area/index.js";
import type {
  DescriptionHistoryItem,
  EditorSummary,
} from "@/features/descriptions/lib/description-payload-types";
import type { DescriptionCopy } from "./description-component-types";

type DiffMode = "previous" | "next";
type DiffSegment = {
  added?: boolean;
  removed?: boolean;
  value: string;
};

export let copy: DescriptionCopy;
export let formatDate: (value: string | null | undefined) => string;
export let history: DescriptionHistoryItem[];

function editorName(editor: EditorSummary | null) {
  return editor?.name ?? editor?.username ?? copy.editorUnknown;
}

function diffSegments(
  previous: string | null,
  next: string,
  mode: DiffMode,
): DiffSegment[] {
  return diffWords(previous ?? "", next).filter((segment) =>
    mode === "previous" ? !segment.added : !segment.removed,
  );
}

function diffSegmentClass(segment: DiffSegment) {
  if (segment.added) {
    return "rounded-sm bg-primary/10 text-primary-text";
  }
  if (segment.removed) {
    return "rounded-sm bg-destructive/10 text-destructive-text";
  }
  return "";
}
</script>

{#if history.length === 0}
  <EmptyState description={copy.historyEmpty} />
{:else}
  <Item.Group class="divide-y">
    {#each history as item}
      {@const previousSegments = diffSegments(item.previousContent, item.nextContent, "previous")}
      {@const nextSegments = diffSegments(item.previousContent, item.nextContent, "next")}
      <Item.Root class="items-start px-0 py-4">
        <Item.Header>
          <Item.Content class="gap-0">
            <Item.Title>{formatDate(item.createdAt)}</Item.Title>
            <Item.Description>{editorName(item.editor)}</Item.Description>
          </Item.Content>
        </Item.Header>
        <div class="grid w-full gap-3 sm:grid-cols-2">
          <Item.Root size="sm" class="items-start rounded-none border-l-2 pl-3">
            <Item.Content class="gap-2">
              <Item.Title>{copy.previousLabel}</Item.Title>
              <ScrollArea class="h-40">
                <div class="whitespace-pre-wrap p-3 text-xs">
                {#if previousSegments.length > 0}
                  {#each previousSegments as segment}
                    <span class={diffSegmentClass(segment)}>{segment.value}</span>
                  {/each}
                {:else}
                  <span class="text-muted-foreground">{copy.emptyValue}</span>
                {/if}
                </div>
              </ScrollArea>
            </Item.Content>
          </Item.Root>
          <Item.Root size="sm" class="items-start rounded-none border-l-2 pl-3">
            <Item.Content class="gap-2">
              <Item.Title>{copy.updatedLabel}</Item.Title>
              <ScrollArea class="h-40">
                <div class="whitespace-pre-wrap p-3 text-xs">
                {#if nextSegments.length > 0}
                  {#each nextSegments as segment}
                    <span class={diffSegmentClass(segment)}>{segment.value}</span>
                  {/each}
                {:else}
                  <span class="text-muted-foreground">{copy.emptyValue}</span>
                {/if}
                </div>
              </ScrollArea>
            </Item.Content>
          </Item.Root>
        </div>
      </Item.Root>
    {/each}
  </Item.Group>
{/if}
