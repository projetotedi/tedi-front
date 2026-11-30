import { http, HttpResponse } from "msw";

import {
  HourEntryCategory,
  HourEntryEventType,
  HourEntryOrigin,
  HourEntryStatus,
  MemberRegistrationStatus,
  MemberStatus,
  type AdjustHourEntryDto,
  type ApiFieldErrorDto,
  type HourCategoryNoteResponseDto,
  type HourEntryEventResponseDto,
  type HoursMemberTotalDto,
  type HoursSummaryResponseDto,
  type MemberHourEntryResponseDto,
  type MemberListItemResponseDto,
  type MemberRefDto,
  type RejectHourEntryDto,
  type ReviseHourEntryDto,
  type SetHourCategoryNoteDto,
  type ValidateHourEntriesDto,
} from "@api/generated/model";
import { LogHoursForMemberBody, setNoteBodyNoteMax } from "@api/generated/zod/hours/hours";
import { buildMyProfile } from "@modules/people/__tests__/handlers";
import { Role } from "@shared/lib/role";

import {
  ANA_ID,
  BEATRIZ_ID,
  buildBeatrizSummary,
  buildCreatedEvent,
  buildEntry,
  buildMemberStatementEntries,
  buildMembers,
  buildOverviewSummary,
  buildPendingEntries,
  buildReviewedEntries,
  buildTecnologiaSummary,
  DIEGO_ID,
  LOGGED_ENTRY_ID,
  TECNOLOGIA,
} from "./bank-fixtures";
import { MEMBER_PLANNING_CAP_MINUTES } from "./entries-handlers";

/*
 * MSW handlers of the bank of hours over a store with state: a review (validate, adjust, reject)
 * takes the entry out of the queue and moves its minutes in the summary of everyone, in the summary
 * of the member and in the list of members, the way the API does, so a screen that reads again shows
 * the new totals. A revision of the validated hours of a reviewed entry (`PATCH
 * /hour-entries/:id/revise`, GUS-209) keeps the entry where it is and moves its minutes between the
 * statuses and in the bank; it adds a line to the history, with the status and the minutes it had.
 * An entry logged on behalf of a member (`POST /members/:id/hour-entries`) joins the
 * queue and the same totals as pending. The same goes for the observation of a category (`PUT
 * /members/:id/hours/notes`): it is written in the summary of the member, which comes back with it.
 * The errors follow the contract (`ApiErrorDto`, the code in `error`).
 *
 * The hours of a member (`GET /members/:id/hours`) list her entries of every status, the newest day
 * first, inside the period and the category of the request, paginated, as the statement of the
 * member view reads them (GUS-209).
 *
 * With `?category` (GUS-177), the overview, the hours of a member and the queue answer only the
 * entries of that category in the period: the summaries and the members are worked out from
 * `entries`, the other categories at zero (C2), and the observations of the member still come for
 * every category (C3; the overview has none). Without it nothing changes.
 */

export interface BankStore {
  summary: HoursSummaryResponseDto;
  members: HoursMemberTotalDto[];
  /** The summary of `GET /members/:id/hours`, by person; a person who is not here answers 404. */
  memberSummaries: Map<string, HoursSummaryResponseDto>;
  /** Every entry, of every status. */
  entries: MemberHourEntryResponseDto[];
  history: Map<string, HourEntryEventResponseDto[]>;
  /**
   * The rows of `GET /members`: every member of the project, whatever the scope (`members.list` is
   * `all` for the director too), filtered by the query the way the API does.
   */
  directory: MemberListItemResponseDto[];
  /** The department of the person logged in, in her profile (`GET /members/me`). */
  profileDepartment: MemberRefDto["department"];
}

export interface BankRequest {
  method: string;
  url: URL;
  body: unknown;
}

export interface BankSpies {
  requests: BankRequest[];
  /** While set, `GET /hour-entries` waits for it before answering (to hold a re-read of the queue). */
  queueGate: Promise<void> | null;
  /**
   * While set, `GET /members/:id/hours` waits for it before answering (to hold a re-read of the hours
   * of the member, which the revision of an entry waits for).
   */
  memberGate: Promise<void> | null;
}

