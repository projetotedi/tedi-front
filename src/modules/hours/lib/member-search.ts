import { MemberRegistrationStatus, type ListMembersParams } from "@api/generated/model";
import { listMembersQuerySearchMax } from "@api/generated/zod/people/people";

/** How many members the search of the Banco de horas offers at a time. */
export const MEMBER_SEARCH_LIMIT = 20;

/**
 * Whose members the search lists: everyone (the `all` scope of `hours.viewOthers`, the
 * coordination), or the members of one department (the `department` scope, a director), `null`
 * when the person has none.
 */
export type MemberSearchScope =
  | { kind: "all" }
  | { kind: "department"; departmentId: string | null };

/** The text sent to the API: trimmed, and no longer than the contract takes. */
export function memberSearchTerm(text: string): string {
  return text.trim().slice(0, listMembersQuerySearchMax);
}

/**
 * The query of `GET /members` for the search of the Banco de horas, or `null` when there is
 * nothing to ask: a director without department, whom the API gives no member's hours either. A blank
 * text asks with no `search`: the first members, which the list shows when it is opened with nothing
 * typed. `GET /members` lists every member to a director (`members.list` is `all`), but she reads
 * the hours of her department only (`hours.viewOthers` is `department`, of the APPROVED
 * registration): the search asks the API for the members of her department with an approved
 * registration, so it never offers a member whose hours would answer 403.
 */
export function memberSearchParams(
  text: string,
  scope: MemberSearchScope,
): ListMembersParams | null {
  const search = memberSearchTerm(text);
  const typed = search === "" ? {} : { search };
  if (scope.kind === "all") return { ...typed, limit: MEMBER_SEARCH_LIMIT };
  if (scope.departmentId === null) return null;
  return {
    ...typed,
    limit: MEMBER_SEARCH_LIMIT,
    departmentId: scope.departmentId,
    registrationStatus: MemberRegistrationStatus.approved,
  };
}
