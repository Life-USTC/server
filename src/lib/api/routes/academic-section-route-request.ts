import {
  badRequest,
  parseInteger,
  parseRouteJsonBody,
} from "@/lib/api/helpers";
import { matchSectionCodesRequestSchema } from "@/lib/api/schemas/request-academic-mutation-schemas";

export async function parseSectionMatchCodesRequest(request: Request) {
  const parsedBody = await parseRouteJsonBody(
    request,
    matchSectionCodesRequestSchema,
    "Invalid match-codes payload",
  );
  if (parsedBody instanceof Response) {
    return parsedBody;
  }

  const { codes, semesterId } = parsedBody;
  const parsedSemesterId = semesterId ? parseInteger(String(semesterId)) : null;

  if (semesterId && parsedSemesterId === null) {
    return badRequest("semesterId must be a valid number");
  }

  return { codes, semesterId: parsedSemesterId ?? undefined };
}