export function createBankSpies(): BankSpies {
  return { requests: [], queueGate: null, memberGate: null };
}

function summaryFromMember(row: HoursMemberTotalDto): HoursSummaryResponseDto {
  const summary = buildOverviewSummary();
  return {
    ...summary,
    bankMinutes: row.bankMinutes,
    byStatus: summary.byStatus.map((total) => {
      if (total.status === HourEntryStatus.pending) {
        return { ...total, entries: row.pendingEntries, declaredMinutes: row.pendingMinutes };
      }
      if (total.status === HourEntryStatus.approved) {
        return {
          ...total,
          entries: row.entries - row.pendingEntries,
          declaredMinutes: row.bankMinutes,
          validatedMinutes: row.bankMinutes,
        };
      }
      return { ...total, entries: 0, declaredMinutes: 0, validatedMinutes: 0 };
    }),
  };
}

/**
 * The store of March as the coordination sees it (`all`), or as the director of Tecnologia does
 * (`department`: only Beatriz and Diego, and their entries).
 */
export function createBankStore(scope: "all" | "department" = "all"): BankStore {
  const inScope = (personId: string) =>
    scope === "all" || personId === BEATRIZ_ID || personId === DIEGO_ID;
  const members = buildMembers().filter((row) => inScope(row.personId));
  const entries = [...buildPendingEntries(), ...buildReviewedEntries()].filter((entry) =>
    inScope(entry.personId),
  );
  const memberSummaries = new Map(
    members.map((row) => [
      row.personId,
      row.personId === BEATRIZ_ID ? buildBeatrizSummary() : summaryFromMember(row),
    ]),
  );
  const history = new Map(entries.map((entry) => [entry.id, [buildCreatedEvent(entry)]]));

  return {
    summary: scope === "all" ? buildOverviewSummary() : buildTecnologiaSummary(),
    members,
    memberSummaries,
    entries,
    history,
    directory: buildMembers().flatMap((row, index) =>
      row.member === null ? [] : [buildDirectoryMember(row.member, index)],
    ),
    profileDepartment: scope === "all" ? null : TECNOLOGIA,
  };
}

/** A row of `GET /members` for `member`: an active member with access and an approved registration. */
export function buildDirectoryMember(
  member: MemberRefDto,
  index = 0,
  overrides: Partial<MemberListItemResponseDto> = {},
): MemberListItemResponseDto {
  return {
    id: member.id,
    name: member.name,
    ra: `2024${String(index + 1).padStart(5, "0")}`,
    role: Role.member,
    department: member.department,
    mainFunction: null,
    joinedAt: "2024-03-01",
    exitDate: null,
    exitReason: null,
    status: MemberStatus.active,
    accessEnabled: true,
    registrationStatus: MemberRegistrationStatus.approved,
    ...overrides,
  };
}

/**
 * `store` with `note` already written on `category` of the member, as if the coordination had
 * written it before the screen opened. The fixtures the tests share keep `note: null`, so a test that
 * needs an observation asks for it here.
 */
export function withNote(
  store: BankStore,
  personId: string,
  category: HourEntryCategory,
  note: string,
): BankStore {
  const summary = store.memberSummaries.get(personId);
  if (summary === undefined) throw new Error(`The store has no summary of the member ${personId}`);

  store.memberSummaries.set(personId, {
    ...summary,
    byCategory: summary.byCategory.map((total) =>
      total.category === category ? { ...total, note } : total,
    ),
  });
  return store;
}

/**
 * `store` with the entries of Beatriz that the coordination already reviewed in March
 * (`buildMemberStatementEntries`: approved, adjusted, rejected, an hour of the attendance and one
 * linked to a cancelled lesson), each with the history it would have: created, and the review that
 * left it as it is. They are not in `createBankStore`, which its totals and its lists are worked out
 * from; a test of the statement of the member asks for them here.
 */
export function withMemberStatement(store: BankStore): BankStore {
  for (const entry of buildMemberStatementEntries()) {
    store.entries.push(entry);
    store.history.set(entry.id, reviewedHistoryOf(entry));
  }
  return store;
}

