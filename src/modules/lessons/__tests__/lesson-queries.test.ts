import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

import {
  getListLessonAssignmentsQueryKey,
  getListMemberAssignmentsQueryKey,
  getListMyAssignmentsQueryKey,
  getListOpenLessonsQueryKey,
  getListPendingApplicationsQueryKey,
} from "@api/generated/assignments/assignments";
import {
  getGetLessonPlanQueryKey,
  getGetLessonPlanUsageQueryKey,
  getListLessonPlansQueryKey,
} from "@api/generated/catalog/catalog";
import { getGetClassQueryKey } from "@api/generated/classes/classes";
import {
  getGetLessonQueryKey,
  getListLessonsCalendarQueryKey,
  getListLessonsQueryKey,
} from "@api/generated/lessons/lessons";
import { getGetMemberQueryKey, getListMembersQueryKey } from "@api/generated/people/people";

import { fetchLessonPlanPrefill } from "../lib/lesson-plan-prefill";
import { applyCancelledLesson, applySavedLesson, invalidateLesson } from "../lib/lesson-queries";
import {
  buildCancelledLesson,
  buildLesson,
  buildLessonPlanDetail,
  buildRescheduledLesson,
  buildStandaloneLesson,
  CLASS_ID,
  getLessonPlanHandler,
  LESSON_ID,
  LESSON_PLAN_ID,
  LESSON_PLAN_ID_2,
  OTHER_LESSON_ID,
} from "./handlers";
import { server, setupLessonsTestServer } from "./test-utils";

setupLessonsTestServer();

function createQueryClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

/** Like the QueryClient of the app, which retries a query that failed with a 5xx or a network error. */
function createRetryingQueryClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: 2, retryDelay: 0 } } });
}

const isInvalidated = (queryClient: QueryClient, key: readonly unknown[]) =>
  queryClient.getQueryState(key)?.isInvalidated;

/** A cache with a list, the calendar, two lessons, the class and something that is not a lesson. */
function seededQueryClient() {
  const queryClient = createQueryClient();
  const keys = {
    list: [...getListLessonsQueryKey({ page: 1 })] as const,
    calendar: [
      ...getListLessonsCalendarQueryKey({ from: "2026-03-01", to: "2026-03-31" }),
    ] as const,
    lesson: getGetLessonQueryKey(LESSON_ID),
    otherLesson: getGetLessonQueryKey(OTHER_LESSON_ID),
    class: getGetClassQueryKey(CLASS_ID),
    course: ["/courses/x"] as const,
  };

  queryClient.setQueryData(keys.list, { data: [], total: 0 });
  queryClient.setQueryData(keys.calendar, []);
  queryClient.setQueryData(keys.lesson, buildLesson());
  queryClient.setQueryData(keys.otherLesson, buildLesson({ id: OTHER_LESSON_ID }));
  queryClient.setQueryData(keys.class, { id: CLASS_ID });
  queryClient.setQueryData(keys.course, { id: "x" });

  return { queryClient, keys };
}

