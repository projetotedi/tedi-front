import { describe, expect, it } from "vitest";

import { listMembersQuerySearchMax } from "@api/generated/zod/people/people";

import { MEMBER_SEARCH_LIMIT, memberSearchParams, memberSearchTerm } from "../lib/member-search";

const TECNOLOGIA_ID = "0197a000-0000-7000-8000-00000000d001";

describe("memberSearchTerm", () => {
  it("trims the text", () => {
    expect(memberSearchTerm("  Beatriz  ")).toBe("Beatriz");
  });

  it("keeps no more than the contract takes", () => {
    expect(memberSearchTerm("a".repeat(listMembersQuerySearchMax + 20))).toHaveLength(
      listMembersQuerySearchMax,
    );
  });
});

describe("memberSearchParams", () => {
  it("asks for the first members, with no search, for a blank text", () => {
    expect(memberSearchParams("   ", { kind: "all" })).toEqual({ limit: MEMBER_SEARCH_LIMIT });
    expect(memberSearchParams("", { kind: "department", departmentId: TECNOLOGIA_ID })).toEqual({
      limit: MEMBER_SEARCH_LIMIT,
      departmentId: TECNOLOGIA_ID,
      registrationStatus: "approved",
    });
  });

  it("searches everyone for the coordination", () => {
    expect(memberSearchParams(" Bea ", { kind: "all" })).toEqual({
      search: "Bea",
      limit: MEMBER_SEARCH_LIMIT,
    });
  });

  it("searches the approved members of the department of a director", () => {
    expect(memberSearchParams("Bea", { kind: "department", departmentId: TECNOLOGIA_ID })).toEqual({
      search: "Bea",
      limit: MEMBER_SEARCH_LIMIT,
      departmentId: TECNOLOGIA_ID,
      registrationStatus: "approved",
    });
  });

  it("asks nothing for a director without department, typed or not", () => {
    expect(memberSearchParams("Bea", { kind: "department", departmentId: null })).toBeNull();
    expect(memberSearchParams("", { kind: "department", departmentId: null })).toBeNull();
  });
});
