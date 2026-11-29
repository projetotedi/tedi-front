import { http, HttpResponse } from "msw";

import {
  AssignmentRole,
  AssignmentSource,
  AssignmentStatus,
  ClassStatus,
  CourseCategory,
  CourseStatus,
  LessonPlanListStatus,
  LessonPlanUsageStatus,
  LessonStatus,
  type ApiFieldErrorDto,
  type CancelLessonDto,
  type ClassListItemDto,
  type CourseListItemDto,
  type CourseLessonPlanItemResponseDto,
  type CourseLessonPlansResponseDto,
  type CreateLessonDto,
  type LessonAssignmentResponseDto,
  type LessonListItemResponseDto,
  type LessonPlanDetailDto,
  type LessonPlanListItemDto,
  type LessonResponseDto,
  type ListClasses200,
  type ListCourses200,
  type ListLessonPlans200,
  type ListLessons200,
  type MeResponseDto,
  type PermissionsDto,
  type RescheduleLessonDto,
  type UpdateLessonDto,
} from "@api/generated/model";
import { Role } from "@shared/lib/role";

function permissionsWith(granted: Partial<PermissionsDto>): PermissionsDto {
  return granted as PermissionsDto;
}

// The matrix of the back (docs/PERMISSIONS.md): everybody sees the lessons, and only the director
// and the coordination manage them.
const VIEWER_PERMISSIONS = permissionsWith({
  "catalog.view": "all",
  "classes.view": "all",
  "lessons.view": "all",
  "lessons.manage": "none",
});

const MANAGER_PERMISSIONS = permissionsWith({
  "catalog.view": "all",
  "classes.view": "all",
  "lessons.view": "all",
  "lessons.manage": "all",
});

const PERMISSIONS_BY_ROLE: Record<Role, PermissionsDto> = {
  [Role.member]: VIEWER_PERMISSIONS,
  [Role.director]: MANAGER_PERMISSIONS,
  [Role.coordinator]: MANAGER_PERMISSIONS,
  [Role.superadmin]: MANAGER_PERMISSIONS,
};

export function buildMeUser(role: Role = Role.coordinator): MeResponseDto {
  return {
    id: "01952ef7-0000-7000-8000-000000000001",
    name: "Ana Coordenadora",
    ra: null,
    email: null,
    role,
    permissions: PERMISSIONS_BY_ROLE[role],
    mustChangePassword: false,
  };
}

/** The same user without `lessons.view`, the permission of the routes of the module. */
export function buildMeUserWithoutLessons(role: Role = Role.coordinator): MeResponseDto {
  const user = buildMeUser(role);
  return { ...user, permissions: { ...user.permissions, "lessons.view": "none" } };
}

interface MeHandlerOptions {
  user?: MeResponseDto | null;
}

export function meHandler({ user = buildMeUser() }: MeHandlerOptions = {}) {
  return http.get("*/auth/me", () => {
    if (!user) {
      return HttpResponse.json({ statusCode: 401, message: "Unauthorized" }, { status: 401 });
    }
    return HttpResponse.json(user);
  });
}

export const LESSON_ID = "01952ef7-0000-7000-8000-0000000000f1";
export const OTHER_LESSON_ID = "01952ef7-0000-7000-8000-0000000000f2";
export const CLASS_ID = "01952ef7-0000-7000-8000-0000000000d1";
export const OTHER_CLASS_ID = "01952ef7-0000-7000-8000-0000000000d2";
export const COURSE_ID = "01952ef7-0000-7000-8000-0000000000c1";
export const EDITION_ID = "01952ef7-0000-7000-8000-0000000000e1";
export const LESSON_PLAN_ID = "01952ef7-0000-7000-8000-0000000000a1";
export const LESSON_PLAN_ID_2 = "01952ef7-0000-7000-8000-0000000000a2";
export const ARCHIVED_LESSON_PLAN_ID = "01952ef7-0000-7000-8000-0000000000a3";

export const CLASS_NAME = "Informática Básica — A";
export const OTHER_CLASS_NAME = "Informática Básica — B";
export const COURSE_NAME = "Informática Básica";

/** The period of the class of the Figma: the first and the last day a lesson of it can have. */
export const CLASS_PERIOD = { startDate: "2026-03-02", endDate: "2026-06-30" } as const;

