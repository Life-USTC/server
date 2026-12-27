import * as z from "zod";
import { sanitizeFilename } from "@/features/uploads/lib/upload-utils";
import {
  deleteOwnedUpload,
  listUploadPage,
  renameOwnedUpload,
} from "@/features/uploads/server/upload-service";
import { attributionFromMcpAuthInfo } from "@/lib/audit/principal-attribution";
import type { McpToolRegistrar } from "@/lib/mcp/tool-descriptors";
import { hasAsciiControlCharacters } from "@/lib/text/ascii-control-characters";
import { mcpModeInputSchema } from "../_shared/helpers";
import { ownedJsonTools } from "../_shared/owned-tools";

const uploadIdInputSchema = z.string().trim().min(1);
const filenameControlCharacterMessage =
  "Filename contains unsupported control characters";
const uploadFilenameInputSchema = z
  .string()
  .trim()
  .min(1)
  .max(255)
  .refine((filename) => !hasAsciiControlCharacters(filename), {
    message: filenameControlCharacterMessage,
  })
  .refine((filename) => sanitizeFilename(filename).length > 0, {
    message: "Filename required",
  });

type UploadMutationError = {
  error: "forbidden" | "not_found" | "storage_delete_failed" | "suspended";
  reason?: string | null;
};

const uploadMutationMessages = {
  forbidden: { message: "Forbidden" },
  not_found: {
    message: "Upload not found",
    hint: "Use workspace_upload_list to confirm the upload id before changing it.",
  },
  storage_delete_failed: {
    message: "Failed to delete upload object",
    hint: "The upload metadata was kept so the deletion can be retried.",
  },
  suspended: { message: "Suspended" },
} satisfies Record<
  UploadMutationError["error"],
  { message: string; hint?: string }
>;

function uploadMutationFailure({ error, reason }: UploadMutationError) {
  return {
    success: false,
    error,
    ...uploadMutationMessages[error],
    ...(error === "suspended" && { reason: reason ?? null }),
  };
}

export function registerUploadTools(server: McpToolRegistrar) {
  const tool = ownedJsonTools(server);
  tool(
    "workspace_upload_list",
    "List the current user's comment attachment uploads with page/limit pagination, quota, and upload limits. Does not stream file contents.",
    {
      page: z.number().int().min(1).default(1),
      limit: z.number().int().min(1).max(100).default(20),
      mode: mcpModeInputSchema,
    },
    (userId, { page, limit }) =>
      listUploadPage(userId, { page, pageSize: limit }),
  );
  tool(
    "workspace_upload_rename",
    "Rename one upload owned by the current user. Requires an unsuspended signed-in user.",
    {
      id: uploadIdInputSchema,
      filename: uploadFilenameInputSchema,
      mode: mcpModeInputSchema,
    },
    async (userId, { id, filename }) => {
      const result = await renameOwnedUpload({
        id,
        filename: sanitizeFilename(filename),
        userId,
      });
      return result.ok
        ? { success: true, upload: result.upload }
        : uploadMutationFailure(result);
    },
  );
  tool(
    "workspace_upload_delete",
    "Delete one upload owned by the current user after removing its backing object. Requires an unsuspended signed-in user.",
    { id: uploadIdInputSchema, mode: mcpModeInputSchema },
    async (userId, { id }, auth) => {
      const result = await deleteOwnedUpload({
        audit: { ...(auth && attributionFromMcpAuthInfo(auth)), source: "mcp" },
        id,
        userId,
      });
      return result.ok
        ? {
            success: true,
            deletedId: result.deletedId,
            deletedSize: result.deletedSize,
          }
        : uploadMutationFailure(result);
    },
  );
}
