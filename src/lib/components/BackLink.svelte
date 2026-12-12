<script lang="ts">
import ArrowLeft from "@lucide/svelte/icons/arrow-left";
import { Button } from "#lib/components/ui/button/index.js";

let { href, label }: { href: string; label: string } = $props();
</script>

<nav aria-label={label}>
  <Button {href} variant="ghost" icon={ArrowLeft}>{label}</Button>
</nav>
