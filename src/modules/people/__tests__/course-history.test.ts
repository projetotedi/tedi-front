import { describe, expect, it } from "vitest";

import {
  CourseCategory,
  CourseStatus,
  EnrollmentStatus,
  type CompletedCourseResponseDto,
  type StudentEnrollmentItemResponseDto,
  type StudentEnrollmentsResponseDto,
} from "@api/generated/model";

import { courseHistoryOf } from "../lib/course-history";

const COURSES = {
  networks: { id: "01952ef7-0000-7000-8000-0000000001c1", name: "Redes Sociais com Segurança" },
  computing: { id: "01952ef7-0000-7000-8000-0000000001c2", name: "Informática Básica" },
  phones: { id: "01952ef7-0000-7000-8000-0000000001c3", name: "Smartphones no dia a dia" },
  email: { id: "01952ef7-0000-7000-8000-0000000001c4", name: "E-mail e Internet" },
};

type Course = (typeof COURSES)[keyof typeof COURSES];

/** An enrollment in `course`: the history reads only its status and its course. */
function enrollmentOf(course: Course, status: EnrollmentStatus): StudentEnrollmentItemResponseDto {
  return {
    id: "01952ef7-0000-7000-8000-0000000001a1",
    status,
    enrolledAt: "2026-03-02T13:00:00.000Z",
    statusChangedAt: "2026-03-02",
    attendanceRate: null,
    class: {
      id: "01952ef7-0000-7000-8000-0000000001b1",
      code: "TURMA-A",
      name: null,
      edition: { id: "01952ef7-0000-7000-8000-0000000001e1", name: "2026.1" },
    },
    course: {
      id: course.id,
      name: course.name,
      category: CourseCategory.basic,
      status: CourseStatus.active,
    },
  };
}

function completed(course: Course, completedAt = "2025-12-12"): CompletedCourseResponseDto {
  return { courseId: course.id, name: course.name, completedAt };
}

function readOf(
  enrollments: StudentEnrollmentItemResponseDto[],
  completedCourses: CompletedCourseResponseDto[] = [],
): StudentEnrollmentsResponseDto {
  return {
    enrollments,
    summary: {
      activeClasses: enrollments.filter(({ status }) => status === EnrollmentStatus.active).length,
      completedCourses,
      firstEnrollmentAt: enrollments.length === 0 ? null : "2025-08-05T13:00:00.000Z",
      attendanceRate: null,
    },
  };
}

describe("courseHistoryOf", () => {
  it("puts the completed courses first, in the order of the API, then the courses in progress in the order of the enrollments", () => {
    const read = readOf(
      [
        enrollmentOf(COURSES.phones, EnrollmentStatus.active),
        enrollmentOf(COURSES.computing, EnrollmentStatus.completed),
        enrollmentOf(COURSES.email, EnrollmentStatus.active),
        enrollmentOf(COURSES.networks, EnrollmentStatus.completed),
      ],
      [completed(COURSES.networks, "2025-06-30"), completed(COURSES.computing, "2025-12-12")],
    );

    expect(courseHistoryOf(read)).toEqual([
      { courseId: COURSES.networks.id, name: COURSES.networks.name, status: "completed" },
      { courseId: COURSES.computing.id, name: COURSES.computing.name, status: "completed" },
      { courseId: COURSES.phones.id, name: COURSES.phones.name, status: "inProgress" },
      { courseId: COURSES.email.id, name: COURSES.email.name, status: "inProgress" },
    ]);
  });

  it("keeps one row per course, and Concluído wins over Cursando when the course is taken again", () => {
    const read = readOf(
      [
        enrollmentOf(COURSES.computing, EnrollmentStatus.active),
        enrollmentOf(COURSES.phones, EnrollmentStatus.active),
        enrollmentOf(COURSES.phones, EnrollmentStatus.active),
        enrollmentOf(COURSES.computing, EnrollmentStatus.completed),
      ],
      [completed(COURSES.computing)],
    );

    expect(courseHistoryOf(read)).toEqual([
      { courseId: COURSES.computing.id, name: COURSES.computing.name, status: "completed" },
      { courseId: COURSES.phones.id, name: COURSES.phones.name, status: "inProgress" },
    ]);
  });

  it("keeps the first of two completed entries of the same course", () => {
    const read = readOf(
      [enrollmentOf(COURSES.computing, EnrollmentStatus.completed)],
      [
        completed(COURSES.computing, "2025-06-30"),
        { ...completed(COURSES.computing, "2025-12-12"), name: "Informática Básica (antigo)" },
      ],
    );

    expect(courseHistoryOf(read)).toEqual([
      { courseId: COURSES.computing.id, name: COURSES.computing.name, status: "completed" },
    ]);
  });

  it("leaves out a course that only has dropped enrollments", () => {
    const read = readOf([
      enrollmentOf(COURSES.phones, EnrollmentStatus.dropped),
      enrollmentOf(COURSES.computing, EnrollmentStatus.active),
      enrollmentOf(COURSES.phones, EnrollmentStatus.dropped),
    ]);

    expect(courseHistoryOf(read)).toEqual([
      { courseId: COURSES.computing.id, name: COURSES.computing.name, status: "inProgress" },
    ]);
  });

  it("shows a course with a dropped and an active enrollment once, as in progress", () => {
    const read = readOf([
      enrollmentOf(COURSES.phones, EnrollmentStatus.active),
      enrollmentOf(COURSES.phones, EnrollmentStatus.dropped),
    ]);

    expect(courseHistoryOf(read)).toEqual([
      { courseId: COURSES.phones.id, name: COURSES.phones.name, status: "inProgress" },
    ]);
  });

  it("is empty for a student with no enrollment", () => {
    expect(courseHistoryOf(readOf([]))).toEqual([]);
  });
});
