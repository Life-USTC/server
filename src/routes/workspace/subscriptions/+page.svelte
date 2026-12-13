<script lang="ts">
import WorkspacePageController from "@/features/workspace/components/WorkspacePageController.svelte";
import type { PageProps } from "./$types";

let { data, form }: PageProps = $props();
</script>

{#key data.navStats?.user.id}
  <WorkspacePageController {data} {form} />
{/key}
