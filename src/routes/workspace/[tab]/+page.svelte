<script lang="ts">
import WorkspacePageController from "@/features/workspace/components/WorkspacePageController.svelte";
import type { ActionData, PageData } from "./$types";
export let data: PageData;
export let form: ActionData | undefined = undefined;
</script>



{#key data.navStats?.user.id}
  <WorkspacePageController {data} {form} />
{/key}
