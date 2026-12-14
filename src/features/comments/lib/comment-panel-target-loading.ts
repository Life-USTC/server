import type { CommentTargetOption } from "./comment-ui";

export function commentTargetCanLoad(target: CommentTargetOption) {
  return target.type !== "section-teacher" || target.teacherId;
}

export function commentTargetSearchParams(target: CommentTargetOption) {
  const params = new URLSearchParams({ targetType: target.type });
  if (target.type !== "young-event") {
    setNullableParam(params, "targetId", target.targetId);
  }
  setNullableParam(params, "sectionId", target.sectionId);
  setNullableParam(params, "teacherId", target.teacherId);
  setNullableParam(params, "youngId", target.youngId);
  return params;
}

function setNullableParam(
  params: URLSearchParams,
  key: string,
  value: number | string | null | undefined,
) {
  if (value !== null && value !== undefined) {
    params.set(key, String(value));
  }
}
