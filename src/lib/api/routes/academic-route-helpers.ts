import { invalidParamResponse, parseInteger } from "@/lib/api/helpers";

export function parseAcademicRouteId(value: string, label: string) {
  const id = typeof value === "string" ? parseInteger(value) : null;
  return id === null ? invalidParamResponse(label) : id;
}
