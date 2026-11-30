import { QueryClient, QueryObserver, type QueryKey } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

import {
  getGetHourEntryHistoryQueryKey,
  getGetHoursOverviewQueryKey,
  getGetMemberHoursQueryKey,
  getListPendingHourEntriesQueryKey,
} from "@api/generated/hours/hours";

import { MEMBER_RECENT_HOURS_PARAMS } from "../lib/member-hours";
import {
  invalidateAfterReview,
  invalidateAfterRevision,
  invalidateIfStale,
  invalidateIfStaleRevision,
} from "../lib/review-queries";
import { BEATRIZ_ID, ENTRY_0503_ID, ENTRY_1403_ID, RAFAEL_ID } from "./bank-fixtures";

const ENTRIES = [
  { id: ENTRY_0503_ID, personId: BEATRIZ_ID },
  { id: ENTRY_1403_ID, personId: BEATRIZ_ID },
];

function invalidatedKeys(queryClient: QueryClient): unknown[] {
  return vi.mocked(queryClient.invalidateQueries).mock.calls.map(([filters]) => filters?.queryKey);
}

function spiedClient(): QueryClient {
  const queryClient = new QueryClient();
  vi.spyOn(queryClient, "invalidateQueries");
  return queryClient;
}

describe("review queries", () => {
  it("invalidateAfterReview reads again the queue, the overview, the bank of each member once and each history", async () => {
    const queryClient = spiedClient();

    await invalidateAfterReview(queryClient, ENTRIES);

    expect(invalidatedKeys(queryClient)).toEqual([
      ["/hour-entries"],
      ["/hours/overview"],
      [`/members/${BEATRIZ_ID}/hours`],
      [`/hour-entries/${ENTRY_0503_ID}/history`],
      [`/hour-entries/${ENTRY_1403_ID}/history`],
    ]);
  });

  it("invalidateAfterReview marks out of date the queue, the overview and the hours of the member read with a category", async () => {
    const march = { from: "2026-03-01", to: "2026-03-31", page: 1, category: "planning" } as const;
    const keys: QueryKey[] = [
      getListPendingHourEntriesQueryKey({ ...march, limit: 20 }),
      getListPendingHourEntriesQueryKey({ ...march, limit: 20, personId: BEATRIZ_ID }),
      getGetHoursOverviewQueryKey({ ...march, limit: 4 }),
      getGetMemberHoursQueryKey(BEATRIZ_ID, { ...march, limit: 1 }),
    ];
    const queryClient = new QueryClient();
    for (const queryKey of keys) queryClient.setQueryData(queryKey, { cached: true });

    await invalidateAfterReview(queryClient, ENTRIES);

    for (const queryKey of keys) {
      expect(queryClient.getQueryState(queryKey)?.isInvalidated, JSON.stringify(queryKey)).toBe(
        true,
      );
    }
  });

  it.each([
    ["409 ENTRY_NOT_PENDING", { statusCode: 409, error: "ENTRY_NOT_PENDING" }],
    ["400 HOUR_ENTRY_NOT_FOUND", { statusCode: 400, error: "HOUR_ENTRY_NOT_FOUND" }],
  ])("invalidateIfStale reads everything again after %s", async (_case, error) => {
    const queryClient = spiedClient();

    await invalidateIfStale(queryClient, error, ENTRIES);

    expect(invalidatedKeys(queryClient)).toContainEqual(["/hour-entries"]);
    expect(invalidatedKeys(queryClient)).toContainEqual(["/hours/overview"]);
  });

  it.each([
    ["409 SELF_REVIEW_NOT_ALLOWED", { statusCode: 409, error: "SELF_REVIEW_NOT_ALLOWED" }],
    ["500", { statusCode: 500, error: "INTERNAL_ERROR" }],
    ["a failed connection", new TypeError("Failed to fetch")],
  ])("invalidateIfStale reads nothing again after %s", async (_case, error) => {
    const queryClient = spiedClient();

    await invalidateIfStale(queryClient, error, ENTRIES);

    expect(queryClient.invalidateQueries).not.toHaveBeenCalled();
  });
});

const REVISED = { id: ENTRY_0503_ID, personId: BEATRIZ_ID };

/** A read that is on the screen: only the active ones are read again by `invalidateQueries`. */
function watch(queryClient: QueryClient, queryKey: QueryKey, queryFn: () => Promise<unknown>) {
  return new QueryObserver(queryClient, { queryKey, queryFn }).subscribe(() => {});
}