describe("applySavedLesson", () => {
  it("writes the response into the getLesson cache, so the detail shows it with no new request", async () => {
    const { queryClient, keys } = seededQueryClient();
    const saved = buildRescheduledLesson({ date: "2026-03-17", originalDate: "2026-03-10" });

    await applySavedLesson(queryClient, saved);

    expect(queryClient.getQueryData(keys.lesson)).toEqual(saved);
    expect(isInvalidated(queryClient, keys.lesson)).toBe(false);
  });

  it("writes the detail of a lesson that was not in the cache yet (a lesson that was just created)", async () => {
    const queryClient = createQueryClient();
    const created = buildLesson();

    await applySavedLesson(queryClient, created);

    expect(queryClient.getQueryData(getGetLessonQueryKey(created.id))).toEqual(created);
  });

  it("invalidates /lessons and /lessons/calendar and the class detail, keeps other lessons", async () => {
    const { queryClient, keys } = seededQueryClient();

    await applySavedLesson(queryClient, buildLesson());

    expect(isInvalidated(queryClient, keys.list)).toBe(true);
    expect(isInvalidated(queryClient, keys.calendar)).toBe(true);
    expect(isInvalidated(queryClient, keys.class)).toBe(true);
    expect(isInvalidated(queryClient, keys.otherLesson)).toBe(false);
    expect(isInvalidated(queryClient, keys.course)).toBe(false);
  });

  it("invalidates the class the lesson belongs to, and not another one", async () => {
    const { queryClient } = seededQueryClient();
    const otherClassKey = getGetClassQueryKey("01952ef7-0000-7000-8000-0000000000d9");
    queryClient.setQueryData(otherClassKey, { id: "other" });

    await applySavedLesson(queryClient, buildLesson());

    expect(isInvalidated(queryClient, getGetClassQueryKey(CLASS_ID))).toBe(true);
    expect(isInvalidated(queryClient, otherClassKey)).toBe(false);
  });
});

/**
 * A cache with what shows the classes that used a lesson plan (GUS-181): the detail of the plan of
 * the lesson, of another plan, a list of plans, and the simulation of a change of the plan, which
 * the classes of the plan do not change.
 */
function seededWithLessonPlans() {
  const queryClient = createQueryClient();
  const keys = {
    plan: getGetLessonPlanQueryKey(LESSON_PLAN_ID),
    otherPlan: getGetLessonPlanQueryKey(LESSON_PLAN_ID_2),
    plans: [...getListLessonPlansQueryKey({ page: 1, limit: 7, sort: "title" })] as const,
    usage: [
      ...getGetLessonPlanUsageQueryKey(LESSON_PLAN_ID, { expectedDurationMinutes: 120 }),
    ] as const,
  };
  queryClient.setQueryData(keys.plan, buildLessonPlanDetail());
  queryClient.setQueryData(keys.otherPlan, buildLessonPlanDetail({ id: LESSON_PLAN_ID_2 }));
  queryClient.setQueryData(keys.plans, { data: [], total: 0, page: 1, limit: 7 });
  queryClient.setQueryData(keys.usage, { courses: [] });

  return { queryClient, keys };
}

describe("applySavedLesson and the lesson plans (GUS-181)", () => {
  it("marks the plan of the lesson and every list of plans as out of date, and not another plan", async () => {
    const { queryClient, keys } = seededWithLessonPlans();

    await applySavedLesson(queryClient, buildLesson());

    expect(isInvalidated(queryClient, keys.plan)).toBe(true);
    expect(isInvalidated(queryClient, keys.plans)).toBe(true);
    expect(isInvalidated(queryClient, keys.otherPlan)).toBe(false);
    expect(isInvalidated(queryClient, keys.usage)).toBe(false);
  });

  it("marks the plan read by the form of the new lesson, so it shows the class after the save (PLA-04)", async () => {
    server.use(getLessonPlanHandler({ response: buildLessonPlanDetail({ usedInClasses: [] }) }));
    const queryClient = createQueryClient();
    await fetchLessonPlanPrefill(queryClient, LESSON_PLAN_ID);
    expect(isInvalidated(queryClient, getGetLessonPlanQueryKey(LESSON_PLAN_ID))).toBe(false);

    await applySavedLesson(queryClient, buildLesson());

    expect(isInvalidated(queryClient, getGetLessonPlanQueryKey(LESSON_PLAN_ID))).toBe(true);
  });

  it("marks only the lists of plans for a lesson with no plan", async () => {
    const { queryClient, keys } = seededWithLessonPlans();

    await applySavedLesson(queryClient, buildStandaloneLesson());

    expect(isInvalidated(queryClient, keys.plans)).toBe(true);
    expect(isInvalidated(queryClient, keys.plan)).toBe(false);
    expect(isInvalidated(queryClient, keys.otherPlan)).toBe(false);
  });
});

