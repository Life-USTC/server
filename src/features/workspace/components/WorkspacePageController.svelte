<script lang="ts">
import CollectionPage from "#lib/components/CollectionPage.svelte";
import CollectionViewToggle from "#lib/components/CollectionViewToggle.svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import { isSignedWorkspaceData } from "@/features/workspace/lib/workspace-controller-type-guards";
import type { WorkspaceActionData } from "@/features/workspace/lib/workspace-controller-types";
import { hasWorkspaceSubscriptions } from "@/features/workspace/lib/workspace-subscription-state";
import WorkspaceTaskAddButton from "./WorkspaceTaskAddButton.svelte";
import type { WorkspaceTabView } from "./workspace-tab-view";

type CollectionView = "cards" | "list";

interface Props {
  data: WorkspaceTabView;
  form?: WorkspaceActionData;
}

let { data, form = undefined }: Props = $props();

let showCreateHomework = $state(false);
let showCreateTodo = $state(false);
let homeworkView = $state<CollectionView>("cards");
let examView = $state<CollectionView>("cards");
const actionError = $derived(form?.error ?? "");
const signedData = $derived(isSignedWorkspaceData(data) ? data : null);
const actions = $derived.by(() => {
  if (!signedData) return null;
  if (signedData.tab === "todos") return signedData;
  if (!hasWorkspaceSubscriptions(signedData)) return null;
  if (signedData.tab === "homeworks" && signedData.homeworks) return signedData;
  if (signedData.tab === "exams") return signedData;
  return null;
});
</script>

<svelte:head><title>{data.mainContentLabel} - Life@USTC</title></svelte:head>

{#snippet pageActions()}
  {#if actions?.tab === "todos"}
    <WorkspaceTaskAddButton
      label={actions.copy.todos.addButton}
      onclick={() => { showCreateTodo = true; }}
    />
  {:else if actions?.tab === "homeworks"}
    <CollectionViewToggle
      view={homeworkView}
      copy={actions.copy.common.collectionView}
      onChange={(view) => { homeworkView = view; }}
    />
    <WorkspaceTaskAddButton
      compact
      disabled={actions.homeworkCapabilities?.canWriteShared !== true}
      label={actions.copy.homeworks.addButton}
      onclick={() => { showCreateHomework = true; }}
    />
  {:else if actions?.tab === "exams"}
    <CollectionViewToggle view={examView} copy={actions.copy.common.collectionView} onChange={(view) => { examView = view; }} />
  {/if}
{/snippet}

<CollectionPage
  density="compact"
  titleClass={actions && actions.tab !== "exams" ? "flex min-h-11 items-center md:min-h-8" : undefined}
  actionsClass={actions ? "w-auto justify-end gap-1.5 self-center" : undefined}
  actions={actions ? pageActions : undefined}
  panel={false}
  title={data.signedIn ? data.mainContentLabel : undefined}
>

  {#if actionError}
    <Alert.Message variant="destructive">{actionError}</Alert.Message>
  {/if}

  {#if signedData}
    {#if signedData.tab === "todos"}
      <signedData.Component {signedData} bind:showCreateTodo />
    {:else if signedData.tab === "homeworks" && signedData.homeworks}
      <signedData.Component
        view={homeworkView}
        {signedData}
        bind:showCreateHomework
      />
    {:else if signedData.tab === "exams" && signedData.subscriptions}
      <signedData.Component {signedData} view={examView} />
    {:else if signedData.tab === "subscriptions" && signedData.subscriptions}
      <signedData.Component {signedData} />
    {:else if signedData.tab === "calendar"}
      <signedData.Component {signedData} />
    {/if}
  {:else if data.signedIn && data.userMissing && data.tab !== "overview"}
    <Alert.Message>{data.copy.common.userNotFound}</Alert.Message>
  {/if}
</CollectionPage>
