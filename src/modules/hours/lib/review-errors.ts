/** What a refusal of a review, or of a revision of its hours, says, as the screens tell it apart. */
export type ReviewErrorKind =
  | "notPending"
  | "notReviewed"
  | "notFound"
  | "selfReview"
  | "unchanged"
  | "validatedUnchanged"
  | "invalid"
  | "generic";

interface ApiErrorFields {
  statusCode: unknown;
  code: unknown;
  details: unknown;
}

/** What the error says, read without importing the HTTP client (the API error is an object with these fields). */
export function readApiError(error: unknown): ApiErrorFields {
  if (typeof error !== "object" || error === null) {
    return { statusCode: undefined, code: undefined, details: undefined };
  }
  return {
    statusCode: "statusCode" in error ? error.statusCode : undefined,
    code: "error" in error ? error.error : undefined,
    details: "details" in error ? error.details : undefined,
  };
}

/**
 * Whether the API refused by the permissions: 403 `FORBIDDEN` (the profile may not) or
 * `FORBIDDEN_SCOPE` (a director and a member of another department). The code is read together
 * with the status, as the other modules do: a code with another status is not the refusal it names.
 */
export function isForbidden(error: unknown): boolean {
  const { statusCode, code } = readApiError(error);
  return statusCode === 403 && (code === "FORBIDDEN" || code === "FORBIDDEN_SCOPE");
}

/**
 * Whether the refusal is the one of the scope, 403 `FORBIDDEN_SCOPE`: the person has the permission,
 * but not over this member (a director and a member of another department). A 403 `FORBIDDEN` is
 * the profile that may not, and says nothing about a department.
 */
export function isOutOfScope(error: unknown): boolean {
  const { statusCode, code } = readApiError(error);
  return statusCode === 403 && code === "FORBIDDEN_SCOPE";
}

/**
 * The kind of a refusal of validate, adjust, reject or revise. The code is read together with the
 * status, as the other modules do: a code with another status is not the refusal it names.
 *
 * - 409 `ENTRY_NOT_PENDING`: somebody reviewed it first. 409 `ENTRY_NOT_REVIEWED`: the revision of
 *   the hours was asked of an entry that is still pending (it is adjusted, not revised). 409
 *   `SELF_REVIEW_NOT_ALLOWED`: it is the person's own entry;
 * - `HOUR_ENTRY_NOT_FOUND`: 404 on the routes of one entry (also an entry that was removed or
 *   reversed), 400 on the batch: it was removed;
 * - 400 `ADJUSTED_MINUTES_UNCHANGED`: the adjustment kept the declared minutes. 400
 *   `VALIDATED_MINUTES_UNCHANGED`: the revision kept the validated minutes the entry has;
 * - 400 `VALIDATION_FAILED`: a field was refused;
 * - anything else (connection, 5xx, 403): generic.
 */
export function toReviewError(error: unknown): ReviewErrorKind {
  const { statusCode, code } = readApiError(error);

  if (statusCode === 409 && code === "ENTRY_NOT_PENDING") return "notPending";
  if (statusCode === 409 && code === "ENTRY_NOT_REVIEWED") return "notReviewed";
  if (statusCode === 409 && code === "SELF_REVIEW_NOT_ALLOWED") return "selfReview";
  if ((statusCode === 404 || statusCode === 400) && code === "HOUR_ENTRY_NOT_FOUND") {
    return "notFound";
  }
  if (statusCode === 400 && code === "ADJUSTED_MINUTES_UNCHANGED") return "unchanged";
  if (statusCode === 400 && code === "VALIDATED_MINUTES_UNCHANGED") return "validatedUnchanged";
  if (statusCode === 400 && code === "VALIDATION_FAILED") return "invalid";

  return "generic";
}

/** The fields a 400 `VALIDATION_FAILED` points at (`details[].field`), in the order it sends them. */
export function invalidFields(error: unknown): string[] {
  const { details } = readApiError(error);
  if (!Array.isArray(details)) return [];

  return details.flatMap((detail: unknown) =>
    typeof detail === "object" &&
    detail !== null &&
    "field" in detail &&
    typeof detail.field === "string"
      ? [detail.field]
      : [],
  );
}

/**
 * The refusals after which what is on the screen is out of date: somebody reviewed the entry first,
 * it is gone (removed, or reversed with its lesson), or it is not in the state the screen thought it
 * was. The lists are read again.
 */
export const STALE_QUEUE_ERRORS: ReadonlySet<ReviewErrorKind> = new Set([
  "notPending",
  "notReviewed",
  "notFound",
]);
