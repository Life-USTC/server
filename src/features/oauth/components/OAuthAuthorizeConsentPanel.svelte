<script lang="ts">
import { untrack } from "svelte";
import { Button } from "#lib/components/ui/button/index.js";
import { Checkbox } from "#lib/components/ui/checkbox/index.js";
import {
  formatOAuthMessage,
  type getOAuthCopy,
} from "@/features/oauth/lib/oauth-copy";
import {
  groupOAuthScopeItems,
  type OAuthScopeGroupId,
  type OAuthScopeListItem,
} from "@/features/oauth/lib/oauth-scope-groups";
import { enhance, type SubmitFunction } from "$app/forms";

interface Props {
  copy: Pick<
    ReturnType<typeof getOAuthCopy>,
    | "allow"
    | "consentNoScopes"
    | "consentSelectionCount"
    | "deny"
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
const groupedScopes = $derived(
  scopes.length > 6 ? groupOAuthScopeItems(scopes) : [],
);
</script>

{#snippet scopeOption(item: OAuthScopeListItem)}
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
{/snippet}

{#if scopes.length > 0}
  <section aria-labelledby="oauth-consent-permissions" class="grid min-w-0 gap-2">
    <div class="flex flex-wrap items-baseline justify-between gap-x-3">
      <h2 id="oauth-consent-permissions" class="font-medium text-sm">{copy.scopesLabel}</h2>
      {#if groupedScopes.length}
        <p aria-live="polite" class="text-muted-foreground text-xs tabular-nums">
          {formatOAuthMessage(copy.consentSelectionCount, {
            selected: String(selectedScopes.length),
            total: String(scopes.length),
          })}
        </p>
      {/if}
    </div>
    {#if groupedScopes.length}
      <!-- Keep the checkbox's hidden inputs within the scroll container. -->
      <div class="relative grid max-h-[min(46dvh,24rem)] min-w-0 divide-y overflow-y-auto overscroll-contain rounded-md border [scrollbar-gutter:stable]">
        {#each groupedScopes as group (group.id)}
          <div class="min-w-0 px-3 py-2">
            <h3 class="text-muted-foreground text-xs font-medium">{copy[`scopeGroup_${group.id}`]}</h3>
            <div class="grid min-w-0 sm:grid-cols-2 sm:gap-x-3">
              {#each group.items as item (item.value)}
                {@render scopeOption(item)}
              {/each}
            </div>
          </div>
        {/each}
      </div>
    {:else}
      <div class="grid min-w-0 gap-0.5">
        {#each scopes as item (item.value)}
          {@render scopeOption(item)}
        {/each}
      </div>
    {/if}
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
