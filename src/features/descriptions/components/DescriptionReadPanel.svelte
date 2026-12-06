<script lang="ts">
import RenderedMarkdown from "#lib/components/RenderedMarkdown.svelte";
import { formatDescriptionCopy } from "@/features/descriptions/lib/description-card-actions";
import type {
  DescriptionContent,
  DescriptionCopy,
} from "./description-component-types";

let {
  copy,
  description,
  editorName,
  formatDate,
}: {
  copy: DescriptionCopy;
  description: DescriptionContent;
  editorName: (value: DescriptionContent["lastEditedBy"]) => string;
  formatDate: (value: string | null | undefined) => string;
} = $props();
</script>

{#if description.content}
  <RenderedMarkdown html={description.renderedHtml} />
{/if}

{#if description.lastEditedAt}
  <footer class="grid gap-2 border-t pt-3 text-sm text-muted-foreground">
      <p>
        {formatDescriptionCopy(copy.lastEdited, { date: formatDate(description.lastEditedAt) })}
        · {formatDescriptionCopy(copy.editedBy, { name: editorName(description.lastEditedBy) })}
      </p>
  </footer>
{/if}
