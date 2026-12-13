export const uploadListUrl = "/api/workspace/uploads";

export type UploadOutcome = "rejected" | "saved" | "unconfirmed";

export async function changeUpload(
  upload: { id: string; size: number },
  change: { action: "rename"; filename: string } | { action: "delete" },
  signal: AbortSignal,
): Promise<UploadOutcome> {
  const response = await fetch(
    `${uploadListUrl}/${encodeURIComponent(upload.id)}`,
    change.action === "rename"
      ? {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ filename: change.filename }),
          signal,
        }
      : { method: "DELETE", signal },
  );
  if (!response.ok) {
    // A timeout or gateway error can arrive after the write committed.
    return [400, 401, 403, 409, 413, 422, 429].includes(response.status)
      ? "rejected"
      : "unconfirmed";
  }
  const result = await response.json();
  const confirmed =
    change.action === "rename"
      ? result?.upload?.id === upload.id &&
        result.upload.filename === change.filename
      : result?.deletedId === upload.id && result.deletedSize === upload.size;
  return confirmed ? "saved" : "unconfirmed";
}
