import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import { useListClasses } from "@api/generated/classes/classes";
import { useListLessons } from "@api/generated/lessons/lessons";
import { ClassStatus, MemberStatus } from "@api/generated/model";
import { useListMembers } from "@api/generated/people/people";
import type { SelectOption } from "@shared/ui";

import {
  isAssignableMember,
  toClassOptions,
  toLessonOptions,
  toMemberOptions,
} from "../lib/assignment-options";
import { todayIsoDate } from "../lib/format";

/** How many items each query asks for: the biggest page the API gives. The form has no search (F4). */
const OPTIONS_LIMIT = 100;

/** The statuses of a class that takes assignments (`isActiveClass` of the API, GUS-178). */
const ACTIVE_CLASS_STATUSES = `${ClassStatus.planned},${ClassStatus.in_progress}`;

/** What a select of the form needs to know about the query that feeds it. */
export interface OptionsState {
  options: SelectOption[];
  /**
   * The first answer is still on its way. A query that is turned off is not pending: it is not
   * waiting for anything.
   */
  isPending: boolean;
  isError: boolean;
  /**
   * Asks the list again: it is what "Tentar de novo" does when the list failed. It answers with
   * whether the list failed again, so the screen knows where the focus goes.
   */
  refetch: () => Promise<{ isError: boolean }>;
}

interface OptionsQueryOptions {
  /** Turns the query off: a screen that already knows the member, the class or the lesson does not ask for the list. */
  enabled: boolean;
}

/**
 * The members the form offers: the active ones with access (`status` and `enabled` are filters of
 * the API; the second `enabled` below is the one of the query), up to a page of 100, then the ones
 * that can be assigned (`isAssignableMember`, the mirror of A3). It is `GET /members`, which needs
 * `members.list`: whoever has `assignments.create` has it too.
 */
export function useAssignableMemberOptions({ enabled }: OptionsQueryOptions): OptionsState {
  const query = useListMembers(
    { status: MemberStatus.active, enabled: true, limit: OPTIONS_LIMIT },
    { query: { enabled } },
  );
  const members = query.data?.data;
  const options = useMemo(
    () => toMemberOptions((members ?? []).filter(isAssignableMember)),
    [members],
  );

  return {
    options,
    isPending: enabled && query.isPending,
    isError: query.isError,
    refetch: query.refetch,
  };
}

/**
 * The classes the form offers when the screen does not say which one. The contract has no list of
 * classes (GUS-103 and GUS-170 bring `listClasses`), so they come from the lessons from today on, up
 * to a page of 100 (F2): a class whose next lesson is past the first 100 is not offered, and neither
 * is one with no lesson ahead. Only this body changes when `listClasses` exists.
 */
export function useAssignableClassOptions({ enabled }: OptionsQueryOptions): OptionsState {
  const lessonsQuery = useListLessons(
    { from: todayIsoDate(), limit: OPTIONS_LIMIT },
    { query: { enabled } },
  );
  // GUS-204: only a class that takes assignments (planned or in progress, not archived) is offered,
  // and so are its lessons only; the API refuses the others with 409 CLASS_NOT_ACTIVE. `GET
  // /lessons` does not say the status of the class, so the active classes are asked apart.
  const classesQuery = useListClasses(
    { status: ACTIVE_CLASS_STATUSES, archived: false, limit: OPTIONS_LIMIT },
    { query: { enabled } },
  );
  const lessons = lessonsQuery.data?.data;
  const activeClasses = classesQuery.data?.data;
  const options = useMemo(() => {
    const activeIds = new Set((activeClasses ?? []).map((schoolClass) => schoolClass.id));
    return toClassOptions((lessons ?? []).filter((lesson) => activeIds.has(lesson.class.id)));
  }, [lessons, activeClasses]);

  return {
    options,
    isPending: enabled && (lessonsQuery.isPending || classesQuery.isPending),
    isError: lessonsQuery.isError || classesQuery.isError,
    refetch: async () => {
      const [lessonsResult, classesResult] = await Promise.all([
        lessonsQuery.refetch(),
        classesQuery.refetch(),
      ]);
      return { isError: lessonsResult.isError || classesResult.isError };
    },
  };
}

export function useClassLessonOptions(
  classId: string,
  { enabled = true }: Partial<OptionsQueryOptions> = {},
): OptionsState {
  const { i18n } = useTranslation();
  const isOn = enabled && classId !== "";
  const query = useListLessons({ classId, limit: OPTIONS_LIMIT }, { query: { enabled: isOn } });
  const lessons = query.data?.data;
  const options = useMemo(
    () => toLessonOptions(lessons ?? [], i18n.language),
    [lessons, i18n.language],
  );

  return {
    options,
    isPending: isOn && query.isPending,
    isError: query.isError,
    refetch: query.refetch,
  };
}
