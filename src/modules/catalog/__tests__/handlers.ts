import { http, HttpResponse } from "msw";

import {
  CourseCategory,
  CourseStatus,
  LessonPlanClassStatus,
  LessonPlanUsageStatus,
  type ApiFieldErrorDto,
  type ArchiveDto,
  type ClassesSummaryByCourseResponseDto,
  type CourseDetailDto,
  type CourseListItemDto,
  type CourseLessonPlanItemResponseDto,
  type CourseLessonPlansResponseDto,
  type CourseResponseDto,
  type CreateCourseDto,
  type CreateLessonPlanDto,
  type DuplicateCourseDto,
  type LessonPlanClassItemResponseDto,
  type LessonPlanDetailDto,
  type LessonPlanResponseDto,
  type LessonPlanUsageResponseDto,
  type MeResponseDto,
  type PermissionsDto,
  type ReplaceCourseLessonPlansDto,
  type UpdateCourseDto,
  type UpdateLessonPlanDto,
} from "@api/generated/model";
import {
  LessonPlanListStatus,
  type LessonPlanListItemDto,
  type ListLessonPlans200,
} from "@api/generated/model";
import { Role } from "@shared/lib/role";

import { MOCK_LESSON_PLANS, type LessonPlanMock } from "./lesson-plan-catalog";

function permissionsWith(granted: Partial<PermissionsDto>): PermissionsDto {
  return granted as PermissionsDto;
}

const MANAGER_PERMISSIONS = permissionsWith({
  "catalog.view": "all",
  "lessonPlans.manage": "all",
  "courses.manage": "all",
  "courses.duplicateArchive": "all",
});

const PERMISSIONS_BY_ROLE: Record<Role, PermissionsDto> = {
  [Role.member]: permissionsWith({
    "catalog.view": "all",
    "lessonPlans.manage": "none",
    "courses.manage": "none",
    "courses.duplicateArchive": "none",
  }),
  [Role.director]: MANAGER_PERMISSIONS,
  [Role.coordinator]: MANAGER_PERMISSIONS,
  [Role.superadmin]: MANAGER_PERMISSIONS,
};

/**
 * The person logged in, with the permissions of `role` in this module plus `granted`. The matrix
 * here has only what the catalog asks for; a test that needs a permission of another module (to
 * link to a class, to create one) grants it.
 */
export function buildMeUser(
  role: Role = Role.coordinator,
  granted: Partial<PermissionsDto> = {},
): MeResponseDto {
  return {
    id: "01952ef7-0000-7000-8000-000000000001",
    name: "Ana Coordenadora",
    ra: null,
    email: null,
    role,
    permissions: { ...PERMISSIONS_BY_ROLE[role], ...granted },
    mustChangePassword: false,
  };
}

/**
 * The coordinator of these tests who can also see the classes (`classes.view`, which the back grants
 * every profile and the matrix of this module leaves out), plus `granted`: the screens of the catalog
 * that show classes, by a slot or by a link, are only drawn for them with it.
 */