describe("applyCancelledLesson", () => {
  const MEMBER_A_ID = "01952ef7-0000-7000-8000-0000000000b1";
  const MEMBER_B_ID = "01952ef7-0000-7000-8000-0000000000b2";

  /** The seeded cache, plus what cancelling a lesson changes for who is in it and who applies. */
  function seededForCancelling() {
    const { queryClient, keys } = seededQueryClient();
    const more = {
      lessonAssignments: getListLessonAssignmentsQueryKey(LESSON_ID),
      otherLessonAssignments: getListLessonAssignmentsQueryKey(OTHER_LESSON_ID),
      queue: [...getListPendingApplicationsQueryKey({ status: "pending" })] as const,
      agenda: [...getListMyAssignmentsQueryKey({ from: "2026-03-16", to: "2026-04-12" })] as const,
      openLessons: getListOpenLessonsQueryKey(),
      memberA: getListMemberAssignmentsQueryKey(MEMBER_A_ID),
      memberB: getListMemberAssignmentsQueryKey(MEMBER_B_ID),
      membersList: getListMembersQueryKey(),
      memberDetail: getGetMemberQueryKey(MEMBER_A_ID),
    };
    for (const key of Object.values(more)) queryClient.setQueryData(key, []);

    return { queryClient, keys: { ...keys, ...more } };
  }

  it("marks the queue, the agenda, the open lessons and the assignments of the lesson and of every member as out of date", async () => {
    const { queryClient, keys } = seededForCancelling();

    await applyCancelledLesson(queryClient, buildCancelledLesson());

    expect(isInvalidated(queryClient, keys.queue)).toBe(true);
    expect(isInvalidated(queryClient, keys.agenda)).toBe(true);
    expect(isInvalidated(queryClient, keys.openLessons)).toBe(true);
    expect(isInvalidated(queryClient, keys.lessonAssignments)).toBe(true);
    expect(isInvalidated(queryClient, keys.memberA)).toBe(true);
    expect(isInvalidated(queryClient, keys.memberB)).toBe(true);
  });

  it("does everything applySavedLesson does: the detail becomes the answer, and the lists, the calendar and the class are out of date", async () => {
    const { queryClient, keys } = seededForCancelling();
    const cancelled = buildCancelledLesson();

    await applyCancelledLesson(queryClient, cancelled);

    expect(queryClient.getQueryData(keys.lesson)).toEqual(cancelled);
    expect(isInvalidated(queryClient, keys.lesson)).toBe(false);
    expect(isInvalidated(queryClient, keys.list)).toBe(true);
    expect(isInvalidated(queryClient, keys.calendar)).toBe(true);
    expect(isInvalidated(queryClient, keys.class)).toBe(true);
  });

  it("leaves the other lessons, their assignments and what is not about assignments alone", async () => {
    const { queryClient, keys } = seededForCancelling();

    await applyCancelledLesson(queryClient, buildCancelledLesson());

    expect(isInvalidated(queryClient, keys.otherLesson)).toBe(false);
    expect(isInvalidated(queryClient, keys.otherLessonAssignments)).toBe(false);
    expect(isInvalidated(queryClient, keys.course)).toBe(false);
  });

  it("takes only the assignments of the members: the list of members and a member's own detail stay", async () => {
    const { queryClient, keys } = seededForCancelling();

    await applyCancelledLesson(queryClient, buildCancelledLesson());

    expect(isInvalidated(queryClient, keys.membersList)).toBe(false);
    expect(isInvalidated(queryClient, keys.memberDetail)).toBe(false);
  });

  it("marks the plan of the lesson and the lists of plans as out of date: the class may stop counting (GUS-181)", async () => {
    const { queryClient, keys } = seededWithLessonPlans();

    await applyCancelledLesson(queryClient, buildCancelledLesson());

    expect(isInvalidated(queryClient, keys.plan)).toBe(true);
    expect(isInvalidated(queryClient, keys.plans)).toBe(true);
    expect(isInvalidated(queryClient, keys.otherPlan)).toBe(false);
  });

  it("invalidates the assignments of a member nobody mentioned: it does not need to know who was in the lesson", async () => {
    const { queryClient } = seededForCancelling();
    const strangerKey = getListMemberAssignmentsQueryKey("01952ef7-0000-7000-8000-0000000000ff");
    queryClient.setQueryData(strangerKey, []);

    await applyCancelledLesson(queryClient, buildCancelledLesson());

    expect(isInvalidated(queryClient, strangerKey)).toBe(true);
  });
});

