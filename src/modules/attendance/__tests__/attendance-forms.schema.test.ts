import { describe, expect, it } from "vitest";

import {
  correctMemberFormSchema,
  toMemberCorrectionEntry,
} from "../schemas/attendance-forms.schema";

describe("correctMemberFormSchema", () => {
  it("accepts an empty reason", () => {
    expect(correctMemberFormSchema.parse({ status: "absent", reason: "" })).toEqual({
      status: "absent",
      reason: "",
    });
  });

  it("trims the reason and accepts 500 characters after the trim", () => {
    const reason = "a".repeat(500);
    expect(correctMemberFormSchema.parse({ status: "present", reason: `  ${reason}  ` })).toEqual({
      status: "present",
      reason,
    });
  });

  it("refuses 501 characters with tooLong", () => {
    const result = correctMemberFormSchema.safeParse({
      status: "present",
      reason: "a".repeat(501),
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => [issue.path, issue.message])).toEqual([
      [["reason"], "tooLong"],
    ]);
  });
});

describe("toMemberCorrectionEntry", () => {
  it("sends the reason, trimmed", () => {
    expect(
      toMemberCorrectionEntry("assignment-1", { status: "absent", reason: "  Engano  " }),
    ).toStrictEqual({ assignmentId: "assignment-1", status: "absent", reason: "Engano" });
  });

  it.each(["", "   "])("leaves the reason out when it is %j", (reason) => {
    expect(toMemberCorrectionEntry("assignment-1", { status: "present", reason })).toStrictEqual({
      assignmentId: "assignment-1",
      status: "present",
    });
  });
});
