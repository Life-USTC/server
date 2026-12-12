<script lang="ts">
import { untrack } from "svelte";
import { Button } from "#lib/components/ui/button/index.js";
import { Checkbox } from "#lib/components/ui/checkbox/index.js";
import {
  formatOAuthMessage,
  type getOAuthCopy,
} from "@/features/oauth/lib/oauth-copy";
import {
  groupOAuthConsentScopes,
  type OAuthScopeGroupId,
  type OAuthScopeListItem,
} from "@/features/oauth/lib/oauth-scope-groups";
import { isSensitiveOAuthScope } from "@/lib/oauth/scope-registry";
import { enhance, type SubmitFunction } from "$app/forms";

interface Props {
  copy: Pick<
    ReturnType<typeof getOAuthCopy>,
    | "allow"
    | "consentAllIdentityScopes"
    | "consentNoScopes"
    | "consentSelectionCount"
    | "consentSensitiveScope"
    | "deny"
    | "scopeGroup_sensitive"
    | "scopesLabel"
    | `scopeGroup_${OAuthScopeGroupId}`
  >;
  oauthQuery: string;
  scope: string;
  scopes: OAuthScopeListItem[];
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
const longList = $derived(scopes.length > 6);
const scopeSections = $derived(groupOAuthConsentScopes(scopes, longList));

function selectScopes(items: readonly OAuthScopeListItem[], checked: boolean) {
  const values = items.map((item) => item.value);
  const remaining = selectedScopes.filter((value) => !values.includes(value));
  selectedScopes = checked ? [...remaining, ...values] : remaining;
}
</script>

{#snippet scopeOption(item: OAuthScopeListItem)}
  {@const sensitive = isSensitiveOAuthScope(item.value)}
  <label for={`oauth-consent-${item.value}`} class="flex min-h-9 min-w-0 cursor-pointer items-start gap-2.5 py-1.5 text-sm leading-5">
    <Checkbox
      id={`oauth-consent-${item.value}`}
      class="mt-0.5"
      checked={selectedScopes.includes(item.value)}
      disabled={pendingDecision !== null}
      onCheckedChange={(checked) => selectScopes([item], checked)}
    />
    <span class={["min-w-0 [overflow-wrap:anywhere]", sensitive && "text-destructive-text"]}>
      {item.label}
    </span>
    {#if sensitive}
      <span class="ms-auto shrink-0 rounded border border-destructive/30 px-1 text-xs text-destructive-text">
        {copy.consentSensitiveScope}
      </span>
    {/if}
  </label>
{/snippet}

{#if scopes.length > 0}
  <section aria-labelledby="oauth-consent-permissions" class="grid min-w-0 gap-2">
    <div class="flex flex-wrap items-baseline justify-between gap-x-3">
      <h2 id="oauth-consent-permissions" class="font-medium text-sm">{copy.scopesLabel}</h2>
      {#if longList}
        <p aria-live="polite" class="text-muted-foreground text-xs tabular-nums">
          {formatOAuthMessage(copy.consentSelectionCount, {
            selected: String(selectedScopes.length),
            total: String(scopes.length),
          })}
        </p>
      {/if}
    </div>
    <!-- Keep the checkbox's hidden inputs within the scroll container. -->
    <div class={[
      "relative grid min-w-0",
      longList
        ? "max-h-[min(46dvh,24rem)] divide-y overflow-y-auto overscroll-contain rounded-md border [scrollbar-gutter:stable]"
        : "gap-2",
    ]}>
      {#each scopeSections as group (group.id)}
        {@const identityToggle = group.id === "identity" && group.items.length > 1}
        <div class={["min-w-0", longList && "px-3 py-2"]}>
          {#if identityToggle}
            {@const selectedCount = group.items.filter((item) => selectedScopes.includes(item.value)).length}
            <label for="oauth-consent-identity-all" class="flex min-h-9 cursor-pointer items-start gap-2.5 py-1.5 font-medium text-sm leading-5">
              <Checkbox
                id="oauth-consent-identity-all"
                class="mt-0.5"
                aria-controls="oauth-consent-identity-options"
                checked={selectedCount === group.items.length}
                indeterminate={selectedCount > 0 && selectedCount < group.items.length}
                disabled={pendingDecision !== null}
                onCheckedChange={(checked) => selectScopes(group.items, checked)}
              />
              {copy.consentAllIdentityScopes}
            </label>
          {:else if group.id !== "ungrouped"}
            <h3 class="text-muted-foreground text-xs font-medium">{copy[`scopeGroup_${group.id}`]}</h3>
          {/if}
          <div
            id={group.id === "identity" ? "oauth-consent-identity-options" : undefined}
            class={[
              "grid min-w-0",
              identityToggle && "ps-4",
              longList && group.items.length > 1 && "sm:grid-cols-2 sm:gap-x-3",
            ]}
          >
            {#each group.items as item (item.value)}
              {@render scopeOption(item)}
            {/each}
          </div>
        </div>
      {/each}
    </div>
  </section>
{:else}
  <p class="text-muted-foreground text-sm">{copy.consentNoScopes}</p>
{/if}

<div class="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
  <form class="min-w-0 sm:min-w-28" method="POST" action="?/consent" use:enhance={consentAction("deny")}>
    <input type="hidden" name="accept" value="false" />
    <input type="hidden" name="scope" value={scope} />
    <input type="hidden" name="oauthQuery" value={oauthQuery} />
    <Button loading={pendingDecision === "deny"} class="min-h-11 w-full md:min-h-11" disabled={Boolean(pendingDecision)} type="submit" variant="outline">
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
    <Button loading={pendingDecision === "allow"} class="min-h-11 w-full md:min-h-11" disabled={!canAllow || Boolean(pendingDecision)} type="submit">
      {copy.allow}
    </Button>
  </form>
</div>
