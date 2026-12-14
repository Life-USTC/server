import { MAX_FILE_SIZE_BYTES } from "@/features/uploads/lib/upload-utils";
import { apiClient, extractApiErrorMessage } from "@/lib/api/client";
import { viewerHeaders } from "@/lib/api/expected-viewer";
import {
  uploadCompleteResponseSchema,
  uploadCreateResponseSchema,
} from "@/lib/api/schemas/uploads-response-schemas";
import type { CommentDraft } from "./comment-panel-default-state";
import {
  appendMarkdown,
  attachmentMarkdown,
  formatUploadSize,
} from "./comment-ui";
import type { getCommentsCopy } from "./comments-copy";

type Copy = ReturnType<typeof getCommentsCopy>;

function uploadError(copy: Copy, response: Response, error?: unknown) {
  if (response.status === 401) return copy.comments.draftSignedOut;
  if (response.status === 409) return copy.comments.draftAccountChanged;
  if (
    response.status === 400 &&
    extractApiErrorMessage(error) === "Quota exceeded"
  )
    return copy.uploads.toastQuotaExceededDescription;
  return copy.uploads.toastUploadErrorDescription;
}

export async function uploadCommentFile(
  file: File,
  draft: CommentDraft,
  viewerId: string,
  copy: Copy,
  lifetime: AbortSignal,
) {
  if (file.size > MAX_FILE_SIZE_BYTES) {
    draft.error = copy.uploads.toastFileTooLargeDescription.replace(
      "{size}",
      formatUploadSize(MAX_FILE_SIZE_BYTES),
    );
    return;
  }
  const contentType = file.type || "application/octet-stream";
  const headers = viewerHeaders(viewerId);
  const token = `![${copy.uploads.uploading} ${file.name}](upload-${crypto.randomUUID()})`;
  draft.uploading ??= { controller: new AbortController(), count: 0 };
  const group = draft.uploading;
  group.count++;
  const signal = AbortSignal.any([lifetime, group.controller.signal]);
  draft.error = "";
  const original = draft.body;
  const pending = appendMarkdown(token, original);
  draft.body = pending;
  let markdown = "";
  try {
    // Reservation checks current usage including pending uploads. A cached
    // listing can reject a valid file after the owner frees space elsewhere.
    const start = await apiClient.POST("/api/workspace/uploads", {
      headers,
      signal,
      body: { filename: file.name, contentType, size: file.size },
    });
    if (!start.response.ok) {
      draft.error = uploadError(copy, start.response, start.error);
      return;
    }
    const { key, url } = uploadCreateResponseSchema.parse(start.data);
    const written = await fetch(url, {
      method: "PUT",
      headers: { ...headers, "Content-Type": contentType },
      body: file,
      signal,
    });
    if (!written.ok) {
      draft.error = uploadError(copy, written);
      return;
    }
    const finish = await apiClient.POST("/api/workspace/uploads/complete", {
      headers,
      signal,
      body: { key, filename: file.name, contentType },
    });
    if (!finish.response.ok) {
      draft.error = uploadError(copy, finish.response, finish.error);
      return;
    }
    const { upload } = uploadCompleteResponseSchema.parse(finish.data);
    signal.throwIfAborted();
    draft.files.push({
      id: upload.id,
      filename: upload.filename,
      size: upload.size,
    });
    markdown = attachmentMarkdown(file, upload);
    return upload.filename;
  } catch {
    if (!signal.aborted) draft.error = copy.uploads.toastUploadErrorDescription;
  } finally {
    draft.body =
      !markdown && draft.body === pending
        ? original
        : draft.body.replace(token, () => markdown);
    if (--group.count === 0) draft.uploading = null;
  }
}
