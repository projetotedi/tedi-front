import { http, HttpResponse } from "msw";

import {
  AccessibilityNeed,
  CourseCategory,
  CourseStatus,
  EnrollmentStatus,
  MemberRegistrationStatus,
  MemberStatus,
  type CompletedCourseResponseDto,
  type MemberDetailResponseDto,
  type MyProfileResponseDto,
  type StudentDetailDto,
  type StudentEnrollmentItemResponseDto,
  type StudentEnrollmentsResponseDto,
  type StudentEnrollmentsSummaryResponseDto,
} from "@api/generated/model";
import { Role } from "@shared/lib/role";

/**
 * Handlers MSW written by hand over the real contract (GET and PATCH /members/me, GET /members/:id,
 * GET /students/:id, GET /students/:id/enrollments). The path has a wildcard prefix because
 * http-client.ts prefixes the URL with VITE_API_URL at runtime: the test does not need to know it.
 */

/** A member whose registration was approved: every field of the contract example is filled. */
export function buildMyProfile(
  overrides: Partial<MyProfileResponseDto> = {},
): MyProfileResponseDto {
  return {
    name: "Ana Torres",
    ra: "a2210001",
    role: Role.member,
    accessEnabled: true,
    birthDate: "1999-07-22",
    phone: "11981813030",
    email: "ana.torres@example.com",
    personalEmail: "ana.torres@example.com",
    hasMemberProfile: true,
    address: "Rua das Acácias, 120, apto 42",
    city: "São Paulo",
    state: "SP",
    institutionalEmail: "ana.torres@example.edu",
    course: "Sistemas de Informação",
    semester: 7,
    className: "SI-2024-N",
    volunteerTermUrl: "https://drive.google.com/file/d/exemplo/view",
    mainFunction: "Monitora de informática",
    department: { id: "01952ef7-0000-7000-8000-0000000000d1", name: "Tecnologia" },
    joinedAt: "2026-10-01",
    cpfMasked: "***.***.247-25",
    lastLoginAt: "2026-10-20T13:00:00.000Z",
    ...overrides,
  };
}

/**
 * The seeded coordinator: a Person with an access profile but no member profile. The seed gives
 * her RA, name and e-mail (ADMIN_RA, ADMIN_NAME, ADMIN_EMAIL); every member field is `null`,
 * `personalEmail`, `birthDate` and `phone` included, and so is `lastLoginAt` before the second login.
 */
export function buildSeedProfile(): MyProfileResponseDto {
  return {
    name: "Marina Albuquerque",
    ra: "a0000001",
    role: Role.coordinator,
    accessEnabled: true,
    birthDate: null,
    phone: null,
    email: "marina.albuquerque@example.com",
    personalEmail: null,
    hasMemberProfile: false,
    address: null,
    city: null,
    state: null,
    institutionalEmail: null,
    course: null,
    semester: null,
    className: null,
    volunteerTermUrl: null,
    mainFunction: null,
    department: null,
    joinedAt: null,
    cpfMasked: null,
    lastLoginAt: null,
  };
}

interface MyProfileHandlerOptions {
  profile?: MyProfileResponseDto;
  /** Answers with the `ApiErrorDto` shape and this status instead of the profile. */
  error?: { statusCode: number; error: string; message?: string };
  /** Holds the response until the promise settles. */
  delay?: Promise<void>;
  onCall?: () => void;
}

export function myProfileHandler({
  profile = buildMyProfile(),
  error,
  delay,
  onCall,
}: MyProfileHandlerOptions = {}) {
  return http.get("*/members/me", async () => {
    onCall?.();
    if (delay) await delay;

    if (error) {
      return HttpResponse.json(
        { statusCode: error.statusCode, error: error.error, message: error.message ?? error.error },
        { status: error.statusCode },
      );
    }
    return HttpResponse.json(profile);
  });
}

/** A UUID v7, which is what the API generates: the page asks nothing of an id that is not one. */
export const STUDENT_ID = "01952ef7-0000-7000-8000-0000000000e1";

export const STUDENT_NAME = "Maria da Silva Santos";
export const STUDENT_CREATOR_NAME = "Beatriz Nunes";

