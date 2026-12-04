<script lang="ts">
import RenderedMarkdown from "#lib/components/RenderedMarkdown.svelte";
import { formatDescriptionCopy } from "@/features/descriptions/lib/description-card-actions";
import DescriptionHistoryList from "./DescriptionHistoryList.svelte";
import type {
  DescriptionContent,
  DescriptionCopy,
  DescriptionHistoryItem,
} from "./description-component-types";

let {
  copy,
  description,
  editorName,
  formatDate,
  history,
}: {
  copy: DescriptionCopy;
  description: DescriptionContent;
  editorName: (value: DescriptionContent["lastEditedBy"]) => string;
  formatDate: (value: string | null | undefined) => string;
  history: DescriptionHistoryItem[];
} = $props();
</script>

{#if description.content}
  <RenderedMarkdown html={description.renderedHtml} />
{/if}

{#if description.lastEditedAt || history.length}
  <footer class="grid gap-2 border-t pt-3 text-sm text-muted-foreground">
    {#if description.lastEditedAt}
      <p>
        {formatDescriptionCopy(copy.lastEdited, { date: formatDate(description.lastEditedAt) })}
        · {formatDescriptionCopy(copy.editedBy, { name: editorName(description.lastEditedBy) })}
      </p>
    {/if}
    {#if history.length}
      <details>
        <summary class="w-fit cursor-pointer rounded-sm py-2 underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring">{copy.historyTitle}</summary>
        <div class="pt-2 text-foreground"><DescriptionHistoryList {copy} {formatDate} {history} /></div>
      </details>
    {/if}
  </footer>
{/if}