function reviewedHistoryOf(entry: MemberHourEntryResponseDto): HourEntryEventResponseDto[] {
  const created = { ...buildCreatedEvent(entry), id: nextEventId(entry.id, 0) };
  // An hour of the attendance is born approved: nobody reviewed it.
  if (entry.origin === HourEntryOrigin.attendance) {
    return [{ ...created, toStatus: HourEntryStatus.approved }];
  }
  if (entry.status === HourEntryStatus.pending) return [created];
  return [
    created,
    {
      id: nextEventId(entry.id, 1),
      hourEntryId: entry.id,
      type: EVENT_OF[entry.status],
      actor: { id: ANA_ID, name: "Ana Paula Torres" },
      createdAt: entry.reviewedAt ?? REVISED_AT,
      fromMinutes: entry.declaredMinutes,
      toMinutes: entry.validatedMinutes,
      fromStatus: HourEntryStatus.pending,
      toStatus: entry.status,
      note: entry.reviewNote,
    },
  ];
}

/** An error of the API, in the shape of the contract. */
export function apiError(
  statusCode: number,
  error: string,
  details: ApiFieldErrorDto[] = [],
): Response {
  return HttpResponse.json({ statusCode, message: error, error, details }, { status: statusCode });
}

/** When the coordination writes an observation, on the day the suite freezes. */
const NOTE_UPDATED_AT = "2026-03-16T15:00:00.000Z";

const REVIEWED_AT = {
  [HourEntryStatus.approved]: "2026-03-16T13:00:00.000Z",
  [HourEntryStatus.adjusted]: "2026-03-16T13:15:00.000Z",
  [HourEntryStatus.rejected]: "2026-03-16T13:30:00.000Z",
} as const;

type ReviewedStatus = keyof typeof REVIEWED_AT;

/** When the coordination revises the validated hours of an entry, on the day the suite freezes. */
const REVISED_AT = "2026-03-16T16:00:00.000Z";

const EVENT_OF = {
  [HourEntryStatus.approved]: HourEntryEventType.approved,
  [HourEntryStatus.adjusted]: HourEntryEventType.adjusted,
  [HourEntryStatus.rejected]: HourEntryEventType.rejected,
} as const;

/** The id of the next event of the history of an entry: the entry's id with `e01`, `e02`… at its end. */
function nextEventId(entryId: string, eventsSoFar: number): string {
  return `${entryId.slice(0, -3)}e${String(eventsSoFar + 1).padStart(2, "0")}`;
}

function moveInSummary(
  summary: HoursSummaryResponseDto,
  entry: MemberHourEntryResponseDto,
  status: ReviewedStatus,
  validatedMinutes: number,
): void {
  summary.bankMinutes += validatedMinutes;
  for (const total of summary.byStatus) {
    if (total.status === HourEntryStatus.pending) {
      total.entries -= 1;
      total.declaredMinutes -= entry.declaredMinutes;
    }
    if (total.status === status) {
      total.entries += 1;
      total.declaredMinutes += entry.declaredMinutes;
      total.validatedMinutes += validatedMinutes;
    }
  }
  for (const total of summary.byCategory) {
    if (total.category === entry.category) {
      total.pendingMinutes -= entry.declaredMinutes;
      total.bankMinutes += validatedMinutes;
    }
  }
}

