import { describe, expect, it } from "vitest";

import {
  hasActiveMemberFilters,
  MEMBER_FILTER_KEYS,
  MEMBER_SEARCH_DEBOUNCE_MS,
  MEMBER_SEARCH_MAX_LENGTH,
  MEMBERS_PAGE_SIZE,
  readMemberFilters,
  toListMembersParams,
  withKnownDepartment,
  withMemberFilter,
  withoutDepartmentFilter,
  withoutMemberFilters,
  type MemberFilterValues,
} from "../lib/member-filters";
import { REVIEW_DEPARTMENTS } from "./member-registration-handlers";

const [PEDAGOGY, TECHNOLOGY] = REVIEW_DEPARTMENTS;

const read = (query: string) => readMemberFilters(new URLSearchParams(query));

function filters(overrides: Partial<MemberFilterValues> = {}): MemberFilterValues {
  return { search: "", role: "", departmentId: "", status: "", page: 1, ...overrides };
}

describe("readMemberFilters", () => {
  it("reads every filter of the URL", () => {
    expect(
      read(`search=Ana&role=director&departmentId=${PEDAGOGY.id}&status=pending&page=3`),
    ).toEqual({
      search: "Ana",
      role: "director",
      departmentId: PEDAGOGY.id,
      status: "pending",
      page: 3,
    });
  });

  it("reads an empty URL as no filter, on page 1", () => {
    expect(read("")).toEqual({ search: "", role: "", departmentId: "", status: "", page: 1 });
  });

  it("reads the department as a UUID in lower case, as GET /departments gives it", () => {
    expect(read(`departmentId=${TECHNOLOGY.id}`).departmentId).toBe(TECHNOLOGY.id);
    expect(read(`departmentId=${TECHNOLOGY.id.toUpperCase()}`).departmentId).toBe(TECHNOLOGY.id);
  });

  it.each(["banana", "123", "", "d1"])(
    "reads department %j, which is not a UUID, as Todos: the API would answer 400",
    (departmentId) => {
      expect(read(`departmentId=${departmentId}`).departmentId).toBe("");
    },
  );

  it.each(["member", "director", "coordinator"])("reads role %s", (role) => {
    expect(read(`role=${role}`).role).toBe(role);
  });

  it.each(["active", "inactive", "pending"])("reads status %s", (status) => {
    expect(read(`status=${status}`).status).toBe(status);
  });

  it("reads anything unknown as no filter, so an old or hand-typed link does not break the screen", () => {
    expect(read("role=superadmin&status=rejected")).toMatchObject({ role: "", status: "" });
    expect(read("role=Diretor&status=Ativo")).toMatchObject({ role: "", status: "" });
    expect(read("role=&status=")).toMatchObject({ role: "", status: "" });
  });

  it.each(["0", "-2", "abc", "1.5", ""])("reads page %j as page 1", (page) => {
    expect(read(`page=${page}`).page).toBe(1);
  });

  it("keeps the search as typed, spaces included", () => {
    expect(read("search=%20Ana%20").search).toBe(" Ana ");
  });
});

describe("hasActiveMemberFilters", () => {
  it("is false with no filter", () => {
    expect(hasActiveMemberFilters(filters())).toBe(false);
  });

  it("does not count the page", () => {
    expect(hasActiveMemberFilters(filters({ page: 4 }))).toBe(false);
  });

  it("does not count a search made only of spaces", () => {
    expect(hasActiveMemberFilters(filters({ search: "   " }))).toBe(false);
  });

  it("is true with a search text, a role, a department or a status", () => {
    expect(hasActiveMemberFilters(filters({ search: "Ana" }))).toBe(true);
    expect(hasActiveMemberFilters(filters({ role: "director" }))).toBe(true);
    expect(hasActiveMemberFilters(filters({ departmentId: PEDAGOGY.id }))).toBe(true);
    expect(hasActiveMemberFilters(filters({ status: "inactive" }))).toBe(true);
  });
});

