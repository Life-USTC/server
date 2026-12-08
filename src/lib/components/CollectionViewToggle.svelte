<script lang="ts">
import { Button } from "#lib/components/ui/button/index.js";

type View = "cards" | "list";

let {
  view,
  copy,
  onChange,
}: {
  view: View;
  copy: { label: string; cards: string; table: string };
  onChange: (view: View) => void;
} = $props();
</script>

<div role="group" aria-label={copy.label} class="inline-flex w-fit flex-wrap gap-1">
  <Button size="sm" variant={view === "cards" ? "secondary" : "ghost"} aria-pressed={view === "cards"} onclick={() => onChange("cards")}>{copy.cards}</Button>
  <Button size="sm" variant={view === "list" ? "secondary" : "ghost"} aria-pressed={view === "list"} onclick={() => onChange("list")}>{copy.table}</Button>
</div>