/** What the API does on a review: the entry leaves the queue and its minutes move. */
export function applyReview(
  store: BankStore,
  entry: MemberHourEntryResponseDto,
  status: ReviewedStatus,
  validatedMinutes: number,
  note: string | null,
): MemberHourEntryResponseDto {
  const reviewed: MemberHourEntryResponseDto = {
    ...entry,
    status,
    validatedMinutes,
    reviewNote: note,
    reviewedAt: REVIEWED_AT[status],
    reviewedById: ANA_ID,
    updatedAt: REVIEWED_AT[status],
  };
  store.entries = store.entries.map((item) => (item.id === entry.id ? reviewed : item));

  moveInSummary(store.summary, entry, status, validatedMinutes);
  const memberSummary = store.memberSummaries.get(entry.personId);
  if (memberSummary !== undefined) moveInSummary(memberSummary, entry, status, validatedMinutes);

  store.members = store.members.map((row) =>
    row.personId === entry.personId
      ? {
          ...row,
          pendingEntries: row.pendingEntries - 1,
          pendingMinutes: row.pendingMinutes - entry.declaredMinutes,
          bankMinutes: row.bankMinutes + validatedMinutes,
        }
      : row,
  );

  const events = store.history.get(entry.id) ?? [];
  store.history.set(entry.id, [
    ...events,
    {
      id: nextEventId(entry.id, events.length),
      hourEntryId: entry.id,
      type: EVENT_OF[status],
      actor: { id: ANA_ID, name: "Ana Paula Torres" },
      createdAt: REVIEWED_AT[status],
      fromMinutes: entry.declaredMinutes,
      toMinutes: validatedMinutes,
      fromStatus: HourEntryStatus.pending,
      toStatus: status,
      note,
    },
  ]);

  return reviewed;
}

/**
 * Moves the minutes of a revised entry in `summary`: the entry leaves the status it had and joins the
 * new one, with its declared minutes, and the bank (and its category) gains or loses the difference
 * between the validated minutes it had and the new ones.
 */
function moveRevisionInSummary(
  summary: HoursSummaryResponseDto,
  before: MemberHourEntryResponseDto,
  after: MemberHourEntryResponseDto,
): void {
  const validatedBefore = before.validatedMinutes ?? 0;
  const validatedAfter = after.validatedMinutes ?? 0;

  summary.bankMinutes += validatedAfter - validatedBefore;
  for (const total of summary.byStatus) {
    if (total.status === before.status) {
      total.entries -= 1;
      total.declaredMinutes -= before.declaredMinutes;
      total.validatedMinutes -= validatedBefore;
    }
    if (total.status === after.status) {
      total.entries += 1;
      total.declaredMinutes += after.declaredMinutes;
      total.validatedMinutes += validatedAfter;
    }
  }
  for (const total of summary.byCategory) {
    if (total.category === before.category) total.bankMinutes += validatedAfter - validatedBefore;
  }
}

/**
 * What the API does when the coordination revises the validated hours of a reviewed entry: the
 * declared minutes never change; the validated ones become `validatedMinutes`, and the entry is
 * approved, with no note, when they equal the declared ones, and adjusted, with the justification as
 * its note, when they do not. The history gets one line, with the status and the minutes the entry
 * had before, and the justification also when the entry goes back to approved.
 */
export function applyRevision(
  store: BankStore,
  entry: MemberHourEntryResponseDto,
  validatedMinutes: number,
  justification: string,
): MemberHourEntryResponseDto {
  const status =
    validatedMinutes === entry.declaredMinutes
      ? HourEntryStatus.approved
      : HourEntryStatus.adjusted;
  const revised: MemberHourEntryResponseDto = {
    ...entry,
    status,
    validatedMinutes,
    reviewNote: status === HourEntryStatus.adjusted ? justification : null,
    reviewedAt: REVISED_AT,
    reviewedById: ANA_ID,
    updatedAt: REVISED_AT,
  };
  store.entries = store.entries.map((item) => (item.id === entry.id ? revised : item));

  moveRevisionInSummary(store.summary, entry, revised);
  const memberSummary = store.memberSummaries.get(entry.personId);
  if (memberSummary !== undefined) moveRevisionInSummary(memberSummary, entry, revised);

  store.members = store.members.map((row) =>
    row.personId === entry.personId
      ? { ...row, bankMinutes: row.bankMinutes + validatedMinutes - (entry.validatedMinutes ?? 0) }
      : row,
  );

  const events = store.history.get(entry.id) ?? [];
  store.history.set(entry.id, [
    ...events,
    {
      id: nextEventId(entry.id, events.length),
      hourEntryId: entry.id,
      type: EVENT_OF[status],
      actor: { id: ANA_ID, name: "Ana Paula Torres" },
      createdAt: REVISED_AT,
      fromMinutes: entry.validatedMinutes ?? 0,
      toMinutes: validatedMinutes,
      fromStatus: entry.status,
      toStatus: status,
      note: justification,
    },
  ]);

  return revised;
}