/** The 404 of `GET /students/:id` for an id that does not exist (or has no student profile). */
export const STUDENT_NOT_FOUND_ERROR: ApiErrorOptions = {
  statusCode: 404,
  error: "STUDENT_NOT_FOUND",
  message: "Student not found.",
};

/**
 * A student with every field of the contract filled: Maria, 67 years old, with a visual need,
 * registered by Beatriz on 18/02/2026 and active. The instants are at 13:00 UTC on purpose: the
 * day is the same in every time zone from UTC-12 to UTC+10, so a test that reads the date does not
 * depend on the machine that runs the suite.
 */
export function buildStudentDetail(overrides: Partial<StudentDetailDto> = {}): StudentDetailDto {
  return {
    id: STUDENT_ID,
    name: STUDENT_NAME,
    birthDate: "1959-03-14",
    age: 67,
    phone: "11987654321",
    email: "maria.santos@example.com",
    education: "Ensino médio completo",
    hasSmartphone: true,
    hasComputer: false,
    howFoundUs: "Indicação de uma amiga",
    emergencyContact: { name: "João Santos", phone: "11912345678" },
    accessibilityNeeds: [AccessibilityNeed.visual],
    classNeeds: "Sentar perto da tela e material com letra grande",
    supportResource: "Lupa e fonte ampliada",
    createdAt: "2026-02-18T13:00:00.000Z",
    updatedAt: "2026-10-20T13:00:00.000Z",
    createdBy: { id: "01952ef7-0000-7000-8000-0000000000f1", name: STUDENT_CREATOR_NAME },
    archivedAt: null,
    archiveReason: null,
    ...overrides,
  };
}

export interface ApiErrorOptions {
  statusCode: number;
  error: string;
  message?: string;
}

interface GetStudentHandlerOptions {
  student?: StudentDetailDto;
  /** Answers with the `ApiErrorDto` shape and this status instead of the student. */
  error?: ApiErrorOptions;
  /** Holds the response until the promise settles. */
  delay?: Promise<void>;
  /** Called with the id of the path every time the API is asked. */
  onCall?: (call: { id: string }) => void;
}

export function getStudentHandler({
  student = buildStudentDetail(),
  error,
  delay,
  onCall,
}: GetStudentHandlerOptions = {}) {
  return http.get("*/students/:id", async ({ params }) => {
    onCall?.({ id: String(params.id) });
    if (delay) await delay;

    if (error) {
      return HttpResponse.json(
        { statusCode: error.statusCode, error: error.error, message: error.message ?? error.error },
        { status: error.statusCode },
      );
    }
    return HttpResponse.json(student);
  });
}

/**
 * The enrollments of the Figma, the newest first, as the API orders them: Informática Básica — A and
 * Smartphones no dia a dia — B active in 2026.1, and Redes Sociais — C completed in 2025.2. The
 * instants are at 13:00 UTC, like the rest of this file.
 */
export const ENROLLMENT_INFO_A: StudentEnrollmentItemResponseDto = {
  id: "01952ef7-0000-7000-8000-0000000001a1",
  status: EnrollmentStatus.active,
  enrolledAt: "2026-03-02T13:00:00.000Z",
  statusChangedAt: "2026-03-02",
  class: {
    id: "01952ef7-0000-7000-8000-0000000001b1",
    code: "INFO-A",
    name: "Informática Básica — A",
    edition: { id: "01952ef7-0000-7000-8000-0000000001d1", name: "2026.1" },
  },
  course: {
    id: "01952ef7-0000-7000-8000-0000000001c1",
    name: "Informática Básica",
    category: CourseCategory.basic,
    status: CourseStatus.active,
  },
  attendanceRate: 0.92,
};

export const ENROLLMENT_SMART_B: StudentEnrollmentItemResponseDto = {
  id: "01952ef7-0000-7000-8000-0000000001a2",
  status: EnrollmentStatus.active,
  enrolledAt: "2026-03-01T13:00:00.000Z",
  statusChangedAt: "2026-03-01",
  class: {
    id: "01952ef7-0000-7000-8000-0000000001b2",
    code: "SMART-B",
    name: "Smartphones no dia a dia — B",
    edition: { id: "01952ef7-0000-7000-8000-0000000001d1", name: "2026.1" },
  },
  course: {
    id: "01952ef7-0000-7000-8000-0000000001c2",
    name: "Smartphones no dia a dia",
    category: CourseCategory.basic,
    status: CourseStatus.active,
  },
  attendanceRate: 0.88,
};

