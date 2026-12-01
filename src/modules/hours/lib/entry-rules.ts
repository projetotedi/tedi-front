import { HourEntryOrigin, HourEntryStatus, type HourEntryResponseDto } from "@api/generated/model";

/**
 * Whether the person can remove the entry: only while it waits for validation, and only when it was
 * not created by the attendance of a lesson. The API refuses the rest (409 `ENTRY_NOT_PENDING` and
 * `ATTENDANCE_ENTRY_NOT_REMOVABLE`, whatever the status), so the screen does not offer it.
 */
export function canRemoveEntry(entry: HourEntryResponseDto): boolean {
  return entry.status === HourEntryStatus.pending && entry.origin !== HourEntryOrigin.attendance;
}

/**
 * Whether the screen offers "Histórico" on the entry: only on an adjusted or a rejected one, whose
 * review the person may want to read again after the toast is gone (decision 3 of GUS-183). The API
 * keeps the history of every entry; the pending and the approved ones do not offer it.
 */
export function hasReviewHistory(entry: Pick<HourEntryResponseDto, "status">): boolean {
  return entry.status === HourEntryStatus.adjusted || entry.status === HourEntryStatus.rejected;
}