/** Adds a new pending entry to the pending status and to its category of `summary`. */
function addPendingToSummary(
  summary: HoursSummaryResponseDto,
  entry: MemberHourEntryResponseDto,
): void {
  for (const total of summary.byStatus) {
    if (total.status === HourEntryStatus.pending) {
      total.entries += 1;
      total.declaredMinutes += entry.declaredMinutes;
    }
  }
  for (const total of summary.byCategory) {
    if (total.category === entry.category) {
      total.entries += 1;
      total.declaredMinutes += entry.declaredMinutes;
      total.pendingMinutes += entry.declaredMinutes;
    }
  }
}

/**
 * What the API does when an entry is logged on behalf of a member: it joins the queue, and its
 * minutes go in as pending in the summary of everyone, in the summary of the member and in her row.
 */
function addPendingEntry(store: BankStore, entry: MemberHourEntryResponseDto): void {
  store.entries = [...store.entries, entry];
  addPendingToSummary(store.summary, entry);
  const memberSummary = store.memberSummaries.get(entry.personId);
  if (memberSummary !== undefined) addPendingToSummary(memberSummary, entry);

  store.members = store.members.map((row) =>
    row.personId === entry.personId
      ? {
          ...row,
          entries: row.entries + 1,
          declaredMinutes: row.declaredMinutes + entry.declaredMinutes,
          pendingEntries: row.pendingEntries + 1,
          pendingMinutes: row.pendingMinutes + entry.declaredMinutes,
        }
      : row,
  );
}

/** The entries of `store` in the period and the category of the request, of `personId` when given. */
function entriesInFilter(
  store: BankStore,
  url: URL,
  personId: string | null = null,
): MemberHourEntryResponseDto[] {
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  const category = url.searchParams.get("category");
  return store.entries.filter(
    (entry) =>
      (from === null || entry.date >= from) &&
      (to === null || entry.date <= to) &&
      (category === null || entry.category === category) &&
      (personId === null || entry.personId === personId),
  );
}

/**
 * The summary of `entries` as the API answers it: the four statuses and the seven categories, in the
 * order of the contract, with the observation `noteOf` gives each category.
 */
function summaryOfEntries(
  entries: MemberHourEntryResponseDto[],
  url: URL,
  noteOf: (category: HourEntryCategory) => string | null,
): HoursSummaryResponseDto {
  const validatedOf = (items: MemberHourEntryResponseDto[]) =>
    items.reduce((sum, entry) => sum + (entry.validatedMinutes ?? 0), 0);
  const declaredOf = (items: MemberHourEntryResponseDto[]) =>
    items.reduce((sum, entry) => sum + entry.declaredMinutes, 0);
  const pendingOfItems = (items: MemberHourEntryResponseDto[]) =>
    items.filter((entry) => entry.status === HourEntryStatus.pending);

  return {
    from: url.searchParams.get("from"),
    to: url.searchParams.get("to"),
    bankMinutes: validatedOf(entries),
    byStatus: Object.values(HourEntryStatus).map((status) => {
      const items = entries.filter((entry) => entry.status === status);
      return {
        status,
        entries: items.length,
        declaredMinutes: declaredOf(items),
        validatedMinutes: validatedOf(items),
      };
    }),
    byCategory: Object.values(HourEntryCategory).map((category) => {
      const items = entries.filter((entry) => entry.category === category);
      return {
        category,
        entries: items.length,
        declaredMinutes: declaredOf(items),
        bankMinutes: validatedOf(items),
        pendingMinutes: declaredOf(pendingOfItems(items)),
        note: noteOf(category),
      };
    }),
  };
}