describe("toListMembersParams", () => {
  it("sends only the page and the limit when no filter is set", () => {
    expect(toListMembersParams(filters(), MEMBERS_PAGE_SIZE)).toEqual({ page: 1, limit: 12 });
  });

  it("forwards the page and the limit", () => {
    expect(toListMembersParams(filters({ page: 3 }), 20)).toEqual({ page: 3, limit: 20 });
  });

  it("trims the search and does not send one made only of spaces", () => {
    expect(toListMembersParams(filters({ search: "  Ana  " }), 12).search).toBe("Ana");
    expect(toListMembersParams(filters({ search: "   " }), 12)).not.toHaveProperty("search");
  });

  it("sends at most 100 characters of the search, the limit of the contract", () => {
    expect(toListMembersParams(filters({ search: "a".repeat(150) }), 12).search).toBe(
      "a".repeat(100),
    );
    expect(toListMembersParams(filters({ search: "a".repeat(100) }), 12).search).toBe(
      "a".repeat(100),
    );
    expect(toListMembersParams(filters({ search: "a".repeat(99) }), 12).search).toBe(
      "a".repeat(99),
    );
  });

  it("cuts after the trim: the spaces around the text do not count, and the cut does not end on a space", () => {
    expect(toListMembersParams(filters({ search: `   ${"a".repeat(100)}   ` }), 12).search).toBe(
      "a".repeat(100),
    );
    expect(toListMembersParams(filters({ search: `  ${"a".repeat(99)} bbb  ` }), 12).search).toBe(
      "a".repeat(99),
    );
  });

  it("keeps the whole search in the filters: only what goes to the API is cut", () => {
    const search = "a".repeat(150);

    expect(read(`search=${search}`).search).toBe(search);
    expect(hasActiveMemberFilters(filters({ search }))).toBe(true);
  });

  it.each(["member", "director", "coordinator"] as const)("sends role %s", (role) => {
    expect(toListMembersParams(filters({ role }), 12).role).toBe(role);
  });

  it("sends departmentId", () => {
    expect(toListMembersParams(filters({ departmentId: TECHNOLOGY.id }), 12)).toEqual({
      page: 1,
      limit: 12,
      departmentId: TECHNOLOGY.id,
    });
  });

  it("does not send departmentId for Todos", () => {
    expect(toListMembersParams(filters({ departmentId: "" }), 12)).not.toHaveProperty(
      "departmentId",
    );
  });

  it("asks for status=active with access enabled for Ativo", () => {
    expect(toListMembersParams(filters({ status: "active" }), 12)).toEqual({
      page: 1,
      limit: 12,
      status: "active",
      enabled: true,
    });
  });

  it("asks only for status=inactive for Inativo", () => {
    expect(toListMembersParams(filters({ status: "inactive" }), 12)).toEqual({
      page: 1,
      limit: 12,
      status: "inactive",
    });
  });

  it("asks for the registrations waiting for validation for A validar", () => {
    expect(toListMembersParams(filters({ status: "pending" }), 12)).toEqual({
      page: 1,
      limit: 12,
      registrationStatus: "pending",
    });
  });

  it("combines every filter", () => {
    expect(
      toListMembersParams(
        filters({
          search: "Ana",
          role: "director",
          departmentId: PEDAGOGY.id,
          status: "active",
          page: 2,
        }),
        12,
      ),
    ).toEqual({
      page: 2,
      limit: 12,
      search: "Ana",
      role: "director",
      departmentId: PEDAGOGY.id,
      status: "active",
      enabled: true,
    });
  });
});

