import { describe, expect, it } from "vitest";

import { LessonStatus, type MemberAttendanceResponseDto } from "@api/generated/model";

import {
  lastRecordOf,
  lessonRecordNoticeOf,
  summarizeMemberAttendance,
  summarizeStudentRollCall,
} from "../lib/lesson-record";
import { buildLesson, buildMembers, buildSigned, buildStudents, USER_ID } from "./handlers";

/** 2026-03-10 at 02:00 UTC is still 2026-03-09 in São Paulo (23:00). */
const NIGHT_BEFORE_IN_SAO_PAULO = new Date("2026-03-10T02:00:00.000Z");
const LESSON_DAY_IN_SAO_PAULO = new Date("2026-03-10T15:00:00.000Z");

const CORRECTION = {
  id: "correction-0",
  fromStatus: "absent",
  toStatus: "present",
  reason: null,
  correctedBy: { id: USER_ID, name: "Ana Coordenadora" },
  correctedAt: "2026-03-11T13:00:00.000Z",
} as const;

/** The seven students of the fixtures: Maria present, João absent with a justification, the rest not signed. */
function studentsWithTwoSigned() {
  const students = buildStudents();
  students[0].attendance = buildSigned({ id: "attendance-0", status: "present" });
  students[1].attendance = buildSigned({
    id: "attendance-1",
    enrollmentId: "enrollment-1",
    status: "absent",
    justified: true,
    corrections: [CORRECTION],
  });
  return students;
}

function signedMember(
  member: MemberAttendanceResponseDto,
  overrides: Partial<MemberAttendanceResponseDto> = {},
): MemberAttendanceResponseDto {
  return {
    ...member,
    status: "present",
    confirmedBy: { id: USER_ID, name: "Ana Coordenadora" },
    confirmedAt: "2026-03-10T14:30:00.000Z",
    ...overrides,
  };
}

describe("lessonRecordNoticeOf", () => {
  it("says a cancelled lesson takes no more records, whatever its day", () => {
    expect(
      lessonRecordNoticeOf(
        buildLesson({ status: LessonStatus.cancelled, date: "2026-03-10" }),
        NIGHT_BEFORE_IN_SAO_PAULO,
      ),
    ).toBe("lessonCancelled");
    expect(
      lessonRecordNoticeOf(
        buildLesson({ status: LessonStatus.cancelled, date: "2026-03-01" }),
        LESSON_DAY_IN_SAO_PAULO,
      ),
    ).toBe("lessonCancelled");
  });

  it("says a lesson whose day has not come in São Paulo has nothing to record yet", () => {
    expect(
      lessonRecordNoticeOf(
        buildLesson({ status: LessonStatus.planned, date: "2026-03-10" }),
        NIGHT_BEFORE_IN_SAO_PAULO,
      ),
    ).toBe("lessonInFuture");
  });

  it("has no notice from the day of the lesson on", () => {
    expect(
      lessonRecordNoticeOf(
        buildLesson({ status: LessonStatus.planned, date: "2026-03-10" }),
        LESSON_DAY_IN_SAO_PAULO,
      ),
    ).toBeNull();
    expect(
      lessonRecordNoticeOf(
        buildLesson({ status: LessonStatus.done, date: "2026-03-09" }),
        LESSON_DAY_IN_SAO_PAULO,
      ),
    ).toBeNull();
  });

  it("keeps the record of a lesson of an archived class, which is only read", () => {
    const archivedClass = { ...buildLesson().class, archivedAt: "2026-04-01T12:00:00.000Z" };

    expect(
      lessonRecordNoticeOf(buildLesson({ class: archivedClass }), LESSON_DAY_IN_SAO_PAULO),
    ).toBeNull();
    expect(
      lessonRecordNoticeOf(
        buildLesson({ class: archivedClass, status: LessonStatus.cancelled }),
        LESSON_DAY_IN_SAO_PAULO,
      ),
    ).toBe("lessonCancelled");
  });
});

describe("summarizeStudentRollCall", () => {
  it("counts the signed, the present, the absent, the justified and the corrections", () => {
    expect(summarizeStudentRollCall(studentsWithTwoSigned(), false)).toEqual({
      state: "open",
      total: 7,
      signed: 2,
      present: 1,
      absent: 1,
      justified: 1,
      corrections: 1,
    });
  });

  it("is pending only when the API says the roll call is late", () => {
    expect(summarizeStudentRollCall(studentsWithTwoSigned(), true).state).toBe("pending");
    expect(summarizeStudentRollCall(studentsWithTwoSigned(), false).state).toBe("open");
  });

  it("is done when every student is signed, even before the API reads it again", () => {
    const students = buildStudents().map((item, index) => ({
      ...item,
      attendance: buildSigned({ id: `attendance-${index}`, status: "present" }),
    }));

    expect(summarizeStudentRollCall(students, true)).toMatchObject({
      state: "done",
      total: 7,
      signed: 7,
      present: 7,
      absent: 0,
    });
  });

  it("is empty when the roll call has no student", () => {
    expect(summarizeStudentRollCall([], true)).toEqual({
      state: "empty",
      total: 0,
      signed: 0,
      present: 0,
      absent: 0,
      justified: 0,
      corrections: 0,
    });
  });
});

describe("summarizeMemberAttendance", () => {
  it("counts the confirmed assignments against the signed ones", () => {
    const [teacher, monitor] = buildMembers();

    expect(summarizeMemberAttendance([signedMember(teacher), monitor])).toEqual({
      state: "open",
      total: 2,
      signed: 1,
      present: 1,
      absent: 0,
      justified: 0,
      corrections: 0,
    });
  });

  it("is done when every member is signed, and counts the absent and the corrections", () => {
    const [teacher, monitor] = buildMembers();
    const members = [
      signedMember(teacher),
      signedMember(monitor, {
        status: "absent",
        corrections: [{ ...CORRECTION, fromStatus: "present", toStatus: "absent" }],
      }),
    ];

    expect(summarizeMemberAttendance(members)).toMatchObject({
      state: "done",
      present: 1,
      absent: 1,
      corrections: 1,
    });
  });

  it("is never pending: the back has no rule of a late presence of the members", () => {
    expect(summarizeMemberAttendance(buildMembers()).state).toBe("open");
  });

  it("is empty when the lesson has no confirmed assignment", () => {
    expect(summarizeMemberAttendance([]).state).toBe("empty");
  });
});

describe("lastRecordOf", () => {
  it("is null while nothing is signed", () => {
    expect(lastRecordOf(buildStudents(), buildMembers())).toBeNull();
  });

  it("is the latest signature or correction of the students and of the members", () => {
    const [teacher, monitor] = buildMembers();
    const students = studentsWithTwoSigned();

    // The correction of João (11/03 13:00 UTC) is later than the signatures of 10/03.
    expect(lastRecordOf(students, [signedMember(teacher), monitor])).toEqual({
      name: "Ana Coordenadora",
      at: "2026-03-11T13:00:00.000Z",
    });

    const later = signedMember(monitor, {
      confirmedBy: { id: "someone", name: "Diego Almeida" },
      confirmedAt: "2026-03-12T10:00:00.000Z",
    });
    expect(lastRecordOf(students, [signedMember(teacher), later])).toEqual({
      name: "Diego Almeida",
      at: "2026-03-12T10:00:00.000Z",
    });
  });

  it("has no name when the person who signed was removed", () => {
    const students = buildStudents();
    students[0].attendance = buildSigned({ signedBy: null });

    expect(lastRecordOf(students, [])).toEqual({ name: null, at: "2026-03-10T14:05:00.000Z" });
  });
});
