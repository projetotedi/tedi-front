import type { QueryClient } from "@tanstack/react-query";

import {
  getListLessonAssignmentsQueryKey,
  getListMyAssignmentsQueryKey,
  getListOpenLessonsQueryKey,
  getListPendingApplicationsQueryKey,
} from "@api/generated/assignments/assignments";
import {
  getGetLessonPlanQueryKey,
  getListLessonPlansQueryKey,
} from "@api/generated/catalog/catalog";
import { getGetClassQueryKey } from "@api/generated/classes/classes";
import {
  getGetLessonQueryKey,
  getListLessonsCalendarQueryKey,
  getListLessonsQueryKey,
  getPreviewClassLessonsUrl,
} from "@api/generated/lessons/lessons";
import type { LessonResponseDto } from "@api/generated/model";

/** `/lessons`: the first element of the key of every list of lessons, whatever its filters. */
const [LESSON_LISTS_KEY] = getListLessonsQueryKey();
/** `/lessons/calendar`: the same for the calendar, which is a list too, by period. */
const [LESSON_CALENDAR_KEY] = getListLessonsCalendarQueryKey();

function isLessonListKey(queryKey: readonly unknown[]): boolean {
  return queryKey[0] === LESSON_LISTS_KEY || queryKey[0] === LESSON_CALENDAR_KEY;
}

/** `/lesson-plans`: the key of every list of lesson plans, and the start of the path of each plan. */
const [LESSON_PLANS_KEY] = getListLessonPlansQueryKey();

function isLessonPlanKey(queryKey: readonly unknown[]): boolean {
  const [path] = queryKey;
  return (
    typeof path === "string" &&
    (path === LESSON_PLANS_KEY || path.startsWith(`${LESSON_PLANS_KEY}/`))
  );
}

/** `/members/:id/assignments`: the list of one member, which is the first element of its key. */
const MEMBER_ASSIGNMENTS_KEY = /^\/members\/[^/]+\/assignments$/;

function isMemberAssignmentsKey(queryKey: readonly unknown[]): boolean {
  const [path] = queryKey;
  return typeof path === "string" && MEMBER_ASSIGNMENTS_KEY.test(path);
}

/**
 * What the app has to know after a lesson is created, edited, cancelled or rescheduled, with the
 * lesson the API answered:
 *
 * - the detail of that lesson becomes the answer (`originalDate`, `status` and the rest), so the
 *   screen that shows it changes with no new `GET`;
 * - every list of lessons and the calendar are out of date (the lesson may have moved, changed its
 *   status or appeared), whatever filter or period they were read with: they are fetched again when
 *   somebody looks at them, or right away if one is on the screen;
 * - the detail of the class is out of date too: its summary and its lessons change;
 * - the lesson plan the lesson comes from, and every list of lesson plans: the detail of the plan
 *   lists the classes that used it (`usedInClasses`) and the list counts them (`classCount`), and a
 *   lesson that is created or cancelled can put its class in or take it out (GUS-181). The detail
 *   may be in the cache from before the lesson: choosing the plan in the form of a new lesson reads
 *   it (`fetchLessonPlanPrefill`, under the same key), so without this the plan would show no class
 *   right after the lesson that made it count.
 *
 * The other lessons are not touched. A key the list screens add later has to fall under one of the
 * two prefixes above, or come in here. Importing the keys of `catalog` is importing the contract,
 * not the module: they are generated.
 */
export async function applySavedLesson(
  queryClient: QueryClient,
  lesson: LessonResponseDto,
): Promise<void> {
  queryClient.setQueryData(getGetLessonQueryKey(lesson.id), lesson);

  await Promise.all([
    queryClient.invalidateQueries({ predicate: ({ queryKey }) => isLessonListKey(queryKey) }),
    queryClient.invalidateQueries({ queryKey: getGetClassQueryKey(lesson.class.id) }),
    queryClient.invalidateQueries({ queryKey: getListLessonPlansQueryKey() }),
    lesson.lessonPlan === null
      ? undefined
      : queryClient.invalidateQueries({
          queryKey: getGetLessonPlanQueryKey(lesson.lessonPlan.id),
        }),
  ]);
}