describe("invalidateLesson", () => {
  it("invalidates the detail of that lesson only", async () => {
    const { queryClient, keys } = seededQueryClient();

    await invalidateLesson(queryClient, LESSON_ID);

    expect(isInvalidated(queryClient, keys.lesson)).toBe(true);
    expect(isInvalidated(queryClient, keys.otherLesson)).toBe(false);
    expect(isInvalidated(queryClient, keys.list)).toBe(false);
    expect(isInvalidated(queryClient, keys.class)).toBe(false);
  });
});

describe("fetchLessonPlanPrefill", () => {
  it("gives the title and the objective of the plan", async () => {
    const onCall = vi.fn();
    server.use(
      getLessonPlanHandler({
        response: buildLessonPlanDetail({
          title: "Senhas e privacidade",
          objective: "Criar senhas.",
        }),
        onCall,
      }),
    );

    const prefill = await fetchLessonPlanPrefill(createQueryClient(), LESSON_PLAN_ID);

    expect(prefill).toEqual({ title: "Senhas e privacidade", objective: "Criar senhas." });
    expect(onCall).toHaveBeenCalledWith({ id: LESSON_PLAN_ID });
  });

  it("turns a plan with no objective into an empty one", async () => {
    server.use(getLessonPlanHandler({ response: buildLessonPlanDetail({ objective: null }) }));

    const prefill = await fetchLessonPlanPrefill(createQueryClient(), LESSON_PLAN_ID);

    expect(prefill.objective).toBe("");
  });

  it("never reuses an answer that is already in the cache: the plan may have been edited", async () => {
    const onCall = vi.fn();
    server.use(
      getLessonPlanHandler({ response: buildLessonPlanDetail({ title: "Novo título" }), onCall }),
    );
    const queryClient = createQueryClient();
    queryClient.setQueryData(
      [`/lesson-plans/${LESSON_PLAN_ID}`],
      buildLessonPlanDetail({ title: "Título antigo" }),
    );

    const prefill = await fetchLessonPlanPrefill(queryClient, LESSON_PLAN_ID);

    expect(onCall).toHaveBeenCalledTimes(1);
    expect(prefill.title).toBe("Novo título");
  });

  it("rejects with the error of the API", async () => {
    server.use(
      getLessonPlanHandler({ error: { statusCode: 404, error: "LESSON_PLAN_NOT_FOUND" } }),
    );

    await expect(fetchLessonPlanPrefill(createQueryClient(), LESSON_PLAN_ID)).rejects.toMatchObject(
      { statusCode: 404, error: "LESSON_PLAN_NOT_FOUND" },
    );
  });

  it("does not retry a failure, even when the QueryClient is set to retry queries", async () => {
    const onCall = vi.fn();
    server.use(
      getLessonPlanHandler({
        error: { statusCode: 500, error: "INTERNAL_SERVER_ERROR" },
        onCall,
      }),
    );

    await expect(
      fetchLessonPlanPrefill(createRetryingQueryClient(), LESSON_PLAN_ID),
    ).rejects.toMatchObject({ statusCode: 500 });
    expect(onCall).toHaveBeenCalledTimes(1);
  });
});