/** The rows of "Horas por membro" of `entries`: one per person, with the totals of her entries. */
function membersOfEntries(
  store: BankStore,
  entries: MemberHourEntryResponseDto[],
): HoursMemberTotalDto[] {
  return [...new Set(entries.map((entry) => entry.personId))].map((personId) => {
    const own = entries.filter((entry) => entry.personId === personId);
    const pending = own.filter((entry) => entry.status === HourEntryStatus.pending);
    const pendingMinutes = pending.reduce((sum, entry) => sum + entry.declaredMinutes, 0);
    return {
      personId,
      member: store.members.find((row) => row.personId === personId)?.member ?? null,
      entries: own.length,
      declaredMinutes: own.reduce((sum, entry) => sum + entry.declaredMinutes, 0),
      bankMinutes: own.reduce((sum, entry) => sum + (entry.validatedMinutes ?? 0), 0),
      pendingEntries: pending.length,
      pendingMinutes,
    };
  });
}

function sortMembers(members: HoursMemberTotalDto[]): HoursMemberTotalDto[] {
  return [...members].sort(
    (a, b) =>
      b.pendingMinutes - a.pendingMinutes ||
      b.declaredMinutes - a.declaredMinutes ||
      a.personId.localeCompare(b.personId),
  );
}

function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase();
}

function paginate<T>(items: T[], url: URL): { page: number; limit: number; data: T[] } {
  const page = Number(url.searchParams.get("page") ?? 1);
  const limit = Number(url.searchParams.get("limit") ?? 20);
  return { page, limit, data: items.slice((page - 1) * limit, page * limit) };
}

function pendingOf(store: BankStore, id: string): MemberHourEntryResponseDto | undefined {
  return store.entries.find((entry) => entry.id === id && entry.status === HourEntryStatus.pending);
}

