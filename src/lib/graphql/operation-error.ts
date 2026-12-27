export type RegisteredGraphqlOperationErrorCode =
  | "BAD_USER_INPUT"
  | "CONFIRMATION_REQUIRED"
  | "FORBIDDEN"
  | "REQUEST_CANCELLED"
  | "REQUEST_TIMEOUT"
  | "UNKNOWN_OPERATION";

export class RegisteredGraphqlOperationError extends Error {
  constructor(
    readonly code: RegisteredGraphqlOperationErrorCode,
    message: string,
    readonly requiredScopes: readonly string[] = [],
  ) {
    super(message);
    this.name = "RegisteredGraphqlOperationError";
  }
}
