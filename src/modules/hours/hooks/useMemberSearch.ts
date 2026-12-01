import { useEffect, useRef } from "react";

import { useGetMyProfile, useListMembers } from "@api/generated/people/people";
import type { MemberListItemResponseDto } from "@api/generated/model";
import { useAuth } from "@modules/auth";
import { useDebounce } from "@shared/hooks/useDebounce";
import { scopeOf } from "@shared/lib/permissions";
import type { SearchComboboxStatus } from "@shared/ui";

import { memberSearchParams, memberSearchTerm, type MemberSearchScope } from "../lib/member-search";

/** The pause after the last key before the search asks the API. */
export const MEMBER_SEARCH_DEBOUNCE_MS = 300;

export interface MemberSearch {
  status: SearchComboboxStatus;
  /** The members found for the text, in the order of the API. */
  members: MemberListItemResponseDto[];
  /** How many members the API has for the text, of which `members` is the first page. */
  total: number;
}

/**
 * The members of the search of the Banco de horas, for `text`: `GET /members` with `search` after a
 * pause of 300 ms. Nothing is asked while the field is empty and the list is closed; with the list
 * open (`isOpen`, by the button or the arrows) and nothing typed, it lists the first members, with no
 * pause. The coordination reads the hours of everyone, so the search lists everyone; a director
 * reads only her department (the scope of `hours.viewOthers` comes from `/auth/me`, never from the
 * role), so the search asks for it, and her department comes from her profile (`GET /members/me`),
 * read the first time she types or opens the list. If that read fails, the list says so and asks to
 * type again: the next text she types, after the pause, reads the profile again.
 */
export function useMemberSearch(text: string, isOpen: boolean): MemberSearch {
  const { user } = useAuth();
  const term = memberSearchTerm(text);
  const debouncedTerm = useDebounce(term, MEMBER_SEARCH_DEBOUNCE_MS);
  const isDepartmentScope = scopeOf(user, "hours.viewOthers") !== "all";
  const isActive = term !== "" || isOpen;

  const profile = useGetMyProfile({ query: { enabled: isDepartmentScope && isActive } });
  const {
    isError: isProfileError,
    isFetching: isProfileFetching,
    refetch: refetchProfile,
  } = profile;
  // The text on the field when the profile failed (or was last read again): once the pause settles
  // on a different one, the profile is read again.
  const failedAtRef = useRef<string | null>(null);
  useEffect(() => {
    if (!isProfileError) {
      failedAtRef.current = null;
      return;
    }
    if (failedAtRef.current === null) {
      failedAtRef.current = term;
      return;
    }
    if (isProfileFetching || debouncedTerm === "" || debouncedTerm === failedAtRef.current) return;
    failedAtRef.current = debouncedTerm;
    void refetchProfile();
  }, [isProfileError, isProfileFetching, term, debouncedTerm, refetchProfile]);

  const scope: MemberSearchScope | null = !isDepartmentScope
    ? { kind: "all" }
    : profile.data === undefined
      ? null
      : { kind: "department", departmentId: profile.data.department?.id ?? null };
  const params = scope === null ? null : memberSearchParams(debouncedTerm, scope);

  // While the pause runs `params` is still the one of the older text (the first members, when the
  // person has just started to type), so nothing is asked until the term settles.
  const query = useListMembers(params ?? undefined, {
    query: { enabled: params !== null && isActive && term === debouncedTerm },
  });

  if (!isActive) return { status: "idle", members: [], total: 0 };
  if (scope === null) {
    // While the profile is read again, the search is running, not failed.
    const hasFailed = isProfileError && !isProfileFetching;
    return { status: hasFailed ? "error" : "loading", members: [], total: 0 };
  }
  // Waiting for the pause shows the search running, not the answer of an older text.
  if (term !== debouncedTerm) return { status: "loading", members: [], total: 0 };
  if (params === null) return { status: "success", members: [], total: 0 };
  if (query.isError) return { status: "error", members: [], total: 0 };
  if (query.data === undefined) return { status: "loading", members: [], total: 0 };
  return { status: "success", members: query.data.data, total: query.data.total };
}
