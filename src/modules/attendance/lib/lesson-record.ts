import {
  MemberAttendanceStatus,
  StudentAttendanceStatus,
  type LessonResponseDto,
  type MemberAttendanceResponseDto,
  type StudentRollCallItemResponseDto,
} from "@api/generated/model";

import { readOnlyReasonOf, type ReadOnlyReason } from "./attendance-access";

/**
 * Why "Registro" shows a sentence instead of the counts: the lesson was cancelled (its roll call
 * takes no more records, whether or not it happened), or its day has not come.
 */
export type LessonRecordNotice = Exclude<ReadOnlyReason, "classArchived">;

/**
 * The same reasons that make the card "Chamada" read-only (`readOnlyReasonOf`, one rule for both
 * cards), except the archived class: its lessons keep their record, which is only read.
 */
export function lessonRecordNoticeOf(
  lesson: LessonResponseDto,
  now: Date = new Date(),
): LessonRecordNotice | null {
  const reason = readOnlyReasonOf(lesson, now);
  return reason === "classArchived" ? null : reason;
}

/**
 * The state of one list of the record:
 * - `empty`: nobody to sign (no student in the roll call, or no confirmed assignment);
 * - `done`: everybody is signed;
 * - `pending`: somebody is missing and the API says the roll call is late (`lesson.attendance.pending`:
 *   the lesson has ended). Only the roll call of the students has that rule in the back;
 * - `open`: somebody is missing, and the API does not say it is late.
 */
export type RecordState = "empty" | "done" | "pending" | "open";

export interface RecordSummary {
  state: RecordState;
  /** Who the list has: the students of the roll call, or the confirmed assignments. */
  total: number;
  /** Who is already signed, present or absent. */
  signed: number;
  present: number;
  absent: number;
  /** The absences that are justified (students only; members have no justification). */
  justified: number;
  /** How many times a signed attendance was corrected (GUS-180 for the members). */
  corrections: number;
}

function stateOf(total: number, signed: number, isLate: boolean): RecordState {
  if (total === 0) return "empty";
  if (signed === total) return "done";
  return isLate ? "pending" : "open";
}

/**
 * The roll call of the students, counted from the list the card "Chamada" shows (the same query), so
 * the two never disagree. `isLate` is `lesson.attendance.pending`, the rule of the back behind the
 * notice "Chamada pendente" and the column of the list of lessons.
 */
export function summarizeStudentRollCall(
  items: readonly StudentRollCallItemResponseDto[],
  isLate: boolean,
): RecordSummary {
  const signed = items.flatMap(({ attendance }) => (attendance === null ? [] : [attendance]));
  const absences = signed.filter(({ status }) => status === StudentAttendanceStatus.absent);

  return {
    state: stateOf(items.length, signed.length, isLate),
    total: items.length,
    signed: signed.length,
    present: signed.length - absences.length,
    absent: absences.length,
    justified: absences.filter(({ justified }) => justified).length,
    corrections: signed.reduce((sum, { corrections }) => sum + corrections.length, 0),
  };
}

/**
 * The presence of the members: the confirmed assignments of the lesson, which the API lists (the
 * teacher first), against the ones already signed. The back has no "late" rule for them, so an
 * unfinished list is `open`, never `pending`.
 */
export function summarizeMemberAttendance(
  members: readonly MemberAttendanceResponseDto[],
): RecordSummary {
  const signed = members.filter(({ status }) => status !== null);
  const absent = signed.filter(({ status }) => status === MemberAttendanceStatus.absent).length;

  return {
    state: stateOf(members.length, signed.length, false),
    total: members.length,
    signed: signed.length,
    present: signed.length - absent,
    absent,
    justified: 0,
    corrections: members.reduce((sum, { corrections }) => sum + corrections.length, 0),
  };
}

/** Who wrote in the record and when. `name` is null when the person was removed. */
export interface RecordEntry {
  name: string | null;
  at: string;
}

/**
 * The last thing written in the record of the lesson: the latest of the signatures and corrections
 * of the students and of the members. `null` while nothing was signed. A student keeps who signed
 * first (`signedBy`) and each correction keeps who corrected; a member keeps who signed last
 * (`confirmedBy`, a correction included).
 */
export function lastRecordOf(
  students: readonly StudentRollCallItemResponseDto[],
  members: readonly MemberAttendanceResponseDto[],
): RecordEntry | null {
  const entries: RecordEntry[] = [
    ...students.flatMap(({ attendance }) =>
      attendance === null
        ? []
        : [
            { name: attendance.signedBy?.name ?? null, at: attendance.signedAt },
            ...attendance.corrections.map((correction) => ({
              name: correction.correctedBy?.name ?? null,
              at: correction.correctedAt,
            })),
          ],
    ),
    ...members.flatMap(({ confirmedBy, confirmedAt }) =>
      confirmedAt === null ? [] : [{ name: confirmedBy?.name ?? null, at: confirmedAt }],
    ),
  ];

  return entries.reduce<RecordEntry | null>(
    (last, entry) => (last === null || Date.parse(entry.at) > Date.parse(last.at) ? entry : last),
    null,
  );
}