/**
 * Response of the lesson routes: "Teclado, mouse e janelas", planned for 2026-03-10 from 09:00 to
 * 11:00 in the class "Informática Básica — A", created from the first plan of the course, never
 * rescheduled. Overrides win over any default.
 */
export function buildLesson(overrides: Partial<LessonResponseDto> = {}): LessonResponseDto {
  return {
    id: LESSON_ID,
    title: "Teclado, mouse e janelas",
    belowExpectedMonitors: false,
    attendance: { pending: false, students: { signed: 0, total: 0 } },
    coverage: {
      teacher: { confirmed: 0, expected: 1 },
      monitors: { confirmed: 0, expected: null },
    },
    objective: "Usar teclado e mouse e organizar janelas.",
    date: "2026-03-10",
    startTime: "09:00",
    endTime: "11:00",
    durationMinutes: 120,
    location: "Laboratório 2 — Bloco B",
    status: LessonStatus.planned,
    expectedStudents: 12,
    expectedMonitors: 2,
    subject: null,
    postNotes: null,
    originalDate: null,
    rescheduleReason: null,
    rescheduleNote: null,
    cancelReason: null,
    cancelledAt: null,
    cancelledById: null,
    sequenceOrder: 1,
    lessonPlan: { id: LESSON_PLAN_ID, title: "Teclado, mouse e janelas", archivedAt: null },
    class: {
      id: CLASS_ID,
      code: "INFO-A",
      name: CLASS_NAME,
      archivedAt: null,
      ...CLASS_PERIOD,
    },
    course: { id: COURSE_ID, name: COURSE_NAME },
    edition: { id: EDITION_ID, name: "2026.1" },
    createdById: "01952ef7-0000-7000-8000-000000000001",
    createdAt: "2026-02-12T12:00:00.000Z",
    updatedAt: "2026-02-12T12:00:00.000Z",
    ...overrides,
  };
}

/**
 * An item of the list and of the calendar of lessons (`GET /lessons`, `GET /lessons/calendar`):
 * "Teclado, mouse e janelas", planned for 2026-03-10 from 09:00 to 11:00 in the class "Informática
 * Básica — A" (color 0), with no teacher yet. Overrides win over any default.
 */
export function buildLessonListItem(
  overrides: Partial<LessonListItemResponseDto> = {},
): LessonListItemResponseDto {
  return {
    id: LESSON_ID,
    title: "Teclado, mouse e janelas",
    date: "2026-03-10",
    startTime: "09:00",
    endTime: "11:00",
    status: LessonStatus.planned,
    class: { id: CLASS_ID, code: "INFO-A", name: CLASS_NAME, colorIndex: 0 },
    teacher: null,
    belowExpectedMonitors: false,
    attendancePending: false,
    ...overrides,
  };
}

/** A lesson created on its own, outside the sequence of the course. */
export function buildStandaloneLesson(overrides: Partial<LessonResponseDto> = {}) {
  return buildLesson({ lessonPlan: null, sequenceOrder: null, ...overrides });
}

export function buildCancelledLesson(overrides: Partial<LessonResponseDto> = {}) {
  return buildLesson({
    status: LessonStatus.cancelled,
    cancelReason: "Feriado municipal.",
    cancelledAt: "2026-03-05T12:00:00.000Z",
    cancelledById: "01952ef7-0000-7000-8000-000000000001",
    ...overrides,
  });
}

/** A lesson that was already rescheduled once: it was on 2026-03-03 before it moved. */
export function buildRescheduledLesson(overrides: Partial<LessonResponseDto> = {}) {
  return buildLesson({
    originalDate: "2026-03-03",
    rescheduleReason: "Sala indisponível",
    rescheduleNote: "A sala foi usada para a prova.",
    ...overrides,
  });
}

/**
 * An item of `GET /lessons/:id/assignments`, which the dialog Cancelar aula counts: "Beatriz Nunes"
 * confirmed as the teacher of "Teclado, mouse e janelas", made by a coordinator, with no reason for
 * the status. The module does not import the `__tests__` of `assignments`, so the builder is written
 * here, with only what this screen reads. Overrides win over any default.
 */