describe("revision queries", () => {
  it("invalidateAfterRevision reads again the hours of the member, then the overview, the history of the entry and the queue", async () => {
    const queryClient = spiedClient();

    await invalidateAfterRevision(queryClient, REVISED);

    expect(invalidatedKeys(queryClient)).toEqual([
      [`/members/${BEATRIZ_ID}/hours`],
      ["/hours/overview"],
      [`/hour-entries/${ENTRY_0503_ID}/history`],
      ["/hour-entries"],
    ]);
  });

  it("invalidateAfterRevision marks out of date every read of the member, whatever its period, page, limit and category, and nothing of other members", async () => {
    const march = { from: "2026-03-01", to: "2026-03-31" } as const;
    const ofTheMember: QueryKey[] = [
      getGetMemberHoursQueryKey(BEATRIZ_ID, { ...march, page: 2, limit: 20 }),
      getGetMemberHoursQueryKey(BEATRIZ_ID, { ...march, page: 1, limit: 20, category: "planning" }),
      getGetMemberHoursQueryKey(BEATRIZ_ID, { ...march, page: 1, limit: 1 }),
      getGetMemberHoursQueryKey(BEATRIZ_ID, MEMBER_RECENT_HOURS_PARAMS),
    ];
    const others: QueryKey[] = [
      getGetMemberHoursQueryKey(RAFAEL_ID, { ...march, page: 1, limit: 20 }),
      getGetHourEntryHistoryQueryKey(ENTRY_1403_ID),
    ];
    const background: QueryKey[] = [
      getGetHoursOverviewQueryKey({ ...march, page: 1, limit: 4 }),
      getGetHourEntryHistoryQueryKey(ENTRY_0503_ID),
      getListPendingHourEntriesQueryKey({ ...march, page: 1, limit: 20 }),
    ];
    const queryClient = new QueryClient();
    for (const queryKey of [...ofTheMember, ...others, ...background]) {
      queryClient.setQueryData(queryKey, { cached: true });
    }

    await invalidateAfterRevision(queryClient, REVISED);

    for (const queryKey of [...ofTheMember, ...background]) {
      expect(queryClient.getQueryState(queryKey)?.isInvalidated, JSON.stringify(queryKey)).toBe(
        true,
      );
    }
    for (const queryKey of others) {
      expect(queryClient.getQueryState(queryKey)?.isInvalidated, JSON.stringify(queryKey)).toBe(
        false,
      );
    }
  });

  it("invalidateAfterRevision settles when the hours of the member were read again, and not before, without waiting for the rest", async () => {
    const queryClient = new QueryClient();
    const memberKey = getGetMemberHoursQueryKey(BEATRIZ_ID, { page: 1, limit: 20 });
    let memberReads = 0;
    let releaseMemberRead: () => void = () => {};
    const memberReadGate = new Promise<void>((release) => {
      releaseMemberRead = release;
    });
    const stopWatchingMember = watch(queryClient, memberKey, async () => {
      memberReads += 1;
      if (memberReads > 1) await memberReadGate;
      return { reads: memberReads };
    });
    // The overview is read again too, and its read never ends: the revision does not wait for it.
    let overviewReads = 0;
    const stopWatchingOverview = watch(queryClient, getGetHoursOverviewQueryKey(), () => {
      overviewReads += 1;
      return overviewReads > 1 ? new Promise(() => {}) : Promise.resolve({ reads: overviewReads });
    });
    await vi.waitFor(() => {
      expect(queryClient.getQueryState(memberKey)?.status).toBe("success");
      expect(queryClient.getQueryState(getGetHoursOverviewQueryKey())?.status).toBe("success");
    });

    const settled = vi.fn();
    const revision = invalidateAfterRevision(queryClient, REVISED).then(settled);
    await vi.waitFor(() => expect(memberReads).toBe(2));
    await vi.waitFor(() => expect(overviewReads).toBe(2));

    expect(settled).not.toHaveBeenCalled();

    releaseMemberRead();
    await revision;

    expect(settled).toHaveBeenCalledOnce();
    expect(queryClient.getQueryData(memberKey)).toEqual({ reads: 2 });
    stopWatchingMember();
    stopWatchingOverview();
  });

  it.each([
    [
      "404 HOUR_ENTRY_NOT_FOUND (removed or reversed)",
      { statusCode: 404, error: "HOUR_ENTRY_NOT_FOUND" },
    ],
    ["409 ENTRY_NOT_REVIEWED (still pending)", { statusCode: 409, error: "ENTRY_NOT_REVIEWED" }],
  ])(
    "invalidateIfStaleRevision reads the hours of the member again after %s",
    async (_case, error) => {
      const queryClient = spiedClient();

      await invalidateIfStaleRevision(queryClient, error, REVISED);

      expect(invalidatedKeys(queryClient)).toContainEqual([`/members/${BEATRIZ_ID}/hours`]);
    },
  );

  it.each([
    ["409 SELF_REVIEW_NOT_ALLOWED", { statusCode: 409, error: "SELF_REVIEW_NOT_ALLOWED" }],
    ["400 VALIDATED_MINUTES_UNCHANGED", { statusCode: 400, error: "VALIDATED_MINUTES_UNCHANGED" }],
    ["500", { statusCode: 500, error: "INTERNAL_ERROR" }],
    ["a failed connection", new TypeError("Failed to fetch")],
  ])("invalidateIfStaleRevision reads nothing again after %s", async (_case, error) => {
    const queryClient = spiedClient();

    await invalidateIfStaleRevision(queryClient, error, REVISED);

    expect(queryClient.invalidateQueries).not.toHaveBeenCalled();
  });
});

