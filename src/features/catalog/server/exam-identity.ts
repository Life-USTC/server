// Exam_jwId_safe_integer guarantees an exact JSON number even for 15-digit IDs.
export function serializeExamIdentity<T extends { jwId: bigint }>(exam: T) {
  const { jwId, ...fields } = exam;
  return { ...fields, jwId: Number(jwId) };
}