export const ENROLLMENT_REDES_C: StudentEnrollmentItemResponseDto = {
  id: "01952ef7-0000-7000-8000-0000000001a3",
  status: EnrollmentStatus.completed,
  enrolledAt: "2025-08-05T13:00:00.000Z",
  statusChangedAt: "2025-12-12",
  class: {
    id: "01952ef7-0000-7000-8000-0000000001b3",
    code: "REDES-C",
    name: "Redes Sociais — C",
    edition: { id: "01952ef7-0000-7000-8000-0000000001d2", name: "2025.2" },
  },
  course: {
    id: "01952ef7-0000-7000-8000-0000000001c3",
    name: "Redes Sociais com Segurança",
    category: CourseCategory.basic,
    status: CourseStatus.active,
  },
  attendanceRate: 0.95,
};

/** One enrollment, Informática Básica — A unless `overrides` says otherwise. */
export function buildStudentEnrollment(
  overrides: Partial<StudentEnrollmentItemResponseDto> = {},
): StudentEnrollmentItemResponseDto {
  return { ...ENROLLMENT_INFO_A, ...overrides };
}

/**
 * One item per course with a completed enrollment, as the API builds it: the latest
 * `statusChangedAt` of the course, ordered by that date and then by name.
 */
function completedCoursesOf(
  enrollments: StudentEnrollmentItemResponseDto[],
): CompletedCourseResponseDto[] {
  const byCourse = new Map<string, CompletedCourseResponseDto>();
  for (const { status, course, statusChangedAt } of enrollments) {
    if (status !== EnrollmentStatus.completed) continue;
    const current = byCourse.get(course.id);
    if (current === undefined || statusChangedAt > current.completedAt) {
      byCourse.set(course.id, {
        courseId: course.id,
        name: course.name,
        completedAt: statusChangedAt,
      });
    }
  }
  return [...byCourse.values()].sort(
    (first, second) =>
      first.completedAt.localeCompare(second.completedAt) || first.name.localeCompare(second.name),
  );
}

/** The overall attendance of the Resumo in the Figma. */
const STUDENT_ATTENDANCE_RATE = 0.92;

/**
 * The answer of `GET /students/:id/enrollments`: the enrollments as given (the Figma by default) and
 * the summary worked out from them the way the API does, unless `summary` says otherwise.
 * `buildStudentEnrollments([])` is a student with no enrollment.
 *
 * `attendanceRate` is the one field the enrollments do not give: the API sums the presences and the
 * roll calls, and the rates of the items do not carry those counts. So it is the 92% of the Figma
 * while some enrollment has a roll call and `null` while none has, and a test about the number
 * passes its own.
 */
export function buildStudentEnrollments(
  enrollments: StudentEnrollmentItemResponseDto[] = [
    ENROLLMENT_INFO_A,
    ENROLLMENT_SMART_B,
    ENROLLMENT_REDES_C,
  ],
  summary: Partial<StudentEnrollmentsSummaryResponseDto> = {},
): StudentEnrollmentsResponseDto {
  const enrolledAt = enrollments.map((enrollment) => enrollment.enrolledAt).sort();
  return {
    enrollments,
    summary: {
      activeClasses: enrollments.filter(({ status }) => status === EnrollmentStatus.active).length,
      completedCourses: completedCoursesOf(enrollments),
      firstEnrollmentAt: enrolledAt[0] ?? null,
      attendanceRate: enrollments.some(({ attendanceRate }) => attendanceRate !== null)
        ? STUDENT_ATTENDANCE_RATE
        : null,
      ...summary,
    },
  };
}