/**
 * What the app has to know after a lesson is cancelled, with the lesson the API answered
 * (GUS-184). Cancelling ends the places in it (GUS-179): the confirmed assignments and the pending
 * direct ones become `cancelled`, and the pending applications become `expired` and leave the queue.
 * So, besides everything `applySavedLesson` does (the detail becomes the answer, the lists of
 * lessons, the calendar, the class, the plan of the lesson and the lists of plans are out of date):
 *
 * - the assignments of that lesson (`/lessons/:id/assignments`), which carry the new status and the
 *   reason of each one;
 * - the queue of applications (`/applications`, whatever its parameters), so the button
 *   "Candidaturas pendentes (N)" and its dialog stop counting the lesson;
 * - what the member who applies sees: the agenda (`/me/assignments`) and the lessons with a vacancy
 *   (`/me/open-lessons`), whatever period they were read with;
 * - the assignments of **every** member (`/members/:id/assignments`), by a predicate: the list of
 *   the assignments of the lesson says who was in it, but that read can have failed, so the
 *   cancellation does not depend on it and marks the list of each member. They are fetched again
 *   when somebody looks at them.
 *
 * Importing the keys of `assignments` is importing the contract, not the module: they are
 * generated. The hours and the attendance are not touched here: the cancellation did not tell them
 * before either.
 */
export async function applyCancelledLesson(
  queryClient: QueryClient,
  lesson: LessonResponseDto,
): Promise<void> {
  await Promise.all([
    applySavedLesson(queryClient, lesson),
    queryClient.invalidateQueries({ queryKey: getListLessonAssignmentsQueryKey(lesson.id) }),
    queryClient.invalidateQueries({ queryKey: getListPendingApplicationsQueryKey() }),
    queryClient.invalidateQueries({ queryKey: getListMyAssignmentsQueryKey() }),
    queryClient.invalidateQueries({ queryKey: getListOpenLessonsQueryKey() }),
    queryClient.invalidateQueries({
      predicate: ({ queryKey }) => isMemberAssignmentsKey(queryKey),
    }),
  ]);
}

/**
 * The detail of one lesson is out of date: the API said it is cancelled, or that it is gone, so
 * whatever shows it should ask again and show what is true now.
 */
export function invalidateLesson(queryClient: QueryClient, lessonId: string): Promise<void> {
  return queryClient.invalidateQueries({ queryKey: getGetLessonQueryKey(lessonId) });
}

/**
 * What the app has to know after the lessons of a class are generated:
 *
 * - the detail of the class (`getClass`): `summary.lessonsTotal` changes from nothing to the
 *   number of lessons, and is what the card Resumo shows;
 * - every list of lessons (`listLessons`, whose key has the filters after the path, so the key
 *   without them is the prefix of all) and the calendar of lessons, so "Aulas da turma" lists the
 *   lessons and any other screen that lists them opens up to date, with no reload;
 * - the previews of the class are dropped: they described a class with no lessons, and any new one
 *   would be answered with 409 `LESSONS_ALREADY_GENERATED`;
 * - everything under `/lesson-plans` (the lists and the detail of each plan): every plan of the
 *   sequence of the course now has this class among the classes that used it (`usedInClasses`,
 *   `classCount`, GUS-181), and which plans those are is the API's answer, not the cache's.
 *
 * Importing the keys of `classes` and `catalog` is importing the contract, not the module: they are
 * generated.
 */
export async function invalidateAfterLessonsGenerated(
  queryClient: QueryClient,
  classId: string,
): Promise<void> {
  queryClient.removeQueries({ queryKey: [getPreviewClassLessonsUrl(classId)] });

  await Promise.all([
    queryClient.invalidateQueries({ queryKey: getGetClassQueryKey(classId) }),
    queryClient.invalidateQueries({ queryKey: getListLessonsQueryKey() }),
    queryClient.invalidateQueries({ queryKey: getListLessonsCalendarQueryKey() }),
    queryClient.invalidateQueries({ predicate: ({ queryKey }) => isLessonPlanKey(queryKey) }),
  ]);
}
