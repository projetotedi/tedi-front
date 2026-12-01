import type { QueryClient } from "@tanstack/react-query";

import {
  getGetHourEntryHistoryQueryKey,
  getGetHoursOverviewQueryKey,
  getGetMemberHoursQueryKey,
  getListPendingHourEntriesQueryKey,
} from "@api/generated/hours/hours";
import type { HourEntryResponseDto, MemberHourEntryResponseDto } from "@api/generated/model";

import { STALE_QUEUE_ERRORS, toReviewError } from "./review-errors";

export interface ReviewInvalidationOptions {
  /**
   * Also wait for the reads of the hours of the member of each entry (`/members/:id/hours`: her
   * totals and her statement, "Lançamentos do membro"), which otherwise go on in the background. It is
   * for a review that a row of that statement can open (the adjustment of a pending entry): the row
   * must say the new status when the dialog is gone. A read nobody is showing is not made, so where
   * the member is not on the screen there is nothing to wait for.
   */
  waitForMembers?: boolean;
}

/**
 * What a review (validate, adjust, reject, or a refusal that says the queue is out of date) changes:
 * the queue (`/hour-entries`, whatever its filters: the probes of the period too), the overview
 * (`/hours/overview`, any period, search or page), the bank of each member of the entries (their
 * key has the id inside the path, so there is no common prefix) and the history of each entry.
 * It settles when the queue has been read again, and, with `waitForMembers`, when the hours of the
 * member of each entry were too; the rest goes on in the background (`invalidateQueries` does not
 * reject: `throwOnError` is off by default). Every key is invalidated once: a second invalidation of
 * a read on its way cancels it and asks the API again.
 */
export async function invalidateAfterReview(
  queryClient: QueryClient,
  entries: ReadonlyArray<Pick<MemberHourEntryResponseDto, "id" | "personId">>,
  { waitForMembers = false }: ReviewInvalidationOptions = {},
): Promise<void> {
  const queueRead = queryClient.invalidateQueries({
    queryKey: getListPendingHourEntriesQueryKey(),
  });
  const overviewRead = queryClient.invalidateQueries({ queryKey: getGetHoursOverviewQueryKey() });
  const memberReads = [...new Set(entries.map((entry) => entry.personId))].map((personId) =>
    queryClient.invalidateQueries({ queryKey: getGetMemberHoursQueryKey(personId) }),
  );
  const historyReads = entries.map((entry) =>
    queryClient.invalidateQueries({ queryKey: getGetHourEntryHistoryQueryKey(entry.id) }),
  );

  void Promise.all([overviewRead, ...historyReads, ...(waitForMembers ? [] : memberReads)]);
  await Promise.all([queueRead, ...(waitForMembers ? memberReads : [])]);
}

/**
 * After a refused review: when the refusal says the queue is out of date (`STALE_QUEUE_ERRORS`,
 * somebody else reviewed or removed an entry), the same as `invalidateAfterReview` (with the same
 * `options`); any other refusal changed nothing, so nothing is read again.
 */
export async function invalidateIfStale(
  queryClient: QueryClient,
  error: unknown,
  entries: ReadonlyArray<Pick<MemberHourEntryResponseDto, "id" | "personId">>,
  options: ReviewInvalidationOptions = {},
): Promise<void> {
  if (!STALE_QUEUE_ERRORS.has(toReviewError(error))) return;
  await invalidateAfterReview(queryClient, entries, options);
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
