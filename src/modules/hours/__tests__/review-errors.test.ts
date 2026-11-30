import { describe, expect, it } from "vitest";

import {
  invalidFields,
  isForbidden,
  isOutOfScope,
  STALE_QUEUE_ERRORS,
  toReviewError,
  type ReviewErrorKind,
} from "../lib/review-errors";

function apiError(statusCode: number, error: string) {
  return { statusCode, error, message: error, details: [] };
}

describe("toReviewError", () => {
  it.each<[string, unknown, ReviewErrorKind]>([
    ["409 ENTRY_NOT_PENDING", apiError(409, "ENTRY_NOT_PENDING"), "notPending"],
    ["409 ENTRY_NOT_REVIEWED", apiError(409, "ENTRY_NOT_REVIEWED"), "notReviewed"],
    ["409 SELF_REVIEW_NOT_ALLOWED", apiError(409, "SELF_REVIEW_NOT_ALLOWED"), "selfReview"],
    ["404 HOUR_ENTRY_NOT_FOUND (one entry)", apiError(404, "HOUR_ENTRY_NOT_FOUND"), "notFound"],
    ["400 HOUR_ENTRY_NOT_FOUND (batch)", apiError(400, "HOUR_ENTRY_NOT_FOUND"), "notFound"],
    ["400 ADJUSTED_MINUTES_UNCHANGED", apiError(400, "ADJUSTED_MINUTES_UNCHANGED"), "unchanged"],
    [
      "400 VALIDATED_MINUTES_UNCHANGED",
      apiError(400, "VALIDATED_MINUTES_UNCHANGED"),
      "validatedUnchanged",
    ],
    ["400 VALIDATION_FAILED", apiError(400, "VALIDATION_FAILED"), "invalid"],
    ["the right code with the wrong status", apiError(400, "ENTRY_NOT_PENDING"), "generic"],
    ["ENTRY_NOT_REVIEWED with the wrong status", apiError(400, "ENTRY_NOT_REVIEWED"), "generic"],
    [
      "VALIDATED_MINUTES_UNCHANGED with the wrong status",
      apiError(409, "VALIDATED_MINUTES_UNCHANGED"),
      "generic",
    ],
    ["404 with another code", apiError(404, "NOT_FOUND"), "generic"],
    ["403 FORBIDDEN_SCOPE", apiError(403, "FORBIDDEN_SCOPE"), "generic"],
    ["500", apiError(500, "INTERNAL_ERROR"), "generic"],
    ["a failed connection", new TypeError("Failed to fetch"), "generic"],
    ["something that is not an error", "boom", "generic"],
    ["null", null, "generic"],
  ])("reads %s", (_case, error, kind) => {
    expect(toReviewError(error)).toBe(kind);
  });

  it("calls only notPending, notReviewed and notFound a stale screen", () => {
    expect([...STALE_QUEUE_ERRORS].sort()).toEqual(["notFound", "notPending", "notReviewed"]);
  });

  it("invalidFields reads the fields of a VALIDATION_FAILED", () => {
    const error = {
      statusCode: 400,
      error: "VALIDATION_FAILED",
      message: "Validation failed",
      details: [
        { field: "justification", message: "must not be blank" },
        { message: "no field" },
        "not an object",
        { field: 3, message: "not a name" },
        { field: "validatedMinutes", message: "must be at most 1440" },
      ],
    };

    expect(invalidFields(error)).toEqual(["justification", "validatedMinutes"]);
    expect(invalidFields({ statusCode: 400, error: "VALIDATION_FAILED" })).toEqual([]);
    expect(invalidFields(new TypeError("Failed to fetch"))).toEqual([]);
  });
});

describe("isForbidden", () => {
  it("tells a 403 FORBIDDEN or FORBIDDEN_SCOPE apart from the other errors", () => {
    expect(isForbidden(apiError(403, "FORBIDDEN"))).toBe(true);
    expect(isForbidden(apiError(403, "FORBIDDEN_SCOPE"))).toBe(true);

    expect(isForbidden(apiError(403, "OWN_ACCOUNT"))).toBe(false);
    expect(isForbidden(apiError(404, "FORBIDDEN_SCOPE"))).toBe(false);
    expect(isForbidden(apiError(404, "MEMBER_NOT_FOUND"))).toBe(false);
    expect(isForbidden(apiError(500, "INTERNAL_SERVER_ERROR"))).toBe(false);
    expect(isForbidden(new TypeError("Failed to fetch"))).toBe(false);
    expect(isForbidden(null)).toBe(false);
  });
});

describe("isOutOfScope", () => {
  it("is only the refusal of the scope: 403 FORBIDDEN_SCOPE", () => {
    expect(isOutOfScope(apiError(403, "FORBIDDEN_SCOPE"))).toBe(true);

    expect(isOutOfScope(apiError(403, "FORBIDDEN"))).toBe(false);
    expect(isOutOfScope(apiError(404, "FORBIDDEN_SCOPE"))).toBe(false);
    expect(isOutOfScope(new TypeError("Failed to fetch"))).toBe(false);
  });
});
