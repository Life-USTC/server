<script lang="ts">
import CollectionPage from "#lib/components/CollectionPage.svelte";
import FeatureDirectory from "#lib/components/shell/FeatureDirectory.svelte";
import type { PageData } from "./$types";

let { data }: { data: PageData } = $props();
</script>
<svelte:head><title>{data.copy.shell.primaryDestinations.directory} · Life@USTC</title></svelte:head>
<CollectionPage title={data.copy.shell.primaryDestinations.directory} panel={false}>
  <FeatureDirectory copy={data.copy} publicOnly groupFilter={["courses", "activities", "campus"]}
    searchId="campus-feature-search" signInCallbackUrl="/campus" />
</CollectionPage>
