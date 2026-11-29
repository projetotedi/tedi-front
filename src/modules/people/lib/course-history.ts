import { EnrollmentStatus, type StudentEnrollmentsResponseDto } from "@api/generated/model";

export const COURSE_HISTORY_STATUSES = ["completed", "inProgress"] as const;

export type CourseHistoryStatus = (typeof COURSE_HISTORY_STATUSES)[number];

export interface CourseHistoryItem {
  courseId: string;
  name: string;
  status: CourseHistoryStatus;
}

/**
 * The rows of "Histórico de cursos", from the read of the enrollments: the courses the student
 * completed and the ones she is taking now, each with its status (decision of 28/11).
 *
 * The rules are the decisions of 29/11: one row per course; a course that was completed and is being
 * taken again is "completed", because Concluído wins over Cursando; the completed courses come first,
 * in the order of the API (`summary.completedCourses`, by `completedAt` and then name), and then the
 * ones in progress, in the order of the enrollments (the newest first); a course that only has
 * dropped enrollments does not show up.
 */
export function courseHistoryOf({
  enrollments,
  summary,
}: StudentEnrollmentsResponseDto): CourseHistoryItem[] {
  const byCourse = new Map<string, CourseHistoryItem>();

  for (const { courseId, name } of summary.completedCourses) {
    if (!byCourse.has(courseId)) byCourse.set(courseId, { courseId, name, status: "completed" });
  }
  for (const { status, course } of enrollments) {
    if (status === EnrollmentStatus.active && !byCourse.has(course.id)) {
      byCourse.set(course.id, { courseId: course.id, name: course.name, status: "inProgress" });
    }
  }

  return [...byCourse.values()];
}
