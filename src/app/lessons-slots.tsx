import { LessonCoverageCard, LessonTeacherName } from "@modules/assignments";
import {
  LessonAttendanceCard,
  LessonRecordCard,
  PendingAttendanceAlert,
  RegisterAttendanceButton,
} from "@modules/attendance";
import type { LessonsRouteSlots } from "@modules/lessons";

/**
 * What the screen of a lesson asks of other modules. `lessons` imports neither `attendance` nor
 * `assignments` (by the domain, both depend on the lesson), so what is theirs comes by slot, composed
 * here:
 *
 * - from `attendance` (GUS-167, GUS-169): the card "Chamada", the notice of a pending roll call, the
 *   button "Registrar chamada" and the card "Registro" (GUS-190), which reads the lists of "Chamada";
 * - from `assignments` (GUS-159, placed by GUS-190): the card "Cobertura da aula" and the value of
 *   the field Professor(a) of "Dados da aula", the confirmed teacher. Both read the same list of
 *   assignments of the lesson, so the screen makes one request for the two.
 */
export const lessonsRouteSlots: LessonsRouteSlots = {
  renderAttendance: (lesson) => <LessonAttendanceCard lesson={lesson} />,
  renderAttendanceAlert: (lesson) => <PendingAttendanceAlert lesson={lesson} />,
  renderAttendanceAction: (lesson) => <RegisterAttendanceButton lesson={lesson} />,
  renderRecord: (lesson) => <LessonRecordCard lesson={lesson} />,
  renderCoverage: (lesson) => <LessonCoverageCard lessonId={lesson.id} />,
  renderTeacher: (lesson) => <LessonTeacherName lessonId={lesson.id} />,
};
