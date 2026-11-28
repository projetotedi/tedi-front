import type { GetMemberHoursParams } from "@api/generated/model";

import { monthPeriod } from "./entry-format";
import { MY_RECENT_ENTRIES_PARAMS } from "./entry-queries";
import { readApiError } from "./review-errors";

/**
 * The read of the sheet of a member (GUS-188): the whole history, with no period, and the five most
 * recent entries. It is the read of "Meu perfil" (`GET /me/hours/summary` with no period and
 * `GET /me/hour-entries?limit=5`) for another person, so the sheet shows the numbers the member
 * sees on her own profile. Lançamentos de horas, Banco de horas and the tag of the header share it:
 * one key in the cache, one request.
 */
export const MEMBER_RECENT_HOURS_PARAMS = {
  limit: MY_RECENT_ENTRIES_PARAMS.limit,
} as const satisfies GetMemberHoursParams;

/**
 * The month of `now`, on the calendar of the machine, as "Horas por categoria" of "Meu perfil" reads
 * it, with one entry: only the summary is drawn. It is the shape the view of the member in Banco de
 * horas asks for, so both share the key.
 */
export function memberMonthHoursParams(now: Date = new Date()): GetMemberHoursParams {
  const { from, to } = monthPeriod(now);
  return { from, to, page: 1, limit: 1 };
}

/** The view of the member in Banco de horas (`/hours?member=<id>`, the parameter `useBankParams` reads). */
export function memberBankPath(memberId: string): string {
  return `/hours?${new URLSearchParams({ member: memberId }).toString()}`;
}

/**
 * Whether a read was refused by the scope of the person: 403 `FORBIDDEN` or `FORBIDDEN_SCOPE` (a
 * director reads the members of her own department only). The code is read together with the
 * status, as the other modules do.
 */
export function isForbiddenRead(error: unknown): boolean {
  const { statusCode, code } = readApiError(error);
  return statusCode === 403 && (code === "FORBIDDEN" || code === "FORBIDDEN_SCOPE");
}
