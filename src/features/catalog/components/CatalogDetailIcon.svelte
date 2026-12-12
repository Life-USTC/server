<script lang="ts" module>
import BookOpen from "@lucide/svelte/icons/book-open";
import GraduationCap from "@lucide/svelte/icons/graduation-cap";
import MapPinned from "@lucide/svelte/icons/map-pinned";
import UserRound from "@lucide/svelte/icons/user-round";

const icons = new Map([
  ["courses", BookOpen],
  ["sections", GraduationCap],
  ["rooms", MapPinned],
  ["teachers", UserRound],
]);
</script>

<script lang="ts">
let { href }: { href: string } = $props();
const collection = $derived(/^\/catalog\/([^/]+)\/[^/?#]+/.exec(href)?.[1]);
const Icon = $derived(collection && icons.get(collection));
</script>

{#if Icon}<Icon aria-hidden="true" class="me-1 inline size-4 shrink-0 align-[-0.125em]" />{/if}
