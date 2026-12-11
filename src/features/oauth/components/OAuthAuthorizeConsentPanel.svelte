<script lang="ts">
import { untrack } from "svelte";
import { Button } from "#lib/components/ui/button/index.js";
import { Checkbox } from "#lib/components/ui/checkbox/index.js";
import type { getOAuthCopy } from "@/features/oauth/lib/oauth-copy";
import { enhance, type SubmitFunction } from "$app/forms";

interface Props {
  copy: Pick<
    ReturnType<typeof getOAuthCopy>,
    "allow" | "consentNoScopes" | "deny" | "scopesLabel"
  >;
  oauthQuery: string;
  scope: string;
  scopes: Array<{ label: string; value: string }>;
}

let { copy, oauthQuery, scope, scopes }: Props = $props();
let selectedScopes = $state(untrack(() => scopes.map((item) => item.value)));
let pendingDecision = $state<"allow" | "deny" | null>(null);

function consentAction(decision: "allow" | "deny"): SubmitFunction {
  return () => {
    pendingDecision = decision;
    return async ({ update }) => {
      try {
        await update({ navigate: false, reset: false });
      } finally {
        pendingDecision = null;
      }
    };
  };
}

const selectedScopeValue = $derived(selectedScopes.join(" "));
const canAllow = $derived(scopes.length === 0 || selectedScopes.length > 0);
</script>

{#if scopes.length > 0}
  <fieldset class="grid min-w-0 gap-0.5">
    <legend class="mb-1 font-medium text-sm">{copy.scopesLabel}</legend>
    {#each scopes as item (item.value)}
      <label for={`oauth-consent-${item.value}`} class="flex min-h-9 min-w-0 cursor-pointer items-center gap-2.5 py-1.5 text-sm">
        <Checkbox
          id={`oauth-consent-${item.value}`}
          checked={selectedScopes.includes(item.value)}
          disabled={pendingDecision !== null}
          onCheckedChange={(checked) => {
            selectedScopes = checked
              ? [...selectedScopes, item.value]
              : selectedScopes.filter((value) => value !== item.value);
          }}
        />
        <span class="min-w-0 [overflow-wrap:anywhere]">{item.label}</span>
      </label>
    {/each}
  </fieldset>
{:else}
  <p class="text-muted-foreground text-sm">{copy.consentNoScopes}</p>
{/if}

<div class="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
  <form class="min-w-0 sm:min-w-28" method="POST" action="?/consent" use:enhance={consentAction("deny")}>
    <input type="hidden" name="accept" value="false" />
    <input type="hidden" name="scope" value={scope} />
    <input type="hidden" name="oauthQuery" value={oauthQuery} />
    <Button loading={pendingDecision === "deny"} class="min-h-11 w-full" disabled={Boolean(pendingDecision)} type="submit" variant="outline">
      {copy.deny}
    </Button>
  </form>
  <form class="min-w-0 sm:min-w-28" method="POST" action="?/consent" use:enhance={consentAction("allow")}>
    <input type="hidden" name="accept" value="true" />
    <input type="hidden" name="scope" value={selectedScopeValue || scope} />
    <input type="hidden" name="scopeSelectionEnabled" value="true" />
    {#each selectedScopes as selectedScope (selectedScope)}
      <input type="hidden" name="scopes" value={selectedScope} />
    {/each}
    <input type="hidden" name="oauthQuery" value={oauthQuery} />
    <Button loading={pendingDecision === "allow"} class="min-h-11 w-full" disabled={!canAllow || Boolean(pendingDecision)} type="submit">
      {copy.allow}
    </Button>
  </form>
</div>