export function buildLessonAssignmentRow(
  overrides: Partial<LessonAssignmentResponseDto> = {},
): LessonAssignmentResponseDto {
  return {
    id: "01952ef7-0000-7000-8000-0000000000b1",
    lessonId: LESSON_ID,
    person: { id: "01952ef7-0000-7000-8000-0000000000b9", name: "Beatriz Nunes" },
    role: AssignmentRole.teacher,
    status: AssignmentStatus.confirmed,
    statusReason: null,
    source: AssignmentSource.direct,
    note: null,
    createdById: "01952ef7-0000-7000-8000-000000000001",
    createdAt: "2026-03-01T12:00:00.000Z",
    updatedAt: "2026-03-01T12:00:00.000Z",
    reviewedById: "01952ef7-0000-7000-8000-000000000001",
    reviewedAt: "2026-03-01T12:00:00.000Z",
    cancelledById: null,
    cancelledAt: null,
    ...overrides,
  };
}

/** An item of the sequence of a course (`GET /courses/:id/lesson-plans`). */
export function buildSequenceItem(
  overrides: Partial<CourseLessonPlanItemResponseDto> = {},
): CourseLessonPlanItemResponseDto {
  return {
    lessonPlanId: LESSON_PLAN_ID,
    position: 1,
    title: "Teclado, mouse e janelas",
    contents: ["Teclado e mouse", "Janelas do sistema"],
    expectedDurationMinutes: 120,
    materialUrl: null,
    courseCount: 1,
    archivedAt: null,
    ...overrides,
  };
}

/**
 * Response of `GET /courses/:id/lesson-plans`. By default it is the sequence of the Figma with two
 * plans, "Teclado, mouse e janelas" (1) and "Senhas e privacidade" (2). The positions are renumbered
 * from 1 and the workload is the sum of the durations, as the API does.
 */
export function buildCourseLessonPlans(
  items: CourseLessonPlanItemResponseDto[] = [
    buildSequenceItem(),
    buildSequenceItem({
      lessonPlanId: LESSON_PLAN_ID_2,
      title: "Senhas e privacidade",
      expectedDurationMinutes: 90,
    }),
  ],
): CourseLessonPlansResponseDto {
  return {
    courseId: COURSE_ID,
    items: items.map((item, index) => ({ ...item, position: index + 1 })),
    plannedWorkloadMinutes: items.reduce((total, item) => total + item.expectedDurationMinutes, 0),
  };
}

/** Response of `GET /lesson-plans/:id`: the plan the lesson comes from, with its own objective. */
export function buildLessonPlanDetail(
  overrides: Partial<LessonPlanDetailDto> = {},
): LessonPlanDetailDto {
  return {
    id: LESSON_PLAN_ID,
    title: "Teclado, mouse e janelas",
    objective: "Familiarizar o aluno com o teclado, o mouse e o uso básico das janelas.",
    expectedDurationMinutes: 120,
    contents: ["Teclado e mouse", "Janelas do sistema"],
    materialUrl: null,
    archivedAt: null,
    archivedById: null,
    archiveReason: null,
    createdById: "01952ef7-0000-7000-8000-000000000001",
    createdBy: { id: "01952ef7-0000-7000-8000-000000000001", name: "Ana Coordenadora" },
    createdAt: "2026-02-01T12:00:00.000Z",
    updatedAt: "2026-02-01T12:00:00.000Z",
    status: LessonPlanUsageStatus.in_use,
    usedIn: [],
    usedInClasses: [],
    ...overrides,
  };
}

export interface ApiErrorOptions {
  statusCode: number;
  error: string;
  message?: string;
  details?: ApiFieldErrorDto[];
}

export const VALIDATION_ERROR = (details: ApiFieldErrorDto[]): ApiErrorOptions => ({
  statusCode: 400,
  error: "VALIDATION_FAILED",
  message: "Bad request.",
  details,
});

export const OUTSIDE_PERIOD_ERROR: ApiErrorOptions = {
  statusCode: 400,
  error: "LESSON_OUTSIDE_CLASS_PERIOD",
  message: "The date is outside the period of the class.",
};

export const INVALID_TIME_RANGE_ERROR: ApiErrorOptions = {
  statusCode: 400,
  error: "INVALID_TIME_RANGE",
  message: "The end of the lesson must be after its start.",
};

export const LESSON_PLAN_NOT_IN_SEQUENCE_ERROR: ApiErrorOptions = {
  statusCode: 400,
  error: "LESSON_PLAN_NOT_IN_COURSE_SEQUENCE",
  message: "The lesson plan is not in the sequence of the course at this position.",
};

