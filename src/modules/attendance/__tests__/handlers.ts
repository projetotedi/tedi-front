import { http, HttpResponse } from "msw";

import {
  AbsenceJustificationReason,
  type AbsenceJustificationResponseDto,
  AssignmentRole,
  EnrollmentStatus,
  LessonStatus,
  type LessonResponseDto,
  type MemberAttendanceHistoryResponseDto,
  type MemberAttendanceResponseDto,
  type MeResponseDto,
  type PermissionsDto,
  type StudentAttendanceResponseDto,
  type StudentRollCallItemResponseDto,
} from "@api/generated/model";
import { Role } from "@shared/lib/role";

export const USER_ID = "01952ef7-0000-7000-8000-000000000001";
export const TEACHER_ID = "01952ef7-0000-7000-8000-0000000000b1";
export const MONITOR_ID = "01952ef7-0000-7000-8000-0000000000b2";
export const LESSON_ID = "01952ef7-0000-7000-8000-0000000000f1";
export const STUDENT_NAMES = [
  "Maria",
  "João",
  "Antônia",
  "Sebastião",
  "Terezinha",
  "Benedito",
  "Cleusa",
];

const MANAGER = {
  "members.view": "all",
  "attendance.takeStudents": "all",
  "attendance.confirmMember": "all",
  "attendance.correct": "all",
} as PermissionsDto;

const MEMBER = {
  "members.view": "none",
  "attendance.takeStudents": "allocated",
  "attendance.confirmMember": "lessonTeacher",
  "attendance.correct": "none",
} as PermissionsDto;

export function buildMeUser(role: Role = Role.coordinator, id = USER_ID): MeResponseDto {
  return {
    id,
    name: "Ana Coordenadora",
    ra: null,
    email: null,
    role,
    permissions: role === Role.member ? MEMBER : MANAGER,
    mustChangePassword: false,
  };
}

export function meHandler({ user }: { user: MeResponseDto | null }) {
  return http.get("*/auth/me", () =>
    user === null ? new HttpResponse(null, { status: 401 }) : HttpResponse.json(user),
  );
}

export function buildLesson(overrides: Partial<LessonResponseDto> = {}): LessonResponseDto {
  return {
    id: LESSON_ID,
    title: "Teclado, mouse e janelas",
    date: "2026-03-10",
    startTime: "09:00",
    endTime: "11:00",
    durationMinutes: 120,
    status: LessonStatus.done,
    class: { id: "c1", name: "Informática A", archivedAt: null },
    attendance: { pending: true, students: { signed: 1, total: 7 } },
    ...overrides,
  } as LessonResponseDto;
}

export function buildStudents(): StudentRollCallItemResponseDto[] {
  return STUDENT_NAMES.map((name, index) => ({
    enrollment: {
      id: `enrollment-${index}`,
      status: EnrollmentStatus.active,
      statusChangedAt: "2026-03-01",
    },
    student: { id: `student-${index}`, name },
    attendance: null,
  }));
}

export function buildSigned(
  overrides: Partial<StudentAttendanceResponseDto> = {},
): StudentAttendanceResponseDto {
  return {
    id: "attendance-0",
    enrollmentId: "enrollment-0",
    lessonId: LESSON_ID,
    status: "absent",
    signedBy: { id: TEACHER_ID, name: "Beatriz Nunes" },
    signedAt: "2026-03-10T14:05:00.000Z",
    justified: false,
    justification: null,
    corrections: [],
    ...overrides,
  };
}

export function buildMembers(): MemberAttendanceResponseDto[] {
  const pending = {
    status: null,
    confirmedBy: null,
    confirmedAt: null,
    hourEntryId: null,
    corrections: [],
    attendanceId: null,
    justified: false,
    justification: null,
  };
  return [
    {
      assignmentId: "assignment-0",
      person: { id: TEACHER_ID, name: "Beatriz Nunes" },
      role: AssignmentRole.teacher,
      ...pending,
    },
    {
      assignmentId: "assignment-1",
      person: { id: MONITOR_ID, name: "Diego Almeida" },
      role: AssignmentRole.monitor,
      ...pending,
    },
  ];
}

interface Options {
  students?: StudentRollCallItemResponseDto[];
  members?: MemberAttendanceResponseDto[];
}

