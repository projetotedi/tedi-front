import { describe, expect, it } from "vitest";

import {
  updateMyProfileBodyAddressMax,
  updateMyProfileBodyCityMax,
  updateMyProfileBodyClassNameMax,
  updateMyProfileBodyCourseMax,
  updateMyProfileBodyInstitutionalEmailMax,
  updateMyProfileBodyPersonalEmailMax,
  updateMyProfileBodySemesterMax,
} from "@api/generated/zod/people/people";

import { hasMemberProfile } from "../lib/member";
import { toUpdateMyProfileError } from "../lib/member-errors";
import {
  MEMBER_LIMITS,
  myProfileFormSchema,
  toMyProfileFormValues,
  toUpdateMyProfileBody,
  type MyProfileFormValues,
} from "../schemas/member.schema";
import { buildMyProfile, buildSeedProfile } from "./handlers";

const VALUES = toMyProfileFormValues(buildMyProfile());

function apiError(statusCode: number, error: string, details?: { field: string }[]) {
  return Object.assign(new Error(error), {
    statusCode,
    error,
    ...(details ? { details: details.map(({ field }) => ({ field, message: "invalid" })) } : {}),
  });
}

/** The messages the schema gives, by field. */
function errorsOf(values: Partial<MyProfileFormValues>): Record<string, string> {
  const result = myProfileFormSchema.safeParse({ ...VALUES, ...values });
  if (result.success) return {};
  return Object.fromEntries(
    result.error.issues.map((issue) => [String(issue.path[0]), issue.message]),
  );
}

describe("toMyProfileFormValues", () => {
  it("shows the nine fields of the profile, the phone masked and the semester as text", () => {
    expect(VALUES).toEqual({
      phone: "(11) 98181-3030",
      personalEmail: "ana.torres@example.com",
      address: "Rua das Acácias, 120, apto 42",
      city: "São Paulo",
      state: "SP",
      institutionalEmail: "ana.torres@example.edu",
      course: "Sistemas de Informação",
      semester: "7",
      className: "SI-2024-N",
    });
  });

  it("turns every null into an empty field, and a state the form does not know into none", () => {
    expect(toMyProfileFormValues(buildSeedProfile())).toEqual({
      phone: "",
      personalEmail: "",
      address: "",
      city: "",
      state: "",
      institutionalEmail: "",
      course: "",
      semester: "",
      className: "",
    });
    expect(toMyProfileFormValues(buildMyProfile({ state: "sp" })).state).toBe("SP");
    expect(toMyProfileFormValues(buildMyProfile({ state: "XX" })).state).toBe("");
  });
});

describe("myProfileFormSchema", () => {
  it("accepts the profile as it is", () => {
    expect(errorsOf({})).toEqual({});
  });

  it("requires the six fields the API never clears", () => {
    expect(
      errorsOf({
        phone: " ",
        personalEmail: "",
        institutionalEmail: "",
        course: "  ",
        semester: "",
        className: "",
      }),
    ).toEqual({
      phone: "phoneRequired",
      personalEmail: "emailRequired",
      institutionalEmail: "institutionalEmailRequired",
      course: "courseRequired",
      semester: "semesterRequired",
      className: "classNameRequired",
    });
  });

  it("lets the address, the city and the state be emptied", () => {
    expect(errorsOf({ address: "", city: "", state: "" })).toEqual({});
  });

  it("checks the phone, the e-mails and the semester as Editar membro does", () => {
    expect(
      errorsOf({
        phone: "(11) 9812",
        personalEmail: "ana",
        institutionalEmail: "ana@",
        semester: "21",
      }),
    ).toEqual({
      phone: "phoneInvalid",
      personalEmail: "emailInvalid",
      institutionalEmail: "institutionalEmailInvalid",
      semester: "semesterInvalid",
    });
    expect(errorsOf({ semester: "0" })).toEqual({ semester: "semesterInvalid" });
    expect(errorsOf({ semester: "7.5" })).toEqual({ semester: "semesterInvalid" });
  });

  it("refuses texts longer than the contract takes", () => {
    expect(
      errorsOf({
        address: "a".repeat(MEMBER_LIMITS.addressMax + 1),
        city: "a".repeat(MEMBER_LIMITS.cityMax + 1),
        course: "a".repeat(MEMBER_LIMITS.courseMax + 1),
        className: "a".repeat(MEMBER_LIMITS.classNameMax + 1),
      }),
    ).toEqual({
      address: "addressMax",
      city: "cityMax",
      course: "courseMax",
      className: "classNameMax",
    });
  });

  it("uses the limits of UpdateMyProfileDto, which are the ones of Editar membro", () => {
    expect({
      personalEmail: MEMBER_LIMITS.emailMax,
      address: MEMBER_LIMITS.addressMax,
      city: MEMBER_LIMITS.cityMax,
      institutionalEmail: MEMBER_LIMITS.institutionalEmailMax,
      course: MEMBER_LIMITS.courseMax,
      semester: MEMBER_LIMITS.semesterMax,
      className: MEMBER_LIMITS.classNameMax,
    }).toEqual({
      personalEmail: updateMyProfileBodyPersonalEmailMax,
      address: updateMyProfileBodyAddressMax,
      city: updateMyProfileBodyCityMax,
      institutionalEmail: updateMyProfileBodyInstitutionalEmailMax,
      course: updateMyProfileBodyCourseMax,
      semester: updateMyProfileBodySemesterMax,
      className: updateMyProfileBodyClassNameMax,
    });
  });
});