/**
 * A read on the screen that answers at once the first time (the load) and, from then on, only when
 * `release` is called: the re-read an invalidation asks for, held.
 */
function heldRead() {
  let reads = 0;
  let release: () => void = () => {};
  const gate = new Promise<void>((open) => {
    release = open;
  });
  return {
    queryFn: async () => {
      reads += 1;
      if (reads > 1) await gate;
      return { reads };
    },
    release: () => release(),
    reads: () => reads,
  };
}

describe("review queries: waiting for the hours of the member", () => {
  const memberKey = getGetMemberHoursQueryKey(BEATRIZ_ID, { page: 1, limit: 20 });
  const queueKey = getListPendingHourEntriesQueryKey({ page: 1, limit: 20 });

  /** The queue answers at once; the hours of the member are held; the overview never answers again. */
  async function screenWithHeldMember() {
    const queryClient = new QueryClient();
    const member = heldRead();
    const queue = heldRead();
    queue.release();
    let overviewReads = 0;
    const stops = [
      watch(queryClient, memberKey, member.queryFn),
      watch(queryClient, queueKey, queue.queryFn),
      watch(queryClient, getGetHoursOverviewQueryKey(), () => {
        overviewReads += 1;
        return overviewReads > 1
          ? new Promise(() => {})
          : Promise.resolve({ reads: overviewReads });
      }),
    ];
    await vi.waitFor(() => {
      for (const key of [memberKey, queueKey, getGetHoursOverviewQueryKey()]) {
        expect(queryClient.getQueryState(key)?.status, JSON.stringify(key)).toBe("success");
      }
    });
    return { queryClient, member, stop: () => stops.forEach((stopWatching) => stopWatching()) };
  }

  it("invalidateAfterReview settles with the queue and leaves the hours of the member in the background, by default", async () => {
    const { queryClient, member, stop } = await screenWithHeldMember();

    await invalidateAfterReview(queryClient, ENTRIES);

    // The hours of the member were asked again, and are still on their way.
    await vi.waitFor(() => expect(member.reads()).toBe(2));
    expect(queryClient.getQueryState(memberKey)?.fetchStatus).toBe("fetching");
    member.release();
    stop();
  });

  it("invalidateAfterReview with waitForMembers settles only when the hours of the member were read again too, not the overview", async () => {
    const { queryClient, member, stop } = await screenWithHeldMember();
    const settled = vi.fn();

    const review = invalidateAfterReview(queryClient, ENTRIES, { waitForMembers: true }).then(
      settled,
    );
    await vi.waitFor(() => expect(member.reads()).toBe(2));

    // The queue answered; the hours of the member did not: it waits for them.
    await vi.waitFor(() => expect(queryClient.getQueryState(queueKey)?.dataUpdateCount).toBe(2));
    expect(settled).not.toHaveBeenCalled();

    member.release();
    await review;

    expect(settled).toHaveBeenCalledOnce();
    expect(queryClient.getQueryData(memberKey)).toEqual({ reads: 2 });
    // The overview never answered again, and did not hold it.
    expect(queryClient.getQueryState(getGetHoursOverviewQueryKey())?.fetchStatus).toBe("fetching");
    stop();
  });

  it("invalidateAfterReview with waitForMembers invalidates each key once, in the same order as without it", async () => {
    const queryClient = spiedClient();

    await invalidateAfterReview(queryClient, ENTRIES, { waitForMembers: true });

    // A second invalidation of a read on its way would cancel it and ask the API again.
    expect(invalidatedKeys(queryClient)).toEqual([
      ["/hour-entries"],
      ["/hours/overview"],
      [`/members/${BEATRIZ_ID}/hours`],
      [`/hour-entries/${ENTRY_0503_ID}/history`],
      [`/hour-entries/${ENTRY_1403_ID}/history`],
    ]);
  });

  it("invalidateIfStale with waitForMembers waits for the hours of the member after a refusal that says the screen is out of date", async () => {
    const { queryClient, member, stop } = await screenWithHeldMember();
    const settled = vi.fn();

    const refused = invalidateIfStale(
      queryClient,
      { statusCode: 409, error: "ENTRY_NOT_PENDING" },
      ENTRIES,
      { waitForMembers: true },
    ).then(settled);
    await vi.waitFor(() => expect(member.reads()).toBe(2));
    await vi.waitFor(() => expect(queryClient.getQueryState(queueKey)?.dataUpdateCount).toBe(2));

    expect(settled).not.toHaveBeenCalled();

    member.release();
    await refused;

    expect(settled).toHaveBeenCalledOnce();
    stop();
  });

  it("invalidateIfStale with waitForMembers still reads nothing after a refusal that changed nothing", async () => {
    const queryClient = spiedClient();

    await invalidateIfStale(
      queryClient,
      { statusCode: 409, error: "SELF_REVIEW_NOT_ALLOWED" },
      ENTRIES,
      { waitForMembers: true },
    );

    expect(queryClient.invalidateQueries).not.toHaveBeenCalled();
  });
});
