<script lang="ts">
import type {
  TodoOrigin,
  WorkspaceTodosCopy,
} from "../lib/workspace-controller-types";

let {
  origin,
  labels,
}: {
  origin?: TodoOrigin;
  labels: WorkspaceTodosCopy["origin"];
} = $props();
</script>

{#if origin}
  <a
    href={origin.href}
    class="block min-w-0 text-sm text-primary-text underline-offset-4 hover:underline"
  >
    <span class="line-clamp-2 whitespace-normal wrap-anywhere">{labels[origin.kind]} · {origin.title}</span>
  </a>
{/if}
