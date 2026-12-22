import { activeOAuthUserGrant } from "@/generated/prisma/sql/activeOAuthUserGrant";
import { withRuntimeDatabaseAdapter } from "@/lib/db/prisma-adapter";
import { typedStatement } from "@/lib/db/typed-statement";
import { OAUTH_REFRESH_REPLAY_TOMBSTONE_SCOPE } from "@/lib/oauth/constants";

export type OAuthUserGrantIdentity = {
  clientId: string;
  userId: string;
};

export type OAuthUserGrantEvidence = {
  grantId?: string;
  requireGrantBinding?: boolean;
  scopes?: readonly string[];
};

export type ActiveOAuthUserGrant =
  | { kind: "consent"; consentId: string; grantId: string }
  | { kind: "trusted" };

/**
 * Resource-bound access tokens are stateless JWTs, so signature verification
 * alone cannot observe a user revoking an OAuth application.
 *
 * Keep this check uncached: revocation is expected to take effect on the next
 * protected request. Database failures intentionally reject the request.
 */
export async function resolveActiveOAuthUserGrant({
  clientId,
  grantId,
  requireGrantBinding = false,
  scopes = [],
  userId,
}: OAuthUserGrantIdentity &
  OAuthUserGrantEvidence): Promise<ActiveOAuthUserGrant | null> {
  if (!clientId || !userId) return null;

  // One live snapshot observes client, consent generation, user and replay
  // revocation together, without initializing the auth ORM on every request.
  return withRuntimeDatabaseAdapter("auth", async (adapter) => {
    const result = await adapter.queryRaw(
      typedStatement(
        activeOAuthUserGrant(
          clientId,
          userId,
          grantId || null,
          [...scopes],
          requireGrantBinding,
          OAUTH_REFRESH_REPLAY_TOMBSTONE_SCOPE,
        ),
        [
          { scalarType: "string", arity: "scalar" },
          { scalarType: "string", arity: "scalar" },
          { scalarType: "string", arity: "scalar" },
          { scalarType: "string", arity: "list" },
          { scalarType: "boolean", arity: "scalar" },
          { scalarType: "string", arity: "scalar" },
        ],
      ),
    );
    const row = result.rows[0];
    if (!row) return null;
    // The CASE admits a nontrusted row only when its unique consent exists.
    const [trusted, consentId, currentGrantId] = row;
    if (trusted === true) return { kind: "trusted" };
    if (
      trusted !== false ||
      typeof consentId !== "string" ||
      typeof currentGrantId !== "string"
    ) {
      throw new Error("Invalid active OAuth user grant row");
    }
    return { kind: "consent", consentId, grantId: currentGrantId };
  });
}

export async function hasActiveOAuthUserGrant(
  input: OAuthUserGrantIdentity & OAuthUserGrantEvidence,
): Promise<boolean> {
  return Boolean(await resolveActiveOAuthUserGrant(input));
}