export const LESSON_CANCELLED_ERROR: ApiErrorOptions = {
  statusCode: 409,
  error: "LESSON_CANCELLED",
  message: "A cancelled lesson cannot be changed.",
};

export const CLASS_ARCHIVED_ERROR: ApiErrorOptions = {
  statusCode: 409,
  error: "CLASS_ARCHIVED",
  message: "Archived classes are read-only.",
};

export const LESSON_NOT_FOUND_ERROR: ApiErrorOptions = {
  statusCode: 404,
  error: "LESSON_NOT_FOUND",
  message: "Lesson not found.",
};

function apiErrorResponse({ statusCode, error, message, details }: ApiErrorOptions) {
  return HttpResponse.json(
    { statusCode, error, message: message ?? error, ...(details ? { details } : {}) },
    { status: statusCode },
  );
}

interface HandlerOptions<TCall, TResponse = LessonResponseDto> {
  response?: TResponse;
  error?: ApiErrorOptions;
  networkError?: boolean;
  /** Holds the answer until the test resolves it, to look at the loading state. */
  delay?: Promise<void>;
  onCall?: (call: TCall) => void;
}

interface IdCall {
  id: string;
}

export interface CreateLessonCall {
  body: CreateLessonDto;
}

export interface UpdateLessonCall {
  id: string;
  body: UpdateLessonDto;
}

export interface CancelLessonCall {
  id: string;
  body: CancelLessonDto;
}

export interface RescheduleLessonCall {
  id: string;
  body: RescheduleLessonDto;
}

async function readBody<TBody>(request: Request): Promise<TBody> {
  return (await request.json()) as TBody;
}

export function getLessonHandler({
  response = buildLesson(),
  error,
  networkError = false,
  delay,
  onCall,
}: HandlerOptions<IdCall> = {}) {
  return http.get("*/lessons/:id", async ({ params }) => {
    // `/lessons/calendar` also matches `:id`: it is not a lesson, so it goes on to the next handler
    // (`listLessonsCalendarHandler`), whichever order the two were registered in.
    if (params.id === "calendar") return undefined;

    onCall?.({ id: String(params.id) });
    if (delay) await delay;

    if (networkError) return HttpResponse.error();
    if (error) return apiErrorResponse(error);
    return HttpResponse.json(response);
  });
}

export function createLessonHandler({
  response = buildLesson(),
  error,
  networkError = false,
  delay,
  onCall,
}: HandlerOptions<CreateLessonCall> = {}) {
  return http.post("*/lessons", async ({ request }) => {
    onCall?.({ body: await readBody<CreateLessonDto>(request) });
    if (delay) await delay;

    if (networkError) return HttpResponse.error();
    if (error) return apiErrorResponse(error);
    return HttpResponse.json(response, { status: 201 });
  });
}

export function updateLessonHandler({
  response = buildLesson(),
  error,
  networkError = false,
  delay,
  onCall,
}: HandlerOptions<UpdateLessonCall> = {}) {
  return http.patch("*/lessons/:id", async ({ request, params }) => {
    onCall?.({ id: String(params.id), body: await readBody<UpdateLessonDto>(request) });
    if (delay) await delay;

    if (networkError) return HttpResponse.error();
    if (error) return apiErrorResponse(error);
    return HttpResponse.json(response);
  });
}

export function cancelLessonHandler({
  response = buildCancelledLesson(),
  error,
  networkError = false,
  delay,
  onCall,
}: HandlerOptions<CancelLessonCall> = {}) {
  return http.patch("*/lessons/:id/cancel", async ({ request, params }) => {
    onCall?.({ id: String(params.id), body: await readBody<CancelLessonDto>(request) });
    if (delay) await delay;

    if (networkError) return HttpResponse.error();
    if (error) return apiErrorResponse(error);
    return HttpResponse.json(response);
  });
}

export function rescheduleLessonHandler({
  response = buildRescheduledLesson({ date: "2026-03-17", originalDate: "2026-03-10" }),
  error,
  networkError = false,
  delay,
  onCall,
}: HandlerOptions<RescheduleLessonCall> = {}) {
  return http.patch("*/lessons/:id/reschedule", async ({ request, params }) => {
    onCall?.({ id: String(params.id), body: await readBody<RescheduleLessonDto>(request) });
    if (delay) await delay;

    if (networkError) return HttpResponse.error();
    if (error) return apiErrorResponse(error);
    return HttpResponse.json(response);
  });
}

