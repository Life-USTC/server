<script lang="ts">
import RenderedMarkdown from "#lib/components/RenderedMarkdown.svelte";
import { formatMessage } from "@/shared/lib/format-message";
import type { DescriptionData } from "../lib/description-payload-types";
import type { DescriptionCopy } from "./description-component-types";

let {
  copy,
  description,
  formatDate,
}: {
  copy: DescriptionCopy;
  description: DescriptionData;
  formatDate: (value: string) => string;
} = $props();

const editor = $derived(description.lastEditedBy);
</script>

{#if description.content}
  <RenderedMarkdown html={description.renderedHtml} />
{/if}

{#if description.lastEditedAt}
  <footer class="border-t pt-3 text-sm wrap-anywhere text-muted-foreground">
    {formatMessage(copy.lastEdited, { date: formatDate(description.lastEditedAt) })}
    · {formatMessage(copy.editedBy, { name: editor?.name ?? editor?.username ?? copy.editorUnknown })}
  </footer>
{/if}
