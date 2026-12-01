import { describe, expect, it } from "vitest";

import {
  ACCOUNT_STATUS_COLOR,
  COURSE_HISTORY_STATUS_COLOR,
  ENROLLMENT_STATUS_COLOR,
  MEMBER_STATUS_COLOR,
  STUDENT_STATUS_COLOR,
  accountStatusOf,
  studentStatusOf,
} from "../lib/status-colors";

describe("accountStatusOf", () => {
  it("is active while the access is enabled", () => {
    expect(accountStatusOf(true)).toBe("active");
  });

  it("is inactive once the access is revoked", () => {
    expect(accountStatusOf(false)).toBe("inactive");
  });

  it("colors an active account green and an inactive one neutral", () => {
    expect(ACCOUNT_STATUS_COLOR.active).toBe("success");
    expect(ACCOUNT_STATUS_COLOR.inactive).toBe("neutral");
  });
});

describe("studentStatusOf", () => {
  it("is active while the student has no date of archiving", () => {
    expect(studentStatusOf(null)).toBe("active");
  });

  it("is archived once the student has a date of archiving", () => {
    expect(studentStatusOf("2026-10-10T13:00:00.000Z")).toBe("archived");
  });

  it("colors an active student green and an archived one neutral", () => {
    expect(STUDENT_STATUS_COLOR.active).toBe("success");
    expect(STUDENT_STATUS_COLOR.archived).toBe("neutral");
  });
});

describe("MEMBER_STATUS_COLOR", () => {
  it("colors an active member green and an inactive one neutral", () => {
    expect(MEMBER_STATUS_COLOR.active).toBe("success");
    expect(MEMBER_STATUS_COLOR.inactive).toBe("neutral");
  });
});

describe("ENROLLMENT_STATUS_COLOR", () => {
  it("colors an active enrollment green and a completed or dropped one neutral, the same style", () => {
    expect(ENROLLMENT_STATUS_COLOR.active).toBe("success");
    expect(ENROLLMENT_STATUS_COLOR.completed).toBe("neutral");
    expect(ENROLLMENT_STATUS_COLOR.dropped).toBe("neutral");
  });
});

describe("COURSE_HISTORY_STATUS_COLOR", () => {
  it("colors a completed course green and a course in progress blue, as in the Figma", () => {
    expect(COURSE_HISTORY_STATUS_COLOR.completed).toBe("success");
    expect(COURSE_HISTORY_STATUS_COLOR.inProgress).toBe("info");
  });
});