/**
 * `GET /lessons/:id/assignments`, what the dialog Cancelar aula reads to count who is affected. With
 * no assignment by default, so the dialog says nobody is affected unless the test gives a list.
 */
export function listLessonAssignmentsHandler({
  response = [],
  error,
  networkError = false,
  delay,
  onCall,
}: HandlerOptions<IdCall, LessonAssignmentResponseDto[]> = {}) {
  return http.get("*/lessons/:id/assignments", async ({ params }) => {
    onCall?.({ id: String(params.id) });
    if (delay) await delay;

    if (networkError) return HttpResponse.error();
    if (error) return apiErrorResponse(error);
    return HttpResponse.json(response);
  });
}

export function listCourseLessonPlansHandler({
  response = buildCourseLessonPlans(),
  error,
  networkError = false,
  delay,
  onCall,
}: HandlerOptions<IdCall, CourseLessonPlansResponseDto> = {}) {
  return http.get("*/courses/:id/lesson-plans", async ({ params }) => {
    onCall?.({ id: String(params.id) });
    if (delay) await delay;

    if (networkError) return HttpResponse.error();
    if (error) return apiErrorResponse(error);
    return HttpResponse.json(response);
  });
}

type LessonPlanDetailResponse = LessonPlanDetailDto | ((id: string) => LessonPlanDetailDto);

export function getLessonPlanHandler({
  response = buildLessonPlanDetail(),
  error,
  networkError = false,
  delay,
  onCall,
}: HandlerOptions<IdCall, LessonPlanDetailResponse> = {}) {
  return http.get("*/lesson-plans/:id", async ({ params }) => {
    const id = String(params.id);
    onCall?.({ id });
    if (delay) await delay;

    if (networkError) return HttpResponse.error();
    if (error) return apiErrorResponse(error);
    return HttpResponse.json(typeof response === "function" ? response(id) : response);
  });
}

/** An item of `GET /classes`: "Informática Básica — A", in progress, with the period of the Figma. */
export function buildClassListItem(overrides: Partial<ClassListItemDto> = {}): ClassListItemDto {
  return {
    id: CLASS_ID,
    code: "INFO-A",
    name: CLASS_NAME,
    course: {
      id: COURSE_ID,
      name: COURSE_NAME,
      category: CourseCategory.basic,
      status: CourseStatus.active,
    },
    edition: { id: EDITION_ID, name: "2026.1" },
    ...CLASS_PERIOD,
    capacity: 15,
    enrolledCount: 12,
    status: ClassStatus.in_progress,
    archivedAt: null,
    ...overrides,
  };
}

/** The second class of the tests: the same course, the code B, another period. */
export function buildOtherClassListItem(
  overrides: Partial<ClassListItemDto> = {},
): ClassListItemDto {
  return buildClassListItem({
    id: OTHER_CLASS_ID,
    code: "INFO-B",
    name: OTHER_CLASS_NAME,
    startDate: "2026-04-06",
    endDate: "2026-07-31",
    ...overrides,
  });
}

/** A page of `GET /classes`: `total` can be more than the items of the page. */
export function buildClassesPage(
  items: ClassListItemDto[] = [buildClassListItem(), buildOtherClassListItem()],
  {
    total = items.length,
    page = 1,
    limit = 100,
  }: { total?: number; page?: number; limit?: number } = {},
): ListClasses200 {
  return { data: items, total, page, limit };
}

/** The query of a request to a list, as an object of the parameters that were sent. */
export type ListCall = Record<string, string>;

/**
 * `GET /classes`: the filter "Turma" and the choice of the class of "+ Nova aula" read it. Without
 * `response` it answers the two classes of the tests.
 */
export function listClassesHandler({
  response = buildClassesPage(),
  error,
  networkError = false,
  delay,
  onCall,
}: HandlerOptions<ListCall, ListClasses200> = {}) {
  return http.get("*/classes", async ({ request }) => {
    onCall?.(Object.fromEntries(new URL(request.url).searchParams));
    if (delay) await delay;

    if (networkError) return HttpResponse.error();
    if (error) return apiErrorResponse(error);
    return HttpResponse.json(response);
  });
}

