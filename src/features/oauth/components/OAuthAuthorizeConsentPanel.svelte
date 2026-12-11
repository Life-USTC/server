<script lang="ts">
import CheckCircle from "@lucide/svelte/icons/check-circle";
import { Button } from "#lib/components/ui/button/index.js";
import { oauthScopeCountLabel } from "@/features/admin/lib/oauth-controller";
import OAuthScopesPicker from "@/features/oauth/components/OAuthScopesPicker.svelte";
import { buildOAuthScopesPickerCopy } from "@/features/oauth/lib/oauth-scopes-picker-copy";
import { enhance, type SubmitFunction } from "$app/forms";

export let copy: Record<string, string>;
export let locale: string = "zh-cn";
export let oauthQuery: string;
export let scope: string;
export let scopes: Array<{ label: string; value: string }>;

let previousQuery: string | undefined;
let selectedScopes: string[] = [];
let pendingDecision: "allow" | "deny" | null = null;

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

$: {
  if (oauthQuery !== previousQuery) {
    previousQuery = oauthQuery;
    selectedScopes = scopes.map((scopeItem) => scopeItem.value);
  }
}

$: scopesPickerCopy = buildOAuthScopesPickerCopy(copy, {
  hint: copy.consentScopeHint,
  selectedCountLabel: oauthScopeCountLabel(selectedScopes.length, locale),
  title: copy.scopesLabel,
});

$: selectedScopeValue = selectedScopes.join(" ");
$: canAllow = scopes.length === 0 || selectedScopes.length > 0;
</script>

{#if scopes.length > 0}
  <OAuthScopesPicker
    copy={scopesPickerCopy}
    idPrefix="oauth-consent-scope"
    items={scopes}
    selectedScopes={selectedScopes}
    onSelectedChange={(next) => {
      selectedScopes = next;
    }}
  />
{:else}
  <p class="text-muted-foreground text-sm">{copy.consentNoScopes}</p>
{/if}

<div class="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
  <form class="min-w-0 sm:min-w-28" method="POST" action="?/consent" use:enhance={consentAction("deny")}>
    <input type="hidden" name="accept" value="false" />
    <input type="hidden" name="scope" value={scope} />
    <input type="hidden" name="oauthQuery" value={oauthQuery} />
    <Button loading={pendingDecision === "deny"} class="w-full" disabled={Boolean(pendingDecision)} type="submit" variant="outline">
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
    <Button loading={pendingDecision === "allow"} icon={CheckCircle} class="w-full" disabled={!canAllow || Boolean(pendingDecision)} type="submit">
      {copy.allow}
    </Button>
  </form>
</div>
