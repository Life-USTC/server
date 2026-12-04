<script lang="ts">
import PageHeader from "#lib/components/PageHeader.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import type { AdminModerationCopy } from "./admin-moderation-page-types";

export let title: string;
export let copy: AdminModerationCopy;
export let isRefreshing: boolean;
export let refreshQueue: () => void | Promise<void>;
</script>

<PageHeader {title}>
  {#snippet actions()}
    <Button
      class="w-full sm:w-auto"
      disabled={isRefreshing}
      variant="outline"
      onclick={refreshQueue}
    >
      {isRefreshing ? copy.refreshingQueue : copy.refreshQueue}
    </Button>
  {/snippet}
</PageHeader>