/** An item of `GET /courses`: "Informática Básica", active, with the two plans of the Figma. */
export function buildCourseListItem(overrides: Partial<CourseListItemDto> = {}): CourseListItemDto {
  return {
    id: COURSE_ID,
    name: COURSE_NAME,
    category: CourseCategory.basic,
    status: CourseStatus.active,
    lessonPlanCount: 2,
    plannedWorkloadMinutes: 210,
    prerequisites: [],
    createdAt: "2026-01-10T12:00:00.000Z",
    ...overrides,
  };
}

/** A page of `GET /courses`. */
export function buildCoursesPage(
  items: CourseListItemDto[] = [buildCourseListItem()],
  { total = items.length, page = 1, limit = 100 } = {},
): ListCourses200 {
  return { data: items, total, page, limit };
}

/** `GET /courses`: the filter "Curso" of the calendar reads it. */
export function listCoursesHandler({
  response = buildCoursesPage(),
  error,
  networkError = false,
  delay,
  onCall,
}: HandlerOptions<ListCall, ListCourses200> = {}) {
  return http.get("*/courses", async ({ request }) => {
    onCall?.(Object.fromEntries(new URL(request.url).searchParams));
    if (delay) await delay;

    if (networkError) return HttpResponse.error();
    if (error) return apiErrorResponse(error);
    return HttpResponse.json(response);
  });
}

/** An item of `GET /lesson-plans`: "Teclado, mouse e janelas", in use by one course. */
export function buildLessonPlanListItem(
  overrides: Partial<LessonPlanListItemDto> = {},
): LessonPlanListItemDto {
  return {
    id: LESSON_PLAN_ID,
    title: "Teclado, mouse e janelas",
    contents: ["Teclado e mouse", "Janelas do sistema"],
    expectedDurationMinutes: 120,
    materialUrl: null,
    courseCount: 1,
    classCount: 0,
    status: LessonPlanListStatus.in_use,
    archivedAt: null,
    updatedAt: "2026-02-01T12:00:00.000Z",
    ...overrides,
  };
}

/** A page of `GET /lesson-plans`: the two plans of the course of the tests. */
export function buildLessonPlansPage(
  items: LessonPlanListItemDto[] = [
    buildLessonPlanListItem(),
    buildLessonPlanListItem({ id: LESSON_PLAN_ID_2, title: "Senhas e privacidade" }),
  ],
  { total = items.length, page = 1, limit = 100 } = {},
): ListLessonPlans200 {
  return { data: items, total, page, limit };
}

/** `GET /lesson-plans`: the filter "Plano de aula" of both screens reads it. */
export function listLessonPlansHandler({
  response = buildLessonPlansPage(),
  error,
  networkError = false,
  delay,
  onCall,
}: HandlerOptions<ListCall, ListLessonPlans200> = {}) {
  return http.get("*/lesson-plans", async ({ request }) => {
    onCall?.(Object.fromEntries(new URL(request.url).searchParams));
    if (delay) await delay;

    if (networkError) return HttpResponse.error();
    if (error) return apiErrorResponse(error);
    return HttpResponse.json(response);
  });
}

/** A page of `GET /lessons`: `total` can be more than the items of the page. */
export function buildLessonsPage(
  items: LessonListItemResponseDto[] = [buildLessonListItem()],
  { total = items.length, page = 1, limit = 10 } = {},
): ListLessons200 {
  return { data: items, total, page, limit };
}

/** `GET /lessons`: the list of lessons. `onCall` gets the query that was sent, as an object. */
export function listLessonsHandler({
  response = buildLessonsPage(),
  error,
  networkError = false,
  delay,
  onCall,
}: HandlerOptions<ListCall, ListLessons200> = {}) {
  return http.get("*/lessons", async ({ request }) => {
    onCall?.(Object.fromEntries(new URL(request.url).searchParams));
    if (delay) await delay;

    if (networkError) return HttpResponse.error();
    if (error) return apiErrorResponse(error);
    return HttpResponse.json(response);
  });
}

/** `GET /lessons/calendar`: the lessons of a period, with no page. */
export function listLessonsCalendarHandler({
  response = [buildLessonListItem()],
  error,
  networkError = false,
  delay,
  onCall,
}: HandlerOptions<ListCall, LessonListItemResponseDto[]> = {}) {
  return http.get("*/lessons/calendar", async ({ request }) => {
    onCall?.(Object.fromEntries(new URL(request.url).searchParams));
    if (delay) await delay;

    if (networkError) return HttpResponse.error();
    if (error) return apiErrorResponse(error);
    return HttpResponse.json(response);
  });
}