interface ListStudentEnrollmentsHandlerOptions {
  enrollments?: StudentEnrollmentsResponseDto;
  /** Answers with the `ApiErrorDto` shape and this status instead of the enrollments. */
  error?: ApiErrorOptions;
  /** Holds the response until the promise settles. */
  delay?: Promise<void>;
  /** Called with the id of the path every time the API is asked. */
  onCall?: (call: { id: string }) => void;
}

/** `GET /students/:id/enrollments`. Its path and the one of `getStudentHandler` never match each other. */
export function listStudentEnrollmentsHandler({
  enrollments = buildStudentEnrollments(),
  error,
  delay,
  onCall,
}: ListStudentEnrollmentsHandlerOptions = {}) {
  return http.get("*/students/:id/enrollments", async ({ params }) => {
    onCall?.({ id: String(params.id) });
    if (delay) await delay;

    if (error) {
      return HttpResponse.json(
        { statusCode: error.statusCode, error: error.error, message: error.message ?? error.error },
        { status: error.statusCode },
      );
    }
    return HttpResponse.json(enrollments);
  });
}

/** A UUID v7 as well, and not the `m1` of a draft: `GetMemberParams` accepts only a real UUID. */
export const MEMBER_ID = "01952ef7-0000-7000-8000-0000000000c1";

export const MEMBER_NAME = "Beatriz Nunes Carvalho";
export const MEMBER_APPROVER_NAME = "Ana Paula Torres";

/** The 404 of `GET /members/:id` for an id that does not exist. */
export const MEMBER_NOT_FOUND_ERROR: ApiErrorOptions = {
  statusCode: 404,
  error: "MEMBER_NOT_FOUND",
  message: "Member not found.",
};

/** The 403 of `GET /members/:id` for a member outside the scope of who asks. */
export const FORBIDDEN_SCOPE_ERROR: ApiErrorOptions = {
  statusCode: 403,
  error: "FORBIDDEN_SCOPE",
  message: "Forbidden.",
};

/**
 * A member with every field of the contract filled, the one of the Figma: Beatriz, of Tecnologia,
 * active, with the registration approved by Ana Paula on 01/03/2024. The instant is at 13:00 UTC on
 * purpose: the day is the same in every time zone from UTC-12 to UTC+10, so a test that reads the
 * date does not depend on the machine that runs the suite.
 */
export function buildMemberDetail(
  overrides: Partial<MemberDetailResponseDto> = {},
): MemberDetailResponseDto {
  return {
    id: MEMBER_ID,
    name: MEMBER_NAME,
    ra: "202400003",
    role: Role.member,
    accessEnabled: true,
    status: MemberStatus.active,
    registrationStatus: MemberRegistrationStatus.approved,
    birthDate: "2003-09-14",
    phone: "11991912020",
    email: "bia.nunes@email.com",
    address: "Rua Domingos de Morais, 45 — apto 32",
    city: "São Paulo",
    state: "SP",
    institutionalEmail: "beatriz.nunes@inst.edu.br",
    course: "Sistemas de Informação",
    semester: 5,
    className: "SI-2024-N",
    volunteerTermUrl: "https://drive.google.com/file/d/termo-beatriz/view",
    mainFunction: "Ministrar aulas e apoio pedagógico",
    department: { id: "01952ef7-0000-7000-8000-0000000000d1", name: "Tecnologia" },
    joinedAt: "2024-03-01",
    exitDate: null,
    exitReason: null,
    cpfMasked: "***.***.789-00",
    reviewedBy: { id: "01952ef7-0000-7000-8000-0000000000f2", name: MEMBER_APPROVER_NAME },
    reviewedAt: "2024-03-01T13:00:00.000Z",
    ...overrides,
  };
}

/**
 * The seeded coordinator opened as a member: a Person with an access profile and no member
 * profile, so every field of the member is `null` (the contract says so) and the registration has
 * no reviewer.
 */
export function buildSeedMemberDetail(
  overrides: Partial<MemberDetailResponseDto> = {},
): MemberDetailResponseDto {
  return buildMemberDetail({
    name: "Marina Albuquerque",
    ra: "a0000001",
    role: Role.coordinator,
    registrationStatus: null,
    birthDate: null,
    phone: null,
    email: null,
    address: null,
    city: null,
    state: null,
    institutionalEmail: null,
    course: null,
    semester: null,
    className: null,
    volunteerTermUrl: null,
    mainFunction: null,
    department: null,
    joinedAt: null,
    cpfMasked: null,
    reviewedBy: null,
    reviewedAt: null,
    ...overrides,
  });
}

