<script lang="ts">
import XIcon from "@lucide/svelte/icons/x";
import { Badge } from "#lib/components/ui/badge/index.js";
import { Button } from "#lib/components/ui/button/index.js";

type AttachmentOption = {
  filename: string;
  id: string;
};

export let disabled = false;
export let files: AttachmentOption[] = [];
export let onRemove: (id: string) => void;
export let removeLabel: string;
</script>

{#if files.length > 0}
  <div class="flex min-w-0 flex-wrap gap-2">
    {#each files as file (file.id)}
      <Badge class="min-w-0 max-w-full gap-1 pr-1" variant="outline">
        <span class="max-w-40 truncate">{file.filename}</span>
        <Button
          {disabled}
          icon={XIcon}
          aria-label={removeLabel}
          size="icon-xs"
          variant="ghost"
          onclick={() => onRemove(file.id)}
        />
      </Badge>
    {/each}
  </div>
{/if}
