<script lang="ts">
import { Badge } from "#lib/components/ui/badge/index.js";
import type { youngEventStatus } from "../lib/young-event-status";

let { status }: { status: ReturnType<typeof youngEventStatus> } = $props();
</script>

<span class="inline-flex min-w-0 max-w-full flex-wrap items-center gap-x-2 gap-y-1">
  <Badge
    variant={status.token ? `status-${status.token}` : "outline"}
    data-status-token={status.token}
    class="max-w-full whitespace-normal wrap-anywhere"
  >{status.phase}</Badge>
  {#if status.canRegister}
    <Badge variant="status-open" data-status-token="open">{status.signup}</Badge>
  {:else if status.signup}
    <span class="text-xs leading-5 text-muted-foreground wrap-anywhere">{status.signup}</span>
  {/if}
</span>