interface GetMemberHandlerOptions {
  member?: MemberDetailResponseDto;
  /** Answers with the `ApiErrorDto` shape and this status instead of the member. */
  error?: ApiErrorOptions;
  /** Holds the response until the promise settles. */
  delay?: Promise<void>;
  /** Called with the id of the path every time the API is asked. */
  onCall?: (call: { id: string }) => void;
}

/**
 * `GET /members/:id`. `GET /members/me` (the profile) has the same shape of path: a test that needs
 * both registers each one with `server.use`, and the test of the profile never registers this one,
 * so `me` is never taken for an id.
 */
export function getMemberHandler({
  member = buildMemberDetail(),
  error,
  delay,
  onCall,
}: GetMemberHandlerOptions = {}) {
  return http.get("*/members/:id", async ({ params }) => {
    onCall?.({ id: String(params.id) });
    if (delay) await delay;

    if (error) {
      return HttpResponse.json(
        { statusCode: error.statusCode, error: error.error, message: error.message ?? error.error },
        { status: error.statusCode },
      );
    }
    return HttpResponse.json(member);
  });
}

/** The `StudentResponseDto` of the writes, from the detail of the same student. */
export function toStudentResponse(student: StudentDetailDto = buildStudentDetail()) {
  return {
    id: student.id,
    name: student.name,
    birthDate: student.birthDate,
    age: student.age,
    phone: student.phone,
    email: student.email,
    education: student.education,
    hasSmartphone: student.hasSmartphone,
    hasComputer: student.hasComputer,
    howFoundUs: student.howFoundUs,
    emergencyContactName: student.emergencyContact.name,
    emergencyContactPhone: student.emergencyContact.phone,
    accessibilityNeeds: student.accessibilityNeeds,
    classNeeds: student.classNeeds,
    supportResource: student.supportResource,
    createdAt: student.createdAt,
    createdById: student.createdBy?.id ?? "01952ef7-0000-7000-8000-0000000000f1",
    updatedAt: student.updatedAt,
    archivedAt: student.archivedAt,
    archivedById: null,
    archiveReason: student.archiveReason,
  };
}

interface StudentWriteHandlerOptions {
  error?: ApiErrorOptions & { details?: { field: string; message: string }[] };
  /** Called with the body (and the id of the path, when there is one) of every request. */
  onCall?: (call: { id?: string; body: unknown }) => void;
}

function studentWriteResponse(error: StudentWriteHandlerOptions["error"], status = 200) {
  if (error) {
    return HttpResponse.json(
      {
        statusCode: error.statusCode,
        error: error.error,
        message: error.message ?? error.error,
        ...(error.details ? { details: error.details } : {}),
      },
      { status: error.statusCode },
    );
  }
  return HttpResponse.json(toStudentResponse(), { status });
}

async function readBody(request: Request): Promise<unknown> {
  const text = await request.text();
  return text ? (JSON.parse(text) as unknown) : undefined;
}

export function createStudentHandler({ error, onCall }: StudentWriteHandlerOptions = {}) {
  return http.post("*/students", async ({ request }) => {
    onCall?.({ body: await readBody(request) });
    return studentWriteResponse(error, 201);
  });
}

export function updateStudentHandler({ error, onCall }: StudentWriteHandlerOptions = {}) {
  return http.patch("*/students/:id", async ({ request, params }) => {
    onCall?.({ id: String(params.id), body: await readBody(request) });
    return studentWriteResponse(error);
  });
}

export function archiveStudentHandler({ error, onCall }: StudentWriteHandlerOptions = {}) {
  return http.patch("*/students/:id/archive", async ({ request, params }) => {
    onCall?.({ id: String(params.id), body: await readBody(request) });
    return studentWriteResponse(error);
  });
}