describe("withMemberFilter", () => {
  it("sets the filter in the URL", () => {
    expect(withMemberFilter(new URLSearchParams(), "role", "director").toString()).toBe(
      "role=director",
    );
  });

  it("takes the filter out of the URL when the value is empty", () => {
    const params = new URLSearchParams("role=director&status=pending");

    expect(withMemberFilter(params, "role", "").toString()).toBe("status=pending");
  });

  it("sends the list back to page 1 when a filter other than the page changes", () => {
    const params = new URLSearchParams("page=3&role=director");

    expect(withMemberFilter(params, "status", "inactive").has("page")).toBe(false);
    expect(withMemberFilter(params, "search", "Ana").has("page")).toBe(false);
    expect(withMemberFilter(params, "role", "").has("page")).toBe(false);
    expect(withMemberFilter(params, "departmentId", PEDAGOGY.id).has("page")).toBe(false);
  });

  it("sets the department in the URL, and takes it out for Todos", () => {
    const params = withMemberFilter(new URLSearchParams("page=3"), "departmentId", TECHNOLOGY.id);

    expect(params.get("departmentId")).toBe(TECHNOLOGY.id);
    expect(withMemberFilter(params, "departmentId", "").has("departmentId")).toBe(false);
  });

  it("keeps the other filters when the page changes", () => {
    const params = new URLSearchParams("role=director&status=pending");

    expect(withMemberFilter(params, "page", "4").toString()).toBe(
      "role=director&status=pending&page=4",
    );
  });

  it("keeps what is in the URL besides the filters", () => {
    expect(withMemberFilter(new URLSearchParams("tab=x"), "role", "member").toString()).toBe(
      "tab=x&role=member",
    );
  });

  it("does not change the URL it was given", () => {
    const params = new URLSearchParams("role=director");

    withMemberFilter(params, "role", "");

    expect(params.toString()).toBe("role=director");
  });
});

describe("withoutMemberFilters", () => {
  it("takes every filter of the list out of the URL and keeps the rest", () => {
    const params = new URLSearchParams(
      `search=Ana&role=director&departmentId=${PEDAGOGY.id}&status=pending&page=2&tab=x`,
    );

    expect(withoutMemberFilters(params).toString()).toBe("tab=x");
  });

  it("does not change the URL it was given", () => {
    const params = new URLSearchParams("search=Ana");

    withoutMemberFilters(params);

    expect(params.toString()).toBe("search=Ana");
  });
});

describe("withoutDepartmentFilter", () => {
  it("takes only the department out of the URL: the page and the other filters stay", () => {
    const params = new URLSearchParams(`role=member&departmentId=${PEDAGOGY.id}&page=3&tab=x`);

    expect(withoutDepartmentFilter(params).toString()).toBe("role=member&page=3&tab=x");
  });

  it("does not change the URL it was given", () => {
    const params = new URLSearchParams(`departmentId=${PEDAGOGY.id}`);

    withoutDepartmentFilter(params);

    expect(params.get("departmentId")).toBe(PEDAGOGY.id);
  });
});

describe("withKnownDepartment", () => {
  it("keeps a department that GET /departments lists", () => {
    const withTechnology = filters({ departmentId: TECHNOLOGY.id, role: "member" });

    expect(withKnownDepartment(withTechnology, REVIEW_DEPARTMENTS)).toBe(withTechnology);
  });

  it("reads a department that GET /departments does not list as Todos, and keeps the other filters", () => {
    const unknown = filters({
      departmentId: "01952ef7-0000-7000-8000-0000000000ff",
      role: "member",
      page: 2,
    });

    expect(withKnownDepartment(unknown, REVIEW_DEPARTMENTS)).toEqual(
      filters({ departmentId: "", role: "member", page: 2 }),
    );
  });

  it("reads any department as Todos with no departments (they failed, or are not asked)", () => {
    expect(withKnownDepartment(filters({ departmentId: PEDAGOGY.id }), []).departmentId).toBe("");
  });

  it("gives back the same filters when there is no department", () => {
    const none = filters({ search: "Ana" });

    expect(withKnownDepartment(none, [])).toBe(none);
  });
});

describe("constants", () => {
  it("shows 12 members per page", () => {
    expect(MEMBERS_PAGE_SIZE).toBe(12);
  });

  it("waits 400 ms after the last keystroke before searching", () => {
    expect(MEMBER_SEARCH_DEBOUNCE_MS).toBe(400);
  });

  it("sends at most 100 characters of the search", () => {
    expect(MEMBER_SEARCH_MAX_LENGTH).toBe(100);
  });

  it("reads the search, the role, the department, the status and the page from the URL", () => {
    expect(MEMBER_FILTER_KEYS).toEqual(["search", "role", "departmentId", "status", "page"]);
  });
});