export function buildMeUserWithClasses(granted: Partial<PermissionsDto> = {}): MeResponseDto {
  return buildMeUser(Role.coordinator, { "classes.view": "all", ...granted });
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

export const LESSON_PLAN_ID = "01952ef7-0000-7000-8000-0000000000a1";

export function buildLessonPlan(
  overrides: Partial<LessonPlanResponseDto> = {},
): LessonPlanResponseDto {
  return {
    id: LESSON_PLAN_ID,
    title: "Teclado, mouse e janelas",
    objective: "Familiarizar o aluno com o teclado, o mouse e o uso básico das janelas.",
    expectedDurationMinutes: 90,
    contents: ["Teclado e mouse", "Janelas do sistema"],
    materialUrl: "https://drive.google.com/file/d/exemplo/view",
    archivedAt: null,
    archivedById: null,
    archiveReason: null,
    createdById: "01952ef7-0000-7000-8000-000000000001",
    createdAt: "2026-10-01T13:00:00.000Z",
    updatedAt: "2026-10-01T13:00:00.000Z",
    ...overrides,
  };
}

export function buildArchivedLessonPlan(
  overrides: Partial<LessonPlanResponseDto> = {},
): LessonPlanResponseDto {
  return buildLessonPlan({
    archivedAt: "2026-10-10T13:00:00.000Z",
    archivedById: "01952ef7-0000-7000-8000-000000000001",
    archiveReason: "Conteúdo revisado em um novo plano.",
    ...overrides,
  });
}

export const LESSON_PLAN_CREATOR_NAME = "Beatriz Nunes";

/** Response of `GET /lesson-plans/:id`: the `buildLessonPlan` plan, unused, with its creator. */
export function buildLessonPlanDetail(
  overrides: Partial<LessonPlanDetailDto> = {},
): LessonPlanDetailDto {
  const plan = buildLessonPlan();

  return {
    ...plan,
    status: LessonPlanUsageStatus.unused,
    createdBy: { id: plan.createdById, name: LESSON_PLAN_CREATOR_NAME },
    usedIn: [],
    usedInClasses: [],
    ...overrides,
  };
}

export function buildArchivedLessonPlanDetail(
  overrides: Partial<LessonPlanDetailDto> = {},
): LessonPlanDetailDto {
  return buildLessonPlanDetail({
    archivedAt: "2026-10-10T13:00:00.000Z",
    archivedById: "01952ef7-0000-7000-8000-000000000001",
    archiveReason: "Conteúdo revisado em um novo plano.",
    ...overrides,
  });
}

export const COURSE_SOCIAL_NETWORKS = {
  courseId: "01952ef7-0000-7000-8000-0000000000c1",
  courseName: "Redes Sociais com Segurança",
} as const;

export const COURSE_SMARTPHONES = {
  courseId: "01952ef7-0000-7000-8000-0000000000c2",
  courseName: "Smartphones no dia a dia",
} as const;

export const COURSE_ID = COURSE_SOCIAL_NETWORKS.courseId;

export const CLASS_T1_ID = "01952ef7-0000-7000-8000-0000000000d1";

/**
 * An item of `usedInClasses` of the detail of a plan: the class T1 of 2026.1, in progress, in the
 * course Redes Sociais com Segurança, with no name of its own (the code is what identifies it).
 */
export function buildLessonPlanClass(
  overrides: Partial<LessonPlanClassItemResponseDto> = {},
): LessonPlanClassItemResponseDto {
  return {
    classId: CLASS_T1_ID,
    classCode: "T1",
    className: null,
    ...COURSE_SOCIAL_NETWORKS,
    editionId: "01952ef7-0000-7000-8000-0000000000e1",
    editionName: "2026.1",
    classStatus: LessonPlanClassStatus.in_progress,
    classArchivedAt: null,
    ...overrides,
  };
}

/**
 * An item of the sequence of a course (`GET /courses/:id/lesson-plans`): "Conhecendo o WhatsApp",
 * a plan with a real (UUID) id. The `lesson-plan-NN` ids of the mock catalog are not UUIDs.
 */
export function buildSequenceItem(
  overrides: Partial<CourseLessonPlanItemResponseDto> = {},
): CourseLessonPlanItemResponseDto {
  return {
    lessonPlanId: "01952ef7-0000-7000-8000-0000000000b1",
    position: 1,
    title: "Conhecendo o WhatsApp",
    contents: ["WhatsApp: mensagens e áudios"],
    expectedDurationMinutes: 90,
    materialUrl: "https://example.com/material/whatsapp",
    courseCount: 1,
    archivedAt: null,
    ...overrides,
  };
}

const LESSON_PLAN_CONTENTS_SEGMENT = "contents";

const ARCHIVED_AT = "2026-10-10T13:00:00.000Z";

/** A plan of the mock catalog (the source of the picker until GUS-95) as an item of a sequence. */
export function buildMockSequenceItem(
  lessonPlanId: string,
  overrides: Partial<CourseLessonPlanItemResponseDto> = {},
): CourseLessonPlanItemResponseDto {
  const plan = MOCK_LESSON_PLANS.find((candidate) => candidate.id === lessonPlanId);
  if (plan === undefined) throw new Error(`No mock lesson plan "${lessonPlanId}"`);

  return toSequenceItem(plan, overrides);
}

function toSequenceItem(
  plan: LessonPlanMock,
  overrides: Partial<CourseLessonPlanItemResponseDto> = {},
): CourseLessonPlanItemResponseDto {
  return {
    lessonPlanId: plan.id,
    position: 1,
    title: plan.title,
    contents: plan.contents,
    expectedDurationMinutes: plan.expectedDurationMinutes,
    materialUrl: plan.materialUrl,
    // The API counts the course that is asking too, so a sequence item is always in at least one.
    courseCount: Math.max(plan.courseCount, 1),
    archivedAt: plan.usage === "archived" ? ARCHIVED_AT : null,
    ...overrides,
  };
}

/**
 * Response of `GET /courses/:id/lesson-plans` and `PUT /courses/:id/lesson-plans`. The positions
 * are renumbered from 1 and the workload is the sum of the durations, as the API does. By default
 * it is the sequence of the Figma, 7h in four plans: "Conhecendo o WhatsApp" (a UUID id) and three
 * plans of the mock catalog (`lesson-plan-04`, `-05` and `-06`), so the picker has plans to leave out.
 */
export function buildCourseSequence(
  items: CourseLessonPlanItemResponseDto[] = [
    buildSequenceItem(),
    buildMockSequenceItem("lesson-plan-04"),
    buildMockSequenceItem("lesson-plan-05"),
    buildMockSequenceItem("lesson-plan-06"),
  ],
): CourseLessonPlansResponseDto {
  return {
    courseId: COURSE_ID,
    items: items.map((item, index) => ({ ...item, position: index + 1 })),
    plannedWorkloadMinutes: items.reduce((total, item) => total + item.expectedDurationMinutes, 0),
  };
}

/** A plan used by two courses: an active one (2 of 4, intermediate) and an archived one (4 of 5, basic). */
export function buildInUseLessonPlanDetail(
  overrides: Partial<LessonPlanDetailDto> = {},
): LessonPlanDetailDto {
  return buildLessonPlanDetail({
    status: LessonPlanUsageStatus.in_use,
    usedIn: [
      {
        ...COURSE_SOCIAL_NETWORKS,
        category: CourseCategory.intermediate,
        position: 2,
        lessonPlanCount: 4,
        courseStatus: CourseStatus.active,
      },
      {
        ...COURSE_SMARTPHONES,
        category: CourseCategory.basic,
        position: 4,
        lessonPlanCount: 5,
        courseStatus: CourseStatus.archived,
      },
    ],
    ...overrides,
  });
}

/**
 * Response of `GET /lesson-plans/:id/usage` for the two courses of `buildInUseLessonPlanDetail`.
 * The workloads are fixed on purpose and cannot be derived from the plan duration
 * (425 -> 455 and 510 -> 540): whoever shows "7h05" and "7h35" is reading the API answer, not adding.
 */
export function buildLessonPlanUsage(
  overrides: Partial<LessonPlanUsageResponseDto> = {},
): LessonPlanUsageResponseDto {
  return {
    lessonPlanId: LESSON_PLAN_ID,
    currentDurationMinutes: 90,
    newDurationMinutes: 120,
    courses: [
      {
        ...COURSE_SOCIAL_NETWORKS,
        position: 2,
        lessonPlanCount: 4,
        currentWorkloadMinutes: 425,
        newWorkloadMinutes: 455,
      },
      {
        ...COURSE_SMARTPHONES,
        position: 4,
        lessonPlanCount: 5,
        currentWorkloadMinutes: 510,
        newWorkloadMinutes: 540,
      },
    ],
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

export const ARCHIVED_ERROR: ApiErrorOptions = {
  statusCode: 409,
  error: "LESSON_PLAN_ARCHIVED",
  message: "Archived lesson plans are read-only.",
};

export const NOT_FOUND_ERROR: ApiErrorOptions = {
  statusCode: 404,
  error: "LESSON_PLAN_NOT_FOUND",
  message: "Lesson plan not found.",
};

export const COURSE_NOT_FOUND_ERROR: ApiErrorOptions = {
  statusCode: 404,
  error: "COURSE_NOT_FOUND",
  message: "Course not found.",
};

export const COURSE_ARCHIVED_ERROR: ApiErrorOptions = {
  statusCode: 409,
  error: "COURSE_ARCHIVED",
  message: "Archived courses are read-only.",
};

/** Another course already has the name, archived ones included, ignoring case (`duplicateCourse`). */
export const COURSE_NAME_TAKEN_ERROR: ApiErrorOptions = {
  statusCode: 409,
  error: "COURSE_NAME_TAKEN",
  message: "A course with this name already exists.",
};

export const DUPLICATE_LESSON_PLAN_ERROR: ApiErrorOptions = {
  statusCode: 400,
  error: "DUPLICATE_LESSON_PLAN",
  message: "A lesson plan can be in the sequence only once.",
};

/** On the sequence the API answers an archived plan with 400, not with the 409 of the plan routes. */
export const SEQUENCE_PLAN_ARCHIVED_ERROR: ApiErrorOptions = {
  statusCode: 400,
  error: "LESSON_PLAN_ARCHIVED",
  message: "Archived lesson plans cannot enter a sequence.",
};

export const SEQUENCE_PLAN_NOT_FOUND_ERROR: ApiErrorOptions = {
  statusCode: 400,
  error: "LESSON_PLAN_NOT_FOUND",
  message: "Lesson plan not found.",
};

function apiErrorResponse({ statusCode, error, message, details }: ApiErrorOptions) {
  return HttpResponse.json(
    { statusCode, error, message: message ?? error, ...(details ? { details } : {}) },
    { status: statusCode },
  );
}

interface HandlerOptions<TCall, TResponse = LessonPlanResponseDto> {
  response?: TResponse;
  error?: ApiErrorOptions;
  networkError?: boolean;
  delay?: Promise<void>;
  onCall?: (call: TCall) => void;
}

interface CreateCall {
  body: CreateLessonPlanDto;
}

interface UpdateCall {
  id: string;
  body: UpdateLessonPlanDto;
}

interface ArchiveCall {
  id: string;
  body: ArchiveDto | undefined;
}

interface IdCall {
  id: string;
}

interface ReplaceSequenceCall {
  id: string;
  body: ReplaceCourseLessonPlansDto;
}

interface DuplicateCourseCall {
  id: string;
  body: DuplicateCourseDto;
}

interface UsageCall {
  id: string;
  /** `null` when the request does not send `expectedDurationMinutes`. */
  expectedDurationMinutes: number | null;
}

async function readBody<TBody>(request: Request): Promise<TBody | undefined> {
  const text = await request.text();
  return text ? (JSON.parse(text) as TBody) : undefined;
}

export function createLessonPlanHandler({
  response = buildLessonPlan(),
  error,
  networkError = false,
  delay,
  onCall,
}: HandlerOptions<CreateCall> = {}) {
  return http.post("*/lesson-plans", async ({ request }) => {
    onCall?.({ body: (await readBody<CreateLessonPlanDto>(request)) as CreateLessonPlanDto });
    if (delay) await delay;

    if (networkError) return HttpResponse.error();
    if (error) return apiErrorResponse(error);
    return HttpResponse.json(response, { status: 201 });
  });
}

export function getLessonPlanHandler({
  response = buildLessonPlanDetail(),
  error,
  networkError = false,
  delay,
  onCall,
}: HandlerOptions<IdCall, LessonPlanDetailDto> = {}) {
  return http.get("*/lesson-plans/:id", async ({ params }) => {
    // The API declares GET /lesson-plans/contents before :id; so does the server of the tests.
    if (params.id === LESSON_PLAN_CONTENTS_SEGMENT) return undefined;
    onCall?.({ id: String(params.id) });
    if (delay) await delay;

    if (networkError) return HttpResponse.error();
    if (error) return apiErrorResponse(error);
    return HttpResponse.json(response);
  });
}

export function getLessonPlanUsageHandler({
  response = buildLessonPlanUsage(),
  error,
  networkError = false,
  delay,
  onCall,
}: HandlerOptions<UsageCall, LessonPlanUsageResponseDto> = {}) {
  return http.get("*/lesson-plans/:id/usage", async ({ request, params }) => {
    const expectedDuration = new URL(request.url).searchParams.get("expectedDurationMinutes");
    onCall?.({
      id: String(params.id),
      expectedDurationMinutes: expectedDuration === null ? null : Number(expectedDuration),
    });
    if (delay) await delay;

    if (networkError) return HttpResponse.error();
    if (error) return apiErrorResponse(error);
    return HttpResponse.json(response);
  });
}

export function updateLessonPlanHandler({
  response = buildLessonPlan(),
  error,
  networkError = false,
  delay,
  onCall,
}: HandlerOptions<UpdateCall> = {}) {
  return http.patch("*/lesson-plans/:id", async ({ request, params }) => {
    onCall?.({
      id: String(params.id),
      body: (await readBody<UpdateLessonPlanDto>(request)) as UpdateLessonPlanDto,
    });
    if (delay) await delay;

    if (networkError) return HttpResponse.error();
    if (error) return apiErrorResponse(error);
    return HttpResponse.json(response);
  });
}

export function archiveLessonPlanHandler({
  response = buildArchivedLessonPlan(),
  error,
  networkError = false,
  delay,
  onCall,
}: HandlerOptions<ArchiveCall> = {}) {
  return http.patch("*/lesson-plans/:id/archive", async ({ request, params }) => {
    onCall?.({ id: String(params.id), body: await readBody<ArchiveDto>(request) });
    if (delay) await delay;

    if (networkError) return HttpResponse.error();
    if (error) return apiErrorResponse(error);
    return HttpResponse.json(response);
  });
}

export function unarchiveLessonPlanHandler({
  response = buildLessonPlan(),
  error,
  networkError = false,
  delay,
  onCall,
}: HandlerOptions<IdCall> = {}) {
  return http.patch("*/lesson-plans/:id/unarchive", async ({ params }) => {
    onCall?.({ id: String(params.id) });
    if (delay) await delay;

    if (networkError) return HttpResponse.error();
    if (error) return apiErrorResponse(error);
    return HttpResponse.json(response);
  });
}

export function listCourseLessonPlansHandler({
  response = buildCourseSequence(),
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

export const COURSE_CREATOR_NAME = "Ana Paula Torres";

/**
 * Response of `GET /courses/:id`: "Redes Sociais com Segurança" as in the Figma. It is active, has
 * the default sequence (7h in four plans), one prerequisite and no course that requires it.
 * `lessonPlanCount` and `plannedWorkloadMinutes` follow `lessonPlans`, as the API derives them, so
 * a test that changes the plans does not have to repeat the sum; an override still wins.
 * The dates are at noon UTC, so they stay on the same day in any time zone of the browser.
 */
export function buildCourseDetail(overrides: Partial<CourseDetailDto> = {}): CourseDetailDto {
  const lessonPlans = overrides.lessonPlans ?? buildCourseSequence().items;

  return {
    id: COURSE_ID,
    name: COURSE_SOCIAL_NETWORKS.courseName,
    archivedAt: null,
    archiveReason: null,
    category: CourseCategory.intermediate,
    status: CourseStatus.active,
    createdAt: "2024-02-12T12:00:00.000Z",
    updatedAt: "2026-10-01T12:00:00.000Z",
    description: "WhatsApp, Instagram e os golpes mais comuns.",
    objective: "Participar das redes sociais reconhecendo os riscos.",
    createdBy: { id: "01952ef7-0000-7000-8000-000000000002", name: COURSE_CREATOR_NAME },
    lessonPlans,
    lessonPlanCount: lessonPlans.length,
    plannedWorkloadMinutes: lessonPlans.reduce(
      (total, item) => total + item.expectedDurationMinutes,
      0,
    ),
    prerequisites: [
      {
        id: COURSE_SMARTPHONES.courseId,
        name: COURSE_SMARTPHONES.courseName,
        category: CourseCategory.basic,
        status: CourseStatus.active,
      },
    ],
    requiredBy: [],
    ...overrides,
  };
}

/** When and why the course of `buildArchivedCourseDetail` was archived (noon UTC: same day anywhere). */
export const COURSE_ARCHIVED_AT = "2026-10-14T12:00:00.000Z";
export const COURSE_ARCHIVE_REASON = "Conteúdo substituído pelo curso Redes Sociais 2026.";

export function buildArchivedCourseDetail(
  overrides: Partial<CourseDetailDto> = {},
): CourseDetailDto {
  return buildCourseDetail({
    status: CourseStatus.archived,
    archivedAt: COURSE_ARCHIVED_AT,
    archiveReason: COURSE_ARCHIVE_REASON,
    ...overrides,
  });
}

/**
 * `GET /courses/:id`. `response` can be a function of the id in the path, for a test that moves
 * from one course to another and needs each one to answer with its own data.
 */
export function getCourseHandler({
  response = buildCourseDetail(),
  error,
  networkError = false,
  delay,
  onCall,
}: Omit<HandlerOptions<IdCall, CourseDetailDto>, "response"> & {
  response?: CourseDetailDto | ((id: string) => CourseDetailDto);
} = {}) {
  return http.get("*/courses/:id", async ({ params }) => {
    const id = String(params.id);
    onCall?.({ id });
    if (delay) await delay;

    if (networkError) return HttpResponse.error();
    if (error) return apiErrorResponse(error);
    return HttpResponse.json(typeof response === "function" ? response(id) : response);
  });
}

/** What the API knows about each plan: the plans of the default sequence and the mock catalog. */
function defaultSequenceCatalog(): CourseLessonPlanItemResponseDto[] {
  return [...buildCourseSequence().items, ...MOCK_LESSON_PLANS.map((plan) => toSequenceItem(plan))];
}

/**
 * `PUT /courses/:id/lesson-plans`. Without `response` it answers like the API: it looks every id of
 * the body up in `catalog`, numbers the plans in the order received and sums their durations; an
 * unknown id is a 400 `LESSON_PLAN_NOT_FOUND`.
 */
export function replaceCourseLessonPlansHandler({
  response,
  error,
  networkError = false,
  delay,
  onCall,
  catalog = defaultSequenceCatalog(),
}: HandlerOptions<ReplaceSequenceCall, CourseLessonPlansResponseDto> & {
  catalog?: CourseLessonPlanItemResponseDto[];
} = {}) {
  return http.put("*/courses/:id/lesson-plans", async ({ request, params }) => {
    const body = (await readBody<ReplaceCourseLessonPlansDto>(
      request,
    )) as ReplaceCourseLessonPlansDto;
    onCall?.({ id: String(params.id), body });
    if (delay) await delay;

    if (networkError) return HttpResponse.error();
    if (error) return apiErrorResponse(error);
    if (response) return HttpResponse.json(response);

    const items = body.lessonPlanIds.map((lessonPlanId) =>
      catalog.find((candidate) => candidate.lessonPlanId === lessonPlanId),
    );
    if (items.some((item) => item === undefined)) {
      return apiErrorResponse(SEQUENCE_PLAN_NOT_FOUND_ERROR);
    }
    return HttpResponse.json({
      ...buildCourseSequence(items.filter((item) => item !== undefined)),
      courseId: String(params.id),
    });
  });
}

export const LESSON_PLAN_COPY_ID = "01952ef7-0000-7000-8000-0000000000a2";

/**
 * Response of `POST /lesson-plans/:id/duplicate` for the `buildLessonPlan` plan: the copy has its
 * own id and the title of the original with " (cópia)" after it. It is born active, as the API does,
 * even when the original is archived.
 */
export function buildLessonPlanCopy(
  overrides: Partial<LessonPlanResponseDto> = {},
): LessonPlanResponseDto {
  return buildLessonPlan({
    id: LESSON_PLAN_COPY_ID,
    title: "Teclado, mouse e janelas (cópia)",
    ...overrides,
  });
}

/** Response of `GET /lesson-plans/:id` for the copy: active, in no course and unused. */
export function buildLessonPlanCopyDetail(
  overrides: Partial<LessonPlanDetailDto> = {},
): LessonPlanDetailDto {
  return buildLessonPlanDetail({
    ...buildLessonPlanCopy(),
    status: LessonPlanUsageStatus.unused,
    usedIn: [],
    ...overrides,
  });
}

export function duplicateLessonPlanHandler({
  response = buildLessonPlanCopy(),
  error,
  networkError = false,
  delay,
  onCall,
}: HandlerOptions<IdCall> = {}) {
  return http.post("*/lesson-plans/:id/duplicate", async ({ params }) => {
    onCall?.({ id: String(params.id) });
    if (delay) await delay;

    if (networkError) return HttpResponse.error();
    if (error) return apiErrorResponse(error);
    return HttpResponse.json(response, { status: 201 });
  });
}

/**
 * `GET /lesson-plans/:id` that answers the plan of the id asked, or a 404 when none of `plans` has
 * it. `getLessonPlanHandler` answers the same body for every id, which cannot tell the original
 * from its copy.
 */
export function getLessonPlansByIdHandler(
  plans: LessonPlanDetailDto[],
  onCall?: (call: IdCall) => void,
) {
  return http.get("*/lesson-plans/:id", ({ params }) => {
    if (params.id === LESSON_PLAN_CONTENTS_SEGMENT) return undefined;
    const id = String(params.id);
    onCall?.({ id });

    const plan = plans.find((candidate) => candidate.id === id);
    return plan === undefined ? apiErrorResponse(NOT_FOUND_ERROR) : HttpResponse.json(plan);
  });
}

/**
 * The id of the copy that `POST /courses/:id/duplicate` makes. It is not the `...c2` of
 * `COURSE_SMARTPHONES`, the prerequisite of the default course: a copy and a prerequisite with the
 * same id would make a test that follows one of them pass by following the other.
 */
export const COURSE_COPY_ID = "01952ef7-0000-7000-8000-0000000000c4";

export const COURSE_COPY_NAME = "Redes Sociais com Segurança (cópia)";

/**
 * Response of `POST /courses/:id/duplicate` for the default course: the copy has its own id, the
 * name that was sent, the description, the objective and the category of the original, no
 * prerequisites (they are not copied) and it is born active, even when the original is archived.
 * The creator is the person who duplicated it.
 */
export function buildCourseCopy(overrides: Partial<CourseResponseDto> = {}): CourseResponseDto {
  const original = buildCourseDetail();

  return {
    id: COURSE_COPY_ID,
    name: COURSE_COPY_NAME,
    category: original.category,
    status: CourseStatus.active,
    description: original.description,
    objective: original.objective,
    prerequisites: [],
    archivedAt: null,
    archivedById: null,
    archiveReason: null,
    createdById: buildMeUser().id,
    createdAt: "2026-11-15T12:00:00.000Z",
    updatedAt: "2026-11-15T12:00:00.000Z",
    ...overrides,
  };
}

/**
 * Response of `GET /courses/:id` for the copy: the sequence of the original, in the same order, and
 * no prerequisites, no course that requires it and the person who duplicated it as its creator.
 */
export function buildCourseCopyDetail(overrides: Partial<CourseDetailDto> = {}): CourseDetailDto {
  const copy = buildCourseCopy();

  return buildCourseDetail({
    id: copy.id,
    name: copy.name,
    createdAt: copy.createdAt,
    updatedAt: copy.updatedAt,
    createdBy: { id: copy.createdById, name: buildMeUser().name },
    prerequisites: [],
    requiredBy: [],
    ...overrides,
  });
}

export function duplicateCourseHandler({
  response = buildCourseCopy(),
  error,
  networkError = false,
  delay,
  onCall,
}: HandlerOptions<DuplicateCourseCall, CourseResponseDto> = {}) {
  return http.post("*/courses/:id/duplicate", async ({ request, params }) => {
    onCall?.({
      id: String(params.id),
      body: (await readBody<DuplicateCourseDto>(request)) as DuplicateCourseDto,
    });
    if (delay) await delay;

    if (networkError) return HttpResponse.error();
    if (error) return apiErrorResponse(error);
    return HttpResponse.json(response, { status: 201 });
  });
}

/** Response of `PATCH /courses/:id/archive`: the course of the Figma, archived with the reason. */
export function buildArchivedCourse(overrides: Partial<CourseResponseDto> = {}): CourseResponseDto {
  const detail = buildCourseDetail();

  return {
    id: detail.id,
    name: detail.name,
    category: detail.category,
    status: CourseStatus.archived,
    description: detail.description,
    objective: detail.objective,
    prerequisites: [],
    archivedAt: COURSE_ARCHIVED_AT,
    archivedById: buildMeUser().id,
    archiveReason: COURSE_ARCHIVE_REASON,
    createdById: buildMeUser().id,
    createdAt: detail.createdAt,
    updatedAt: COURSE_ARCHIVED_AT,
    ...overrides,
  };
}

/** Response of `PATCH /courses/:id/unarchive`: the same course, active again. */
export function buildReactivatedCourse(
  overrides: Partial<CourseResponseDto> = {},
): CourseResponseDto {
  return buildArchivedCourse({
    status: CourseStatus.active,
    archivedAt: null,
    archivedById: null,
    archiveReason: null,
    ...overrides,
  });
}

export function archiveCourseHandler({
  response = buildArchivedCourse(),
  error,
  networkError = false,
  delay,
  onCall,
}: HandlerOptions<ArchiveCall, CourseResponseDto> = {}) {
  return http.patch("*/courses/:id/archive", async ({ request, params }) => {
    onCall?.({ id: String(params.id), body: await readBody<ArchiveDto>(request) });
    if (delay) await delay;

    if (networkError) return HttpResponse.error();
    if (error) return apiErrorResponse(error);
    return HttpResponse.json(response);
  });
}

export function unarchiveCourseHandler({
  response = buildReactivatedCourse(),
  error,
  networkError = false,
  delay,
  onCall,
}: HandlerOptions<IdCall, CourseResponseDto> = {}) {
  return http.patch("*/courses/:id/unarchive", async ({ params }) => {
    onCall?.({ id: String(params.id) });
    if (delay) await delay;

    if (networkError) return HttpResponse.error();
    if (error) return apiErrorResponse(error);
    return HttpResponse.json(response);
  });
}

/**
 * `GET /classes/summary-by-course`, read by Arquivar curso for "As N turmas…". By default the
 * course has 2 classes, as in the Figma.
 */
export function classesSummaryHandler({
  response,
  total = 2,
  error,
  networkError = false,
  delay,
  onCall,
}: HandlerOptions<{ courseIds: string }, ClassesSummaryByCourseResponseDto[]> & {
  total?: number;
} = {}) {
  return http.get("*/classes/summary-by-course", async ({ request }) => {
    const courseIds = new URL(request.url).searchParams.get("courseIds") ?? "";
    onCall?.({ courseIds });
    if (delay) await delay;

    if (networkError) return HttpResponse.error();
    if (error) return apiErrorResponse(error);
    return HttpResponse.json(
      response ??
        courseIds
          .split(",")
          .filter(Boolean)
          .map((courseId) => ({ courseId, total, active: total })),
    );
  });
}

/** A line of `GET /courses`: "Informática Básica", basic, active, 6 plans, 12h, no prerequisite. */
export function buildCourseListItem(overrides: Partial<CourseListItemDto> = {}): CourseListItemDto {
  return {
    id: COURSE_ID,
    name: "Informática Básica",
    category: CourseCategory.basic,
    status: CourseStatus.active,
    lessonPlanCount: 6,
    plannedWorkloadMinutes: 720,
    prerequisites: [],
    createdAt: "2026-09-01T12:00:00.000Z",
    ...overrides,
  };
}

/** The six courses of the Figma of the list (514:31941), the last one archived. */
export function buildFigmaCourseList(): CourseListItemDto[] {
  const id = (n: number) => `01952ef7-0000-7000-8000-0000000001${String(n).padStart(2, "0")}`;
  return [
    buildCourseListItem({ id: id(1) }),
    buildCourseListItem({
      id: id(2),
      name: "Smartphones no dia a dia",
      lessonPlanCount: 5,
      plannedWorkloadMinutes: 510,
    }),
    buildCourseListItem({
      id: id(3),
      name: "Redes Sociais com Segurança",
      category: CourseCategory.intermediate,
      lessonPlanCount: 4,
      plannedWorkloadMinutes: 420,
      prerequisites: [{ id: id(2), name: "Smartphones no dia a dia" }],
    }),
    buildCourseListItem({
      id: id(4),
      name: "Internet e Serviços Públicos",
      category: CourseCategory.intermediate,
      lessonPlanCount: 5,
      plannedWorkloadMinutes: 540,
      prerequisites: [{ id: id(1), name: "Informática Básica" }],
    }),
    buildCourseListItem({
      id: id(5),
      name: "Fotografia no Celular",
      lessonPlanCount: 3,
      plannedWorkloadMinutes: 270,
    }),
    buildCourseListItem({
      id: id(6),
      name: "Informática Básica (2023)",
      status: CourseStatus.archived,
    }),
  ];
}

interface ListCoursesCall {
  params: Record<string, string>;
}

/**
 * `GET /courses`. Answers `courses` paginated by `page` and `limit` of the request, with `total`
 * from them unless given; `onCall` gets every query parameter, to check what the screen sent.
 */
export function listCoursesHandler({
  courses = buildFigmaCourseList(),
  total,
  error,
  networkError = false,
  delay,
  onCall,
}: Omit<HandlerOptions<ListCoursesCall>, "response"> & {
  courses?: CourseListItemDto[];
  total?: number;
} = {}) {
  return http.get("*/courses", async ({ request }) => {
    const url = new URL(request.url);
    const params = Object.fromEntries(url.searchParams.entries());
    onCall?.({ params });
    if (delay) await delay;

    if (networkError) return HttpResponse.error();
    if (error) return apiErrorResponse(error);

    const page = Number(params.page ?? 1);
    const limit = Number(params.limit ?? 20);
    return HttpResponse.json({
      data: courses.slice((page - 1) * limit, page * limit),
      total: total ?? courses.length,
      page,
      limit,
    });
  });
}

/** Response of `POST /courses` and `PATCH /courses/:id`: the course of the Figma, as saved. */
export function buildSavedCourse(overrides: Partial<CourseResponseDto> = {}): CourseResponseDto {
  return buildReactivatedCourse(overrides);
}

export function createCourseHandler({
  response = buildSavedCourse(),
  error,
  networkError = false,
  delay,
  onCall,
}: HandlerOptions<{ body: CreateCourseDto }, CourseResponseDto> = {}) {
  return http.post("*/courses", async ({ request }) => {
    onCall?.({ body: (await readBody<CreateCourseDto>(request)) as CreateCourseDto });
    if (delay) await delay;

    if (networkError) return HttpResponse.error();
    if (error) return apiErrorResponse(error);
    return HttpResponse.json(response, { status: 201 });
  });
}

export function updateCourseHandler({
  response = buildSavedCourse(),
  error,
  networkError = false,
  delay,
  onCall,
}: HandlerOptions<{ id: string; body: UpdateCourseDto }, CourseResponseDto> = {}) {
  return http.patch("*/courses/:id", async ({ request, params }) => {
    onCall?.({
      id: String(params.id),
      body: (await readBody<UpdateCourseDto>(request)) as UpdateCourseDto,
    });
    if (delay) await delay;

    if (networkError) return HttpResponse.error();
    if (error) return apiErrorResponse(error);
    return HttpResponse.json(response);
  });
}

export const PREREQUISITE_CYCLE_ERROR: ApiErrorOptions = {
  statusCode: 400,
  error: "PREREQUISITE_CYCLE",
  message: "The prerequisites would form a cycle.",
};

const LIST_UPDATED_AT = "2026-10-01T12:00:00.000Z";

/** A plan of the catalog of the tests as a line of `GET /lesson-plans`. */
export function toLessonPlanListItem(
  plan: LessonPlanMock,
  overrides: Partial<LessonPlanListItemDto> = {},
): LessonPlanListItemDto {
  return {
    id: plan.id,
    title: plan.title,
    contents: plan.contents,
    expectedDurationMinutes: plan.expectedDurationMinutes,
    materialUrl: plan.materialUrl,
    courseCount: plan.courseCount,
    classCount: 0,
    status: LessonPlanListStatus[plan.usage],
    archivedAt: plan.usage === "archived" ? ARCHIVED_AT : null,
    updatedAt: LIST_UPDATED_AT,
    ...overrides,
  };
}

/** A page of `GET /lesson-plans`: `total` can be more than the items of the page. */
export function buildLessonPlansPage(
  items: LessonPlanListItemDto[],
  {
    total = items.length,
    page = 1,
    limit = 7,
  }: { total?: number; page?: number; limit?: number } = {},
): ListLessonPlans200 {
  return { data: items, total, page, limit };
}

/** The query of a `GET /lesson-plans`, as an object of the parameters that were sent. */
export type ListLessonPlansCall = Record<string, string>;

/**
 * `GET /lesson-plans`. Without `response` it answers the catalog of the tests that is not archived,
 * by title, in one page, as the API answers the picker of the sequence. It is a default handler of
 * the server of this module (`test-utils`), since the dialog of the sequence asks for it.
 */
export function listLessonPlansHandler({
  response,
  error,
  networkError = false,
  delay,
  onCall,
}: HandlerOptions<ListLessonPlansCall, ListLessonPlans200> = {}) {
  return http.get("*/lesson-plans", async ({ request }) => {
    onCall?.(Object.fromEntries(new URL(request.url).searchParams));
    if (delay) await delay;

    if (networkError) return HttpResponse.error();
    if (error) return apiErrorResponse(error);
    if (response) return HttpResponse.json(response);
    const items = MOCK_LESSON_PLANS.filter((plan) => plan.usage !== "archived")
      .map((plan) => toLessonPlanListItem(plan))
      .sort((first, second) => first.title.localeCompare(second.title, "pt-BR"));
    return HttpResponse.json(buildLessonPlansPage(items, { limit: 100 }));
  });
}

/** `GET /lesson-plans/contents`: the suggestions of the filter Conteúdo. */
export function listLessonPlanContentsHandler({
  response = ["Janelas do sistema", "Janela anônima"],
  onCall,
}: { response?: string[]; onCall?: (search: string | null) => void } = {}) {
  return http.get("*/lesson-plans/contents", ({ request }) => {
    onCall?.(new URL(request.url).searchParams.get("search"));
    return HttpResponse.json(response);
  });
}
