<script lang="ts">
import ModelIcon from "#lib/components/ModelIcon.svelte";
import type { ModelIconName } from "#lib/model-icons.js";

const models = new Map<string, ModelIconName>([
  ["courses", "course"],
  ["sections", "section"],
  ["rooms", "room"],
  ["teachers", "teacher"],
]);

let { href }: { href: string } = $props();
const collection = $derived(/^\/catalog\/([^/?#]+)\/[^/?#]+/.exec(href)?.[1]);
const model = $derived(collection && models.get(collection));
</script>

{#if model}<ModelIcon {model} />{/if}
