import type { QueryClient } from "@tanstack/react-query";

import {
  getGetHourEntryHistoryQueryKey,
  getGetHoursOverviewQueryKey,
  getGetMemberHoursQueryKey,
  getListPendingHourEntriesQueryKey,
} from "@api/generated/hours/hours";
import type { HourEntryResponseDto, MemberHourEntryResponseDto } from "@api/generated/model";

import { STALE_QUEUE_ERRORS, toReviewError } from "./review-errors";

/**
 * What a review (validate, adjust, reject, or a refusal that says the queue is out of date) changes:
 * the queue (`/hour-entries`, whatever its filters: the probes of the period too), the overview
 * (`/hours/overview`, any period, search or page), the bank of each member of the entries (their
 * key has the id inside the path, so there is no common prefix) and the history of each entry.
 * It settles when the queue has been read again; the rest goes on in the background
 * (`invalidateQueries` does not reject: `throwOnError` is off by default).
 */
export async function invalidateAfterReview(
  queryClient: QueryClient,
  entries: ReadonlyArray<Pick<MemberHourEntryResponseDto, "id" | "personId">>,
): Promise<void> {
  const queueRead = queryClient.invalidateQueries({
    queryKey: getListPendingHourEntriesQueryKey(),
  });
  void Promise.all([
    queryClient.invalidateQueries({ queryKey: getGetHoursOverviewQueryKey() }),
    ...[...new Set(entries.map((entry) => entry.personId))].map((personId) =>
      queryClient.invalidateQueries({ queryKey: getGetMemberHoursQueryKey(personId) }),
    ),
    ...entries.map((entry) =>
      queryClient.invalidateQueries({ queryKey: getGetHourEntryHistoryQueryKey(entry.id) }),
    ),
  ]);
  await queueRead;
}

/**
 * After a refused review: when the refusal says the queue is out of date (`STALE_QUEUE_ERRORS`,
 * somebody else reviewed or removed an entry), the same as `invalidateAfterReview`; any other
 * refusal changed nothing, so nothing is read again.
 */
export async function invalidateIfStale(
  queryClient: QueryClient,
  error: unknown,
  entries: ReadonlyArray<Pick<MemberHourEntryResponseDto, "id" | "personId">>,
): Promise<void> {
  if (!STALE_QUEUE_ERRORS.has(toReviewError(error))) return;
  await invalidateAfterReview(queryClient, entries);
}

/**
 * What a revision of the validated hours of a reviewed entry changes: everything that reads the hours
 * of its member (`/members/:id/hours`, the prefix of every read of hers, whatever the period, the
 * page, the category or the limit): the statement of the view of the member, its totals and hours by
 * category, and what the sheet of the member shows (her entries, her bank and the tag of the header).
 * It settles when those were read again, the ones on the screen at least (an entry stays in its row,
 * so the row must say the new status before the dialog is gone). The rest goes on in the background:
 * the overview of everyone, the history of the entry, and the queue, which a revision does not
 * change but a refusal that says the entry is still pending does.
 */
export async function invalidateAfterRevision(
  queryClient: QueryClient,
  entry: Pick<HourEntryResponseDto, "id" | "personId">,
): Promise<void> {
  const memberRead = queryClient.invalidateQueries({
    queryKey: getGetMemberHoursQueryKey(entry.personId),
  });
  void Promise.all([
    queryClient.invalidateQueries({ queryKey: getGetHoursOverviewQueryKey() }),
    queryClient.invalidateQueries({ queryKey: getGetHourEntryHistoryQueryKey(entry.id) }),
    queryClient.invalidateQueries({ queryKey: getListPendingHourEntriesQueryKey() }),
  ]);
  await memberRead;
}

/**
 * After a refused revision: when the refusal says the screen is out of date (`STALE_QUEUE_ERRORS`:
 * the entry was removed or reversed, or is still pending), the same as `invalidateAfterRevision`;
 * any other refusal changed nothing, so nothing is read again.
 */
export async function invalidateIfStaleRevision(
  queryClient: QueryClient,
  error: unknown,
  entry: Pick<HourEntryResponseDto, "id" | "personId">,
): Promise<void> {
  if (!STALE_QUEUE_ERRORS.has(toReviewError(error))) return;
  await invalidateAfterRevision(queryClient, entry);
}
