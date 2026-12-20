<script lang="ts">
import { Badge } from "#lib/components/ui/badge/index.js";
import type { youngEventStatus } from "../lib/young-event-status";

let { status }: { status: ReturnType<typeof youngEventStatus> } = $props();
</script>

<Badge
  variant={status.token ? `status-${status.token}` : "outline"}
  data-status-token={status.token}
  class="h-auto max-w-full whitespace-normal wrap-anywhere"
>{status.label}</Badge>