/** A small API that keeps what it was told, and the bodies it received. */
export function attendanceApi({
  students = buildStudents(),
  members = buildMembers(),
}: Options = {}) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  const actor = { id: USER_ID, name: "Ana Coordenadora" };
  const signedAt = "2026-03-10T14:20:00.000Z";
  let correctionCount = 0;

  /** Signs a member as the back does: the other status of a signed one is a correction, kept with its reason. */
  function signMember(
    member: MemberAttendanceResponseDto,
    status: "present" | "absent",
    reason: string | null | undefined,
  ): MemberAttendanceResponseDto {
    if (member.status === status) return member;
    const corrections =
      member.status === null
        ? member.corrections
        : [
            ...member.corrections,
            {
              id: `correction-${(correctionCount += 1)}`,
              fromStatus: member.status,
              toStatus: status,
              correctedBy: actor,
              correctedAt: signedAt,
              reason: reason?.trim() || null,
            },
          ];
    return { ...member, status, confirmedBy: actor, confirmedAt: signedAt, corrections };
  }

  async function record(request: Request) {
    const body = await request.json();
    calls.push({ method: request.method, path: new URL(request.url).pathname, body });
    return body as {
      entries: {
        enrollmentId?: string;
        assignmentId?: string;
        status: "present" | "absent";
        reason?: string | null;
      }[];
    };
  }

  return {
    calls,
    handlers: [
      http.get("*/lessons/:id/attendance/students", () => HttpResponse.json(students)),
      http.get("*/lessons/:id/attendance/members", () => HttpResponse.json(members)),
      http.put("*/lessons/:id/attendance/students", async ({ request }) => {
        const { entries } = await record(request);
        students = students.map((item) => {
          const entry = entries.find((sent) => sent.enrollmentId === item.enrollment.id);
          return entry
            ? { ...item, attendance: buildSigned({ status: entry.status, id: item.enrollment.id }) }
            : item;
        });
        return HttpResponse.json(students);
      }),
      http.put("*/lessons/:id/attendance/members", async ({ request }) => {
        const { entries } = await record(request);
        members = members.map((member) => {
          const entry = entries.find((sent) => sent.assignmentId === member.assignmentId);
          return entry ? signMember(member, entry.status, entry.reason) : member;
        });
        return HttpResponse.json(members);
      }),
      http.patch("*/student-attendance/:id/:action", async ({ request }) => {
        await record(request);
        return HttpResponse.json(buildSigned());
      }),
    ],
  };
}

/**
 * The lessons of the history of the Figma, the latest first: 9 presences and 1 absence, justified,
 * and no schedule conflict.
 */
const HISTORY_LESSONS: [string, string, "present" | "absent"][] = [
  ["Teclado, mouse e janelas", "2026-03-10", "present"],
  ["Conhecendo o computador", "2026-03-03", "present"],
  ["Arquivos e pastas", "2026-02-24", "present"],
  ["Navegando na internet", "2026-02-19", "absent"],
  ["E-mail no dia a dia", "2026-02-12", "present"],
  ["Videochamadas com a família", "2026-02-05", "present"],
  ["Fotos no celular", "2026-01-29", "present"],
  ["WhatsApp com segurança", "2026-01-22", "present"],
  ["Golpes na internet", "2026-01-15", "present"],
  ["Aplicativos de banco", "2026-01-08", "present"],
];

/**
 * The justification of the absence of the Figma as the coordinator receives it: she can correct
 * attendance, so the API gives her the reason and the note.
 */
const HISTORY_JUSTIFICATION: AbsenceJustificationResponseDto = {
  reason: AbsenceJustificationReason.health,
  note: "Consulta médica marcada.",
  justifiedBy: { id: USER_ID, name: "Ana Coordenadora" },
  justifiedAt: "2026-02-20T12:00:00.000Z",
};

/**
 * `GET /members/:id/attendance` of the sheet of the Figma: 9 presences, 1 absence that is justified,
 * no schedule conflict, 10 lessons.
 */
export function buildMemberAttendanceHistory(
  overrides: Partial<MemberAttendanceHistoryResponseDto> = {},
): MemberAttendanceHistoryResponseDto {
  return {
    totals: { present: 9, absent: 1, justifiedAbsences: 1, scheduleConflicts: 0 },
    items: HISTORY_LESSONS.map(([title, date, status], index) => ({
      lesson: {
        id: `01952ef7-0000-7000-8000-0000000001${String(index).padStart(2, "0")}`,
        title,
        date,
        startTime: "09:00",
        endTime: "11:00",
      },
      status,
      confirmedAt: `${date}T14:00:00.000Z`,
      corrections: [],
      attendanceId: `01952ef7-0000-7000-8000-0000000002${String(index).padStart(2, "0")}`,
      justified: status === "absent",
      justification: status === "absent" ? HISTORY_JUSTIFICATION : null,
    })),
    ...overrides,
  };
}

interface MemberAttendanceHistoryHandlerOptions {
  response?: MemberAttendanceHistoryResponseDto;
  /** Answers with the `ApiErrorDto` shape and its status. */
  error?: { statusCode: number; error: string };
  /** Answers with a failed connection (`fetch` rejects with a `TypeError`). */
  networkError?: boolean;
  /** Holds the response until the promise settles. */
  delay?: Promise<void>;
  onCall?: (call: { id: string }) => void;
}

/** `GET /members/:id/attendance`: the history of the Figma by default. */
export function memberAttendanceHistoryHandler({
  response = buildMemberAttendanceHistory(),
  error,
  networkError = false,
  delay,
  onCall,
}: MemberAttendanceHistoryHandlerOptions = {}) {
  return http.get("*/members/:id/attendance", async ({ params }) => {
    onCall?.({ id: String(params.id) });
    if (delay) await delay;

    if (networkError) return HttpResponse.error();
    if (error) {
      return HttpResponse.json({ ...error, message: error.error }, { status: error.statusCode });
    }
    return HttpResponse.json(response);
  });
}
