import { z } from "zod";

import type { MemberAttendanceEntryDto } from "@api/generated/model";
import {
  confirmMemberAttendanceBodyEntriesItemReasonMax,
  correctStudentAttendanceBodyReasonMax,
  justifyAbsenceBodyNoteMax,
} from "@api/generated/zod/attendance/attendance";

import { RollCallStatus } from "../lib/roll-call";

const status = z.enum([RollCallStatus.present, RollCallStatus.absent], "statusRequired");

export const justifyAbsenceFormSchema = z.object({
  reason: z.string().trim().min(1, "reasonRequired").max(justifyAbsenceBodyNoteMax, "tooLong"),
});

export const correctStudentFormSchema = z.object({
  status,
  reason: z
    .string()
    .trim()
    .min(1, "correctionReasonRequired")
    .max(correctStudentAttendanceBodyReasonMax, "tooLong"),
});

/** The reason of a member's correction is optional (GUS-180); the back also counts after the trim. */
export const correctMemberFormSchema = z.object({
  status,
  reason: z.string().trim().max(confirmMemberAttendanceBodyEntriesItemReasonMax, "tooLong"),
});

export type JustifyAbsenceForm = z.output<typeof justifyAbsenceFormSchema>;
export type CorrectStudentForm = z.output<typeof correctStudentFormSchema>;
export type CorrectMemberForm = z.output<typeof correctMemberFormSchema>;

/**
 * The entry of the PUT that corrects a member. A blank reason leaves the key out: the back reads it
 * as null either way, and the body carries only what the person typed.
 */
export function toMemberCorrectionEntry(
  assignmentId: string,
  { status, reason }: CorrectMemberForm,
): MemberAttendanceEntryDto {
  const trimmed = reason.trim();
  return trimmed ? { assignmentId, status, reason: trimmed } : { assignmentId, status };
}
