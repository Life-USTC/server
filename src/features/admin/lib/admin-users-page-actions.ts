import {
  type ConfirmationFailure,
  rejected,
} from "#lib/browser/confirmation.js";
import { apiClient, apiErrorMessage } from "@/lib/api/client";
import type {
  AdminUserRow,
  AdminUsersCopy,
} from "../components/admin-user-types";

type ProfilePatch = {
  name?: string;
  username?: string | null;
  isAdmin?: boolean;
};

export function profileChanges(
  initial: AdminUserRow,
  name: string,
  username: string,
  isAdmin: boolean,
) {
  // Another session may have changed any field this editor left untouched.
  const fields: ProfilePatch = {};
  if (name.trim() !== (initial.name ?? "").trim()) fields.name = name.trim();
  if (username.trim() !== (initial.username ?? "").trim())
    fields.username = username.trim() || null;
  if (isAdmin !== initial.isAdmin) fields.isAdmin = isAdmin;
  return fields;
}

export type UserChange =
  | { kind: "update"; fields: ProfilePatch }
  | { kind: "suspend"; expiresAt?: string; reason: string }
  | { kind: "lift" };

type Suspension = NonNullable<AdminUserRow["activeSuspension"]> & {
  userId: string;
  liftedAt: string | null;
};

export async function changeAdminUser(
  user: AdminUserRow,
  change: UserChange,
  copy: AdminUsersCopy,
  signal: AbortSignal,
): Promise<{ user: AdminUserRow } | ConfirmationFailure> {
  if (change.kind === "update") {
    const result = await apiClient.PATCH<{ user: AdminUserRow }>(
      `/api/admin/users/${encodeURIComponent(user.id)}`,
      {
        body: change.fields,
        signal,
      },
    );
    if (!result.response.ok) {
      return rejected(
        result.response.status,
        apiErrorMessage(result.error, copy.updateFailed),
      );
    }
    const saved = result.data?.user;
    const { isAdmin, name, username } = change.fields;
    if (
      saved?.id !== user.id ||
      typeof saved.isAdmin !== "boolean" ||
      (isAdmin !== undefined && saved.isAdmin !== isAdmin) ||
      (name !== undefined && saved.name !== name) ||
      (username !== undefined && saved.username !== username)
    ) {
      return "unconfirmed";
    }
    return { user: { ...user, ...saved } };
  }

  const id = user.activeSuspension?.id;
  if (change.kind === "lift" && !id) return { error: copy.liftFailed };
  const result =
    change.kind === "lift"
      ? await apiClient.PATCH<{ suspension: Suspension }>(
          `/api/admin/suspensions/${encodeURIComponent(id ?? "")}`,
          { signal },
        )
      : await apiClient.POST<{ suspension: Suspension }>(
          "/api/admin/suspensions",
          {
            body: {
              userId: user.id,
              reason: change.reason.trim() || undefined,
              expiresAt: change.expiresAt,
            },
            signal,
          },
        );
  if (!result.response.ok) {
    const fallback =
      change.kind === "lift" ? copy.liftFailed : copy.suspendFailed;
    return rejected(
      result.response.status,
      apiErrorMessage(result.error, fallback),
    );
  }

  const saved = result.data?.suspension;
  if (!saved?.id || saved.userId !== user.id) return "unconfirmed";
  if (change.kind === "lift") {
    if (saved.id !== id || !saved.liftedAt) return "unconfirmed";
    return { user: { ...user, activeSuspension: null } };
  }
  if (saved.liftedAt !== null) return "unconfirmed";
  return {
    user: {
      ...user,
      activeSuspension: { id: saved.id, expiresAt: saved.expiresAt },
    },
  };
}
