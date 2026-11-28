import { hashKey, QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";

import { getGetMemberHoursQueryKey } from "@api/generated/hours/hours";

import { currentPeriod, periodRange } from "../lib/bank-period";
import {
  invalidateAfterLoggedForMember,
  invalidateAfterOwnEntryChange,
  MY_RECENT_ENTRIES_PARAMS,
} from "../lib/entry-queries";
import {
  isForbiddenRead,
  MEMBER_RECENT_HOURS_PARAMS,
  memberBankPath,
  memberMonthHoursParams,
} from "../lib/member-hours";
import { invalidateAfterNoteChange } from "../lib/note-queries";
import { invalidateAfterReview } from "../lib/review-queries";
import { BEATRIZ_ID } from "./entries-handlers";

/** The key the view of the member in Banco de horas reads for the month of `now` (`HoursPage`). */
function bankViewKey(memberId: string, now: Date) {
  const { from, to } = periodRange(currentPeriod(now));
  return getGetMemberHoursQueryKey(memberId, { from, to, page: 1, limit: 1 });
}

describe("member-hours", () => {
  it("reads the entries with the limit of Meus lançamentos and no period", () => {
    expect(MEMBER_RECENT_HOURS_PARAMS).toEqual({ limit: MY_RECENT_ENTRIES_PARAMS.limit });
    expect(MEMBER_RECENT_HOURS_PARAMS.limit).toBe(5);
    expect(MEMBER_RECENT_HOURS_PARAMS).not.toHaveProperty("from");
    expect(MEMBER_RECENT_HOURS_PARAMS).not.toHaveProperty("to");
    expect(MEMBER_RECENT_HOURS_PARAMS).not.toHaveProperty("page");
  });

  it.each([
    ["March", new Date(2026, 2, 16, 12), "2026-03-01", "2026-03-31"],
    ["a leap February", new Date(2028, 1, 29, 23, 59), "2028-02-01", "2028-02-29"],
    ["December", new Date(2026, 11, 31, 0, 1), "2026-12-01", "2026-12-31"],
  ])(
    "reads the month of the machine, from the first to the last day, with one entry, as the view of the member in Banco de horas: %s",
    (_label, now, from, to) => {
      expect(memberMonthHoursParams(now)).toEqual({ from, to, page: 1, limit: 1 });
      expect(hashKey(getGetMemberHoursQueryKey(BEATRIZ_ID, memberMonthHoursParams(now)))).toBe(
        hashKey(bankViewKey(BEATRIZ_ID, now)),
      );
    },
  );

  it("builds /hours?member=<id>, the parameter useBankParams reads", () => {
    expect(memberBankPath(BEATRIZ_ID)).toBe(`/hours?member=${BEATRIZ_ID}`);
    expect(new URLSearchParams(memberBankPath("a b&c").split("?")[1]).get("member")).toBe("a b&c");
  });

  it("tells a 403 FORBIDDEN or FORBIDDEN_SCOPE apart from the other errors", () => {
    expect(isForbiddenRead({ statusCode: 403, error: "FORBIDDEN" })).toBe(true);
    expect(isForbiddenRead({ statusCode: 403, error: "FORBIDDEN_SCOPE" })).toBe(true);

    expect(isForbiddenRead({ statusCode: 403, error: "OWN_ACCOUNT" })).toBe(false);
    expect(isForbiddenRead({ statusCode: 404, error: "FORBIDDEN_SCOPE" })).toBe(false);
    expect(isForbiddenRead({ statusCode: 404, error: "MEMBER_NOT_FOUND" })).toBe(false);
    expect(isForbiddenRead({ statusCode: 500, error: "INTERNAL_SERVER_ERROR" })).toBe(false);
    expect(isForbiddenRead(new TypeError("Failed to fetch"))).toBe(false);
    expect(isForbiddenRead(null)).toBe(false);
  });

  it("keeps the reads of the sheet under the key every change of the hours of the member invalidates", async () => {
    const now = new Date();
    const sheet = getGetMemberHoursQueryKey(BEATRIZ_ID, MEMBER_RECENT_HOURS_PARAMS);
    const month = getGetMemberHoursQueryKey(BEATRIZ_ID, memberMonthHoursParams(now));
    const changes: [string, (queryClient: QueryClient) => Promise<void>][] = [
      ["logged on her behalf", (client) => invalidateAfterLoggedForMember(client, BEATRIZ_ID)],
      ["a note", (client) => invalidateAfterNoteChange(client, BEATRIZ_ID)],
      ["her own entry", (client) => invalidateAfterOwnEntryChange(client, BEATRIZ_ID)],
      ["a review", (client) => invalidateAfterReview(client, [{ id: "e1", personId: BEATRIZ_ID }])],
    ];

    for (const [label, change] of changes) {
      const queryClient = new QueryClient();
      queryClient.setQueryData(sheet, {});
      queryClient.setQueryData(month, {});

      await change(queryClient);

      expect(queryClient.getQueryState(sheet)?.isInvalidated, label).toBe(true);
      expect(queryClient.getQueryState(month)?.isInvalidated, label).toBe(true);
    }
  });
});