/** The handlers of every route of the screens, over `store`; `spies` keeps what was asked. */
export function bankHandlers(store: BankStore, spies: BankSpies = createBankSpies()) {
  async function record(request: Request): Promise<URL> {
    const url = new URL(request.url);
    const body = request.method === "GET" ? undefined : await request.clone().json();
    spies.requests.push({ method: request.method, url, body });
    return url;
  }

  return [
    http.get("*/hours/overview", async ({ request }) => {
      const url = await record(request);
      const search = url.searchParams.get("search");
      const isFiltered = url.searchParams.has("category");
      const entries = isFiltered ? entriesInFilter(store, url) : [];
      const rows = isFiltered ? membersOfEntries(store, entries) : store.members;
      const members = sortMembers(rows).filter(
        (row) => search === null || normalize(row.member?.name ?? "").includes(normalize(search)),
      );
      return HttpResponse.json({
        summary: isFiltered ? summaryOfEntries(entries, url, () => null) : store.summary,
        members: { ...paginate(members, url), total: members.length },
      });
    }),

    http.get("*/members/:id/hours", async ({ request, params }) => {
      const url = await record(request);
      if (spies.memberGate !== null) await spies.memberGate;
      const personId = String(params.id);
      const summary = store.memberSummaries.get(personId);
      const row = store.members.find((item) => item.personId === personId);
      if (summary === undefined || row === undefined || row.member === null) {
        return apiError(404, "MEMBER_NOT_FOUND");
      }
      // Every status, inside the period and the category asked, the newest day first.
      const entries = entriesInFilter(store, url, personId).sort((a, b) =>
        b.date.localeCompare(a.date),
      );
      if (url.searchParams.has("category")) {
        const noteOf = (category: HourEntryCategory) =>
          summary.byCategory.find((total) => total.category === category)?.note ?? null;
        return HttpResponse.json({
          member: row.member,
          summary: summaryOfEntries(entries, url, noteOf),
          planningCapMinutes: MEMBER_PLANNING_CAP_MINUTES,
          entries: { ...paginate(entries, url), total: entries.length },
        });
      }
      return HttpResponse.json({
        member: row.member,
        summary,
        planningCapMinutes: MEMBER_PLANNING_CAP_MINUTES,
        entries: { ...paginate(entries, url), total: entries.length },
      });
    }),

    http.post("*/members/:id/hour-entries", async ({ request, params }) => {
      await record(request);
      const personId = String(params.id);
      const row = store.members.find((item) => item.personId === personId);
      if (row === undefined || row.member === null) return apiError(404, "MEMBER_NOT_FOUND");

      const body = LogHoursForMemberBody.parse(await request.json());
      const entry = buildEntry({
        id: LOGGED_ENTRY_ID,
        personId,
        member: row.member,
        date: body.date,
        activity: body.activity,
        category: body.category,
        declaredMinutes: body.declaredMinutes,
        notes: body.notes ?? null,
        origin: HourEntryOrigin.on_behalf,
        createdAt: "2026-03-16T15:00:00.000Z",
      });
      addPendingEntry(store, entry);
      const { member: _member, ...response } = entry;
      return HttpResponse.json(response, { status: 201 });
    }),

    http.put("*/members/:id/hours/notes", async ({ request, params }) => {
      await record(request);
      const personId = String(params.id);
      const summary = store.memberSummaries.get(personId);
      if (summary === undefined) return apiError(404, "MEMBER_NOT_FOUND");

      const body = (await request.json()) as SetHourCategoryNoteDto;
      const text = body.note?.trim() ?? "";
      if (text.length > setNoteBodyNoteMax) {
        return apiError(400, "VALIDATION_FAILED", [{ field: "note", message: "too long" }]);
      }
      const note = text === "" ? null : text;
      for (const total of summary.byCategory) {
        if (total.category === body.category) total.note = note;
      }

      const saved: HourCategoryNoteResponseDto = {
        personId,
        category: body.category,
        note,
        updatedById: ANA_ID,
        updatedAt: NOTE_UPDATED_AT,
      };
      return HttpResponse.json(saved);
    }),

    http.get("*/hour-entries", async ({ request }) => {
      const url = await record(request);
      if (spies.queueGate !== null) await spies.queueGate;
      const status = url.searchParams.get("status") ?? HourEntryStatus.pending;
      const entries = entriesInFilter(store, url, url.searchParams.get("personId"))
        .filter((entry) => entry.status === status)
        .sort((a, b) => a.date.localeCompare(b.date));
      return HttpResponse.json({ ...paginate(entries, url), total: entries.length });
    }),

    http.patch("*/hour-entries/validate", async ({ request }) => {
      await record(request);
      const { ids } = (await request.json()) as ValidateHourEntriesDto;
      const missing = ids.findIndex((entryId) => !store.entries.some((e) => e.id === entryId));
      if (missing !== -1) {
        return apiError(400, "HOUR_ENTRY_NOT_FOUND", [
          { field: `ids.${missing}`, message: "not found" },
        ]);
      }
      const notPending = ids.findIndex((entryId) => pendingOf(store, entryId) === undefined);
      if (notPending !== -1) {
        return apiError(409, "ENTRY_NOT_PENDING", [
          { field: `ids.${notPending}`, message: "not pending" },
        ]);
      }
      const entries = ids.flatMap((entryId) => pendingOf(store, entryId) ?? []);
      if (entries.some((entry) => entry.personId === ANA_ID)) {
        return apiError(409, "SELF_REVIEW_NOT_ALLOWED");
      }
      const reviewed = entries.map((entry) =>
        applyReview(store, entry, HourEntryStatus.approved, entry.declaredMinutes, null),
      );
      return HttpResponse.json(reviewed.map(({ member: _member, ...rest }) => rest));
    }),

    http.patch("*/hour-entries/:id/adjust", async ({ request, params }) => {
      await record(request);
      const body = (await request.json()) as AdjustHourEntryDto;
      const entry = pendingOf(store, String(params.id));
      if (entry === undefined) return apiError(409, "ENTRY_NOT_PENDING");
      if (body.validatedMinutes === entry.declaredMinutes) {
        return apiError(400, "ADJUSTED_MINUTES_UNCHANGED");
      }
      const reviewed = applyReview(
        store,
        entry,
        HourEntryStatus.adjusted,
        body.validatedMinutes,
        body.justification,
      );
      const { member: _member, ...response } = reviewed;
      return HttpResponse.json(response);
    }),

    http.patch("*/hour-entries/:id/reject", async ({ request, params }) => {
      await record(request);
      const body = (await request.json()) as RejectHourEntryDto;
      const entry = pendingOf(store, String(params.id));
      if (entry === undefined) return apiError(409, "ENTRY_NOT_PENDING");
      const reviewed = applyReview(store, entry, HourEntryStatus.rejected, 0, body.reason);
      const { member: _member, ...response } = reviewed;
      return HttpResponse.json(response);
    }),

    http.patch("*/hour-entries/:id/revise", async ({ request, params }) => {
      await record(request);
      const body = (await request.json()) as ReviseHourEntryDto;
      const entry = store.entries.find((item) => item.id === String(params.id));
      if (entry === undefined) return apiError(404, "HOUR_ENTRY_NOT_FOUND");
      if (entry.personId === ANA_ID) return apiError(409, "SELF_REVIEW_NOT_ALLOWED");
      if (entry.status === HourEntryStatus.pending) return apiError(409, "ENTRY_NOT_REVIEWED");
      if (body.validatedMinutes === entry.validatedMinutes) {
        return apiError(400, "VALIDATED_MINUTES_UNCHANGED", [
          { field: "validatedMinutes", message: "must differ from the current validated minutes" },
        ]);
      }
      const revised = applyRevision(store, entry, body.validatedMinutes, body.justification);
      const { member: _member, ...response } = revised;
      return HttpResponse.json(response);
    }),

    http.get("*/hour-entries/:id/history", async ({ request, params }) => {
      await record(request);
      const events = store.history.get(String(params.id));
      if (events === undefined) return apiError(404, "HOUR_ENTRY_NOT_FOUND");
      return HttpResponse.json(events);
    }),

    http.get("*/hours/export", async ({ request }) => {
      const url = await record(request);
      const from = url.searchParams.get("from");
      const to = url.searchParams.get("to");
      return new HttpResponse(
        `﻿data;membro;atividade;horas\r\n2026-03-05;Beatriz Nunes;Planejamento;4h\r\n`,
        {
          status: 200,
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="planilha_de_horas_membros_${from}_${to}.csv"`,
          },
        },
      );
    }),
  ];
}

/**
 * `GET /members` (the search of "Buscar membro") and `GET /members/me` (the department of a
 * director), over `store`. They are apart from `bankHandlers` because the screens of other modules
 * that mount the hours with it answer these routes with their own handlers.
 */
export function bankMemberHandlers(store: BankStore, spies: BankSpies = createBankSpies()) {
  async function record(request: Request): Promise<URL> {
    const url = new URL(request.url);
    spies.requests.push({ method: request.method, url, body: undefined });
    return url;
  }

  return [
    http.get("*/members", async ({ request }) => {
      const url = await record(request);
      const search = url.searchParams.get("search");
      const departmentId = url.searchParams.get("departmentId");
      const registrationStatus = url.searchParams.get("registrationStatus");
      const found = store.directory.filter(
        (row) =>
          (search === null ||
            normalize(row.name).includes(normalize(search)) ||
            (row.ra ?? "").includes(search)) &&
          (departmentId === null || row.department?.id === departmentId) &&
          (registrationStatus === null || row.registrationStatus === registrationStatus),
      );
      return HttpResponse.json({ ...paginate(found, url), total: found.length });
    }),

    http.get("*/members/me", async ({ request }) => {
      await record(request);
      return HttpResponse.json(buildMyProfile({ department: store.profileDepartment }));
    }),
  ];
}

/** The requests of one method and path, in order; `path` is the end of the path ("/hours/overview"). */
export function requestsTo(spies: BankSpies, method: string, path: string): BankRequest[] {
  return spies.requests.filter(
    (request) => request.method === method && request.url.pathname.endsWith(path),
  );
}

/** The requests of the queue itself, without the probes of the Período (which ask a `status`). */
export function queueRequests(spies: BankSpies): BankRequest[] {
  return requestsTo(spies, "GET", "/hour-entries").filter(
    (request) => !request.url.searchParams.has("status"),
  );
}