describe("toUpdateMyProfileBody", () => {
  it("is empty when nothing changed, the masked phone included", () => {
    expect(toUpdateMyProfileBody({ ...VALUES }, VALUES)).toEqual({});
  });

  it("sends only what changed, trimmed, with the phone in digits and the semester as a number", () => {
    expect(
      toUpdateMyProfileBody(
        {
          ...VALUES,
          phone: "(11) 3333-4444",
          personalEmail: "  ana@novo.example.com ",
          semester: "8",
          className: " SI-2025-N ",
        },
        VALUES,
      ),
    ).toEqual({
      phone: "1133334444",
      personalEmail: "ana@novo.example.com",
      semester: 8,
      className: "SI-2025-N",
    });
  });

  it("clears the address, the city and the state with null", () => {
    expect(
      toUpdateMyProfileBody({ ...VALUES, address: "  ", city: "", state: "" }, VALUES),
    ).toEqual({ address: null, city: null, state: null });
  });

  it("does not send a text that only gained spaces around it", () => {
    expect(toUpdateMyProfileBody({ ...VALUES, course: ` ${VALUES.course} ` }, VALUES)).toEqual({});
  });
});

describe("toUpdateMyProfileError", () => {
  it("puts the 409 EMAIL_ALREADY_IN_USE on the personal e-mail", () => {
    expect(
      toUpdateMyProfileError(apiError(409, "EMAIL_ALREADY_IN_USE", [{ field: "personalEmail" }])),
    ).toEqual({ kind: "fields", fields: [{ name: "personalEmail", message: "emailInUse" }] });
  });

  it("puts each field a 400 names on the form, in the order of the form", () => {
    expect(
      toUpdateMyProfileError(
        apiError(400, "VALIDATION_FAILED", [
          { field: "className" },
          { field: "personalEmail" },
          { field: "state" },
          { field: "name" },
        ]),
      ),
    ).toEqual({
      kind: "fields",
      fields: [
        { name: "personalEmail", message: "emailInvalid" },
        { name: "state", message: "stateInvalid" },
        { name: "className", message: "classNameInvalid" },
      ],
    });
  });

  it("is invalidData when a 400 names no field of the form", () => {
    expect(toUpdateMyProfileError(apiError(400, "VALIDATION_FAILED"))).toEqual({
      kind: "invalidData",
    });
    expect(toUpdateMyProfileError(apiError(400, "VALIDATION_FAILED", [{ field: "ra" }]))).toEqual({
      kind: "invalidData",
    });
  });

  it.each([
    [409, "NO_MEMBER_PROFILE", "noMemberProfile"],
    [409, "REGISTRATION_NOT_APPROVED", "registrationNotApproved"],
    [409, "MEMBER_INACTIVE", "memberInactive"],
    [403, "FORBIDDEN", "forbidden"],
    [502, "BAD_GATEWAY", "network"],
    [503, "SERVICE_UNAVAILABLE", "network"],
    [504, "GATEWAY_TIMEOUT", "network"],
    [500, "INTERNAL_SERVER_ERROR", "unknown"],
    [400, "MEMBER_INACTIVE", "unknown"],
  ])("maps %i %s to %s", (statusCode, code, kind) => {
    expect(toUpdateMyProfileError(apiError(statusCode, code))).toEqual({ kind });
  });

  it("is network when the request never reached the API, and unknown for anything else", () => {
    expect(toUpdateMyProfileError(new TypeError("Failed to fetch"))).toEqual({ kind: "network" });
    expect(toUpdateMyProfileError("boom")).toEqual({ kind: "unknown" });
  });
});

describe("hasMemberProfile", () => {
  it("is true for a member, whose profile has the personal e-mail", () => {
    expect(hasMemberProfile(buildMyProfile())).toBe(true);
  });

  it("is false without a member profile, where the personal e-mail is null", () => {
    expect(hasMemberProfile(buildSeedProfile())).toBe(false);
  });
});
