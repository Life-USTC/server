<script lang="ts">
import CollectionPage from "#lib/components/CollectionPage.svelte";
import CollectionViewToggle from "#lib/components/CollectionViewToggle.svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import { isSignedWorkspaceData } from "@/features/workspace/lib/workspace-controller-type-guards";
import {
  type WorkspaceActionData,
  type WorkspacePageData,
} from "@/features/workspace/lib/workspace-controller-types";
import { hasWorkspaceSubscriptions } from "@/features/workspace/lib/workspace-subscription-state";
import WorkspaceTaskAddButton from "./WorkspaceTaskAddButton.svelte";
import type { WorkspaceTabView } from "./workspace-tab-view";

type CollectionView = "cards" | "list";

interface Props {
  data: WorkspacePageData & { panel: WorkspaceTabView };
  form?: WorkspaceActionData;
}

let { data, form = undefined }: Props = $props();
const panel = $derived(data.panel);

let showCreateHomework = $state(false);
let showCreateTodo = $state(false);
let homeworkView = $state<CollectionView>("cards");
let examView = $state<CollectionView>("cards");
let copy = $derived(data.copy);
let actionError = $derived(form?.error ?? "");
let commonCopy = $derived(copy.common);
let homeworksCopy = $derived(copy.homeworks);
let todosCopy = $derived(copy.todos);
let pageTitle = $derived(
  data.signedIn && data.mainContentLabel
    ? data.mainContentLabel
    : copy.metadata.home,
);

const signedData = $derived(isSignedWorkspaceData(data) ? data : null);
const showHomeworkActions = $derived(
  signedData?.tab === "homeworks" &&
    Boolean(signedData.homeworks) &&
    hasWorkspaceSubscriptions(signedData),
);
const showExamActions = $derived(
  signedData?.tab === "exams" && hasWorkspaceSubscriptions(signedData),
);
const showCollectionActions = $derived(
  signedData?.tab === "todos" || showHomeworkActions || showExamActions,
);
</script>

<svelte:head><title>{pageTitle} - Life@USTC</title></svelte:head>

{#snippet pageActions()}
  {#if signedData?.tab === "todos"}
    <WorkspaceTaskAddButton
      label={todosCopy.addButton}
      onclick={() => { showCreateTodo = true; }}
    />
  {:else if showHomeworkActions}
    <CollectionViewToggle
      view={homeworkView}
      copy={commonCopy.collectionView}
      onChange={(view) => { homeworkView = view; }}
    />
    <WorkspaceTaskAddButton
      compact
      disabled={signedData?.homeworkCapabilities?.canWriteShared !== true}
      label={homeworksCopy.addButton}
      onclick={() => { showCreateHomework = true; }}
    />
  {:else if showExamActions}
    <CollectionViewToggle view={examView} copy={commonCopy.collectionView} onChange={(view) => { examView = view; }} />
  {/if}
{/snippet}

<CollectionPage
  density="compact"
  titleClass={showHomeworkActions || signedData?.tab === "todos" ? "flex min-h-11 items-center md:min-h-8" : undefined}
  actionsClass={showCollectionActions ? "w-auto justify-end gap-1.5 self-center" : undefined}
  actions={showCollectionActions ? pageActions : undefined}
  panel={false}
  title={data.signedIn && data.mainContentLabel ? data.mainContentLabel : undefined}
>

  {#if actionError}
    <Alert.Message variant="destructive">{actionError}</Alert.Message>
  {/if}

  {#if signedData}
    {#if panel?.tab === "todos"}
      {#key signedData.navStats.user.id}
        <panel.Component {signedData} bind:showCreateTodo />
      {/key}
    {:else if panel?.tab === "homeworks" && signedData.homeworks}
      {#key signedData.navStats.user.id}
        <panel.Component
          view={homeworkView}
          {signedData}
          bind:showCreateHomework
        />
      {/key}
    {:else if panel?.tab === "exams" && signedData.subscriptions}
      <panel.Component {signedData} view={examView} />
    {:else if panel?.tab === "subscriptions" && signedData.subscriptions}
      <panel.Component {signedData} />
    {:else if panel?.tab === "calendar"}
      {#key signedData.navStats.user.id}
        <panel.Component {signedData} />
      {/key}
    {/if}
  {:else if data.signedIn && data.userMissing}
    <Alert.Message>{commonCopy.userNotFound}</Alert.Message>
  {/if}
</CollectionPage>