export function unarchiveStudentHandler({ error, onCall }: StudentWriteHandlerOptions = {}) {
  return http.patch("*/students/:id/unarchive", async ({ request, params }) => {
    onCall?.({ id: String(params.id), body: await readBody(request) });
    return studentWriteResponse(error);
  });
}

interface MemberWriteHandlerOptions {
  /** The member before the change; the answer is it with the fields of the body applied. */
  member?: MemberDetailResponseDto;
  error?: ApiErrorOptions & { details?: { field: string; message: string }[] };
  networkError?: boolean;
  /** Holds the response until the promise settles. */
  delay?: Promise<void>;
  /** Called with the id of the path and the body of every request. */
  onCall?: (call: { id: string; body: Record<string, unknown> }) => void;
}

function memberErrorResponse(error: NonNullable<MemberWriteHandlerOptions["error"]>) {
  return HttpResponse.json(
    {
      statusCode: error.statusCode,
      error: error.error,
      message: error.message ?? error.error,
      ...(error.details ? { details: error.details } : {}),
    },
    { status: error.statusCode },
  );
}

interface UpdateMyProfileHandlerOptions {
  /** The profile before the change; the answer is it with the fields of the body applied. */
  profile?: MyProfileResponseDto;
  error?: ApiErrorOptions & { details?: { field: string; message: string }[] };
  networkError?: boolean;
  /** Holds the response until the promise settles. */
  delay?: Promise<void>;
  /** Called with the body of every request. */
  onCall?: (call: { body: Record<string, unknown> }) => void;
}

/**
 * `PATCH /members/me` (Editar meus dados). It answers the profile with what the body changed, as the
 * API reads it after the write: the personal e-mail is also the `email` of the person.
 */
export function updateMyProfileHandler({
  profile = buildMyProfile(),
  error,
  networkError = false,
  delay,
  onCall,
}: UpdateMyProfileHandlerOptions = {}) {
  return http.patch("*/members/me", async ({ request }) => {
    const body = ((await readBody(request)) ?? {}) as Record<string, unknown>;
    onCall?.({ body });
    if (delay) await delay;

    if (networkError) return HttpResponse.error();
    if (error) return memberErrorResponse(error);
    return HttpResponse.json({
      ...profile,
      ...body,
      ...(typeof body.personalEmail === "string" ? { email: body.personalEmail } : {}),
    });
  });
}

/**
 * `PATCH /members/:id` (Editar membro). It answers the member with what the body changed, as the
 * API does: the CPF comes back only masked and the department only by its id here.
 */
export function updateMemberHandler({
  member = buildMemberDetail(),
  error,
  networkError = false,
  delay,
  onCall,
}: MemberWriteHandlerOptions = {}) {
  return http.patch("*/members/:id", async ({ request, params }) => {
    const body = ((await readBody(request)) ?? {}) as Record<string, unknown>;
    onCall?.({ id: String(params.id), body });
    if (delay) await delay;

    if (networkError) return HttpResponse.error();
    if (error) return memberErrorResponse(error);
    const { cpf, departmentId, ...fields } = body;
    return HttpResponse.json({
      ...member,
      ...fields,
      ...(typeof cpf === "string"
        ? { cpfMasked: `***.***.${cpf.slice(6, 9)}-${cpf.slice(9)}` }
        : {}),
      ...(typeof departmentId === "string"
        ? { department: { id: departmentId, name: "Departamento novo" } }
        : {}),
    });
  });
}

/** `PATCH /members/:id/deactivate` (Inativar membro). It answers the member inactive. */
export function deactivateMemberHandler({
  member = buildMemberDetail(),
  error,
  networkError = false,
  delay,
  onCall,
}: MemberWriteHandlerOptions = {}) {
  return http.patch("*/members/:id/deactivate", async ({ request, params }) => {
    const body = ((await readBody(request)) ?? {}) as Record<string, unknown>;
    onCall?.({ id: String(params.id), body });
    if (delay) await delay;

    if (networkError) return HttpResponse.error();
    if (error) return memberErrorResponse(error);
    return HttpResponse.json({
      ...member,
      status: MemberStatus.inactive,
      accessEnabled: false,
      exitDate: body.exitDate,
      exitReason: body.reason,
    });
  });
}
