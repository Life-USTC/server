import { type ApiOptions, type ApiResult, apiClient } from "@/lib/api/client";
import { viewerHeaders } from "@/lib/api/expected-viewer";
import { rejected, runConfirmation } from "@/lib/browser/confirmation";
import { commentTargetPayload } from "./comment-panel-target-data";
import type { CommentTargetOption } from "./comment-ui";
import type { CommentsCopy } from "./comments-copy";

type Draft = {
  body: string;
  isAnonymous: boolean;
  visibility: string;
  attachmentIds: string[];
};

export type CommentChange =
  | {
      kind: "new" | "reply";
      target: CommentTargetOption;
      parentId: string | null;
      draft: Draft;
    }
  | { kind: "edit"; id: string; draft: Draft }
  | { kind: "delete"; id: string }
  | { kind: "reaction"; id: string; type: string; remove: boolean };

type Receipt = { id?: string; success?: boolean; comment?: { id?: string } };
const path = "/api/community/comments";

function send(
  change: CommentChange,
  options: ApiOptions,
): Promise<ApiResult<Receipt>> {
  switch (change.kind) {
    case "new":
    case "reply":
      return apiClient.POST(path, {
        ...options,
        body: {
          ...commentTargetPayload(change.target.type, change.target),
          ...change.draft,
          parentId: change.parentId,
        },
      });
    case "edit":
      return apiClient.PATCH(`${path}/${encodeURIComponent(change.id)}`, {
        ...options,
        body: change.draft,
      });
    case "delete":
      return apiClient.DELETE(
        `${path}/${encodeURIComponent(change.id)}`,
        options,
      );
    case "reaction": {
      const url = `${path}/${encodeURIComponent(change.id)}/reactions`;
      return change.remove
        ? apiClient.DELETE(url, {
            ...options,
            params: { query: { type: change.type } },
          })
        : apiClient.POST(url, { ...options, body: { type: change.type } });
    }
  }
}

export async function changeComment(
  change: CommentChange,
  viewerId: string,
  copy: CommentsCopy,
  lifetime: AbortSignal,
) {
  let id = "";
  const outcome = await runConfirmation(async (timeout) => {
    const { data, response } = await send(change, {
      headers: viewerHeaders(viewerId),
      signal: AbortSignal.any([lifetime, timeout]),
    });
    if (response.redirected) return "unconfirmed";
    if (response.status === 401) return { error: copy.draftSignedOut };
    if (response.status === 409) return { error: copy.draftAccountChanged };
    if (!response.ok) return rejected(response.status, copy.changeFailed);
    if ("id" in change) {
      if (
        data?.success !== true ||
        (change.kind === "edit" && data.comment?.id !== change.id)
      )
        return "unconfirmed";
      id = change.id;
    } else {
      if (typeof data?.id !== "string" || !data.id.trim()) return "unconfirmed";
      id = data.id;
    }
    return "confirmed";
  });
  if (outcome === "confirmed") return { ok: true, id } as const;
  return {
    ok: false,
    error: outcome === "unconfirmed" ? copy.changeUnconfirmed : outcome.error,
  } as const;
}
