import { describe, expect, it } from "vitest";

import { ReviseHourEntryBody } from "@api/generated/zod/hours/hours";

import {
  adjustEntryFormSchema,
  parseHoursInput,
  reviseEntryFormSchema,
  toAdjustBody,
  toReviseBody,
  validNewMinutes,
  validRevisedMinutes,
} from "../schemas/adjust-entry.schema";

const schema = adjustEntryFormSchema(240);
const JUSTIFICATION = "Feito em dupla com o Rafael: cada um registra 2h.";

function newValueError(newValue: string): string | undefined {
  const result = schema.safeParse({ newValue, justification: JUSTIFICATION });
  return result.success
    ? undefined
    : result.error.issues.find((issue) => issue.path[0] === "newValue")?.message;
}

function justificationError(justification: string): string | undefined {
  const result = schema.safeParse({ newValue: "2h", justification });
  return result.success
    ? undefined
    : result.error.issues.find((issue) => issue.path[0] === "justification")?.message;
}

describe("adjust entry schema", () => {
  it.each([
    ["2h", 120],
    ["2h30", 150],
    [" 2H30 ", 150],
    ["0h45", 45],
    ["24h", 1440],
  ])("accepts %j as %i minutes", (value, minutes) => {
    expect(parseHoursInput(value)).toBe(minutes);
    const result = schema.safeParse({ newValue: value, justification: JUSTIFICATION });
    expect(result.success && result.data.newValue).toBe(minutes);
  });

  it.each(["2", "2:30", "2h60", "abc"])("asks for the format 2h or 2h30 for %j", (value) => {
    expect(parseHoursInput(value)).toBeNull();
    expect(newValueError(value)).toBe("newValueFormat");
  });

  it("asks for the new value when it is empty", () => {
    expect(newValueError("")).toBe("newValueRequired");
    expect(newValueError("   ")).toBe("newValueRequired");
  });

  it.each(["0h", "25h", "24h01"])("refuses %j as out of 0h01 to 24h", (value) => {
    expect(newValueError(value)).toBe("newValueRange");
  });

  it("refuses the declared value", () => {
    expect(newValueError("4h")).toBe("unchanged");
  });

  it("asks for the justification when it is empty or only spaces", () => {
    expect(justificationError("")).toBe("justificationRequired");
    expect(justificationError("   ")).toBe("justificationRequired");
  });

  it("refuses a justification over 500 characters", () => {
    expect(justificationError("a".repeat(501))).toBe("tooLong");
    expect(justificationError("a".repeat(500))).toBeUndefined();
  });

  it("validNewMinutes gives the minutes the form accepts, and null for what it refuses", () => {
    expect(validNewMinutes("2h30", 240)).toBe(150);
    expect(validNewMinutes(" 24H ", 240)).toBe(1440);
    for (const refused of ["", "2:30", "0h", "25h", "4h"]) {
      expect(validNewMinutes(refused, 240), refused).toBeNull();
    }
  });

  it("toAdjustBody sends the minutes and the trimmed justification", () => {
    const values = schema.parse({ newValue: "2h", justification: `  ${JUSTIFICATION}  ` });

    expect(toAdjustBody(values)).toEqual({ validatedMinutes: 120, justification: JUSTIFICATION });
  });
});

describe("revise entry schema", () => {
  // An entry declared as 4h that the coordination adjusted to 2h: the validated hours it has now.
  const revise = reviseEntryFormSchema(120);

  function reviseNewValueError(newValue: string, schema = revise): string | undefined {
    const result = schema.safeParse({ newValue, justification: JUSTIFICATION });
    return result.success
      ? undefined
      : result.error.issues.find((issue) => issue.path[0] === "newValue")?.message;
  }

  function reviseJustificationError(justification: string): string | undefined {
    const result = revise.safeParse({ newValue: "3h", justification });
    return result.success
      ? undefined
      : result.error.issues.find((issue) => issue.path[0] === "justification")?.message;
  }

  it.each([
    ["3h", 180],
    ["3h30", 210],
    [" 3H30 ", 210],
    ["0h45", 45],
    ["24h", 1440],
  ])("accepts %j as %i minutes", (value, minutes) => {
    const result = revise.safeParse({ newValue: value, justification: JUSTIFICATION });

    expect(result.success && result.data.newValue).toBe(minutes);
  });

  it("accepts the declared value: the validated hours may go back to it", () => {
    // 4h is what the entry declared, and the adjustment form refuses it: here it is the way back.
    expect(
      adjustEntryFormSchema(240).safeParse({ newValue: "4h", justification: "a" }).success,
    ).toBe(false);
    expect(reviseNewValueError("4h")).toBeUndefined();
  });

  it("refuses the validated hours the entry has now", () => {
    expect(reviseNewValueError("2h")).toBe("validatedUnchanged");
    expect(reviseNewValueError(" 2H ")).toBe("validatedUnchanged");
    expect(reviseNewValueError("2h01")).toBeUndefined();
  });

  it("asks for the format 2h or 2h30, and for the value, as the adjustment does", () => {
    for (const value of ["2", "2:30", "2h60", "abc"]) {
      expect(reviseNewValueError(value), value).toBe("newValueFormat");
    }
    expect(reviseNewValueError("")).toBe("newValueRequired");
    expect(reviseNewValueError("   ")).toBe("newValueRequired");
  });

  it.each(["0h", "25h", "24h01"])("refuses %j as out of 0h01 to 24h", (value) => {
    expect(reviseNewValueError(value)).toBe("newValueRange");
  });

  it("never takes 0h, not even for a rejected entry, which has 0 validated minutes", () => {
    const ofRejected = reviseEntryFormSchema(0);

    expect(reviseNewValueError("0h", ofRejected)).toBe("newValueRange");
    expect(reviseNewValueError("2h", ofRejected)).toBeUndefined();
  });

  it("asks for the justification when it is empty or only spaces", () => {
    expect(reviseJustificationError("")).toBe("justificationRequired");
    expect(reviseJustificationError("   ")).toBe("justificationRequired");
  });

  it("refuses a justification over 500 characters", () => {
    expect(reviseJustificationError("a".repeat(501))).toBe("tooLong");
    expect(reviseJustificationError("a".repeat(500))).toBeUndefined();
  });

  it("validRevisedMinutes gives the minutes the form accepts, and null for what it refuses", () => {
    expect(validRevisedMinutes("3h30", 120)).toBe(210);
    expect(validRevisedMinutes(" 24H ", 120)).toBe(1440);
    expect(validRevisedMinutes("4h", 120)).toBe(240);
    for (const refused of ["", "2:30", "0h", "25h", "2h"]) {
      expect(validRevisedMinutes(refused, 120), refused).toBeNull();
    }
  });

  it("toReviseBody sends the minutes and the trimmed justification, as the contract takes them", () => {
    const values = revise.parse({ newValue: "3h", justification: `  ${JUSTIFICATION}  ` });

    const body = toReviseBody(values);

    expect(body).toEqual({ validatedMinutes: 180, justification: JUSTIFICATION });
    expect(ReviseHourEntryBody.safeParse(body).success).toBe(true);
  });
});
