import { ZodError } from "zod";

const fields = ["summary", "intent", "tags", "highlights", "items"];
const problems = new Map([
  ["unverified evidence", "unverified_evidence"],
  ["unverified event evidence", "unverified_event"],
  ["unverified relation", "unverified_relation"],
  ["unexpected relation", "unverified_relation"],
  ["Invalid campus date", "invalid_schedule"],
  ["Invalid campus interval", "invalid_schedule"],
  ["missing lookup", "missing_lookup"],
  ["missing related lookup", "missing_lookup"],
  ["empty query", "tool_arguments"],
  ["document conversion", "document_conversion"],
  ["unverified document", "unverified_document"],
  ["poster temporarily unavailable", "poster_unavailable"],
  ["provider failure", "provider"],
  ["invalid submission", "invalid_schema"],
]);

// The job outlives this attempt. Error messages and validation paths can
// contain article text or tool arguments, so persist only known codes.
export function analysisProblem(error: unknown) {
  if (error instanceof ZodError) {
    const issue = error.issues[0];
    const key = issue?.path[0];
    const field = fields.find((name) => name === key);
    if (field)
      return `${field}_${issue.code === "too_big" ? "limit" : "invalid"}`;
    if (
      typeof key === "string" &&
      ["date", "time", "keyword", "query"].includes(key)
    )
      return "tool_arguments";
    return "invalid_schema";
  }
  if (error instanceof Error || error instanceof DOMException) {
    if (
      "code" in error &&
      typeof error.code === "string" &&
      error.code === "publication_image_origin_error"
    )
      return "poster_origin";
    if (error.name === "TimeoutError") return "timeout";
    if (error.name === "AbortError") return "aborted";
  }
  if (error instanceof SyntaxError) return "invalid_json";
  if (error instanceof Error) return problems.get(error.message) ?? "analysis";
  return "analysis";
}
