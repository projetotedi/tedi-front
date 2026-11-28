import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  AssignmentRole,
  AssignmentSource,
  AssignmentStatus,
  LessonStatus,
  type MeResponseDto,
} from "@api/generated/model";
import {
  buildMemberAssignment,
  listMemberAssignmentsHandler,
} from "@modules/assignments/__tests__/handlers";
import { memberAttendanceHistoryHandler } from "@modules/attendance/__tests__/handlers";
import { buildMeUser, meHandler } from "@modules/auth/__tests__/handlers";
import { renderRoutes, server, setupAuthTestServer } from "@modules/auth/__tests__/test-utils";
import {
  ANA_ID,
  createHoursStore,
  linkOptionsHandlers,
  memberHoursHandler,
  myHourEntriesHandler,
  myHoursSummaryHandler,
  type MemberHoursCall,
} from "@modules/hours/__tests__/entries-handlers";
import { hoursRoutes } from "@modules/hours";
import { createPeopleRoutes } from "@modules/people";
import {
  buildMemberDetail,
  getMemberHandler,
  MEMBER_ID,
  MEMBER_NAME,
  myProfileHandler,
} from "@modules/people/__tests__/handlers";
import { Role } from "@shared/lib/role";

import { peopleRouteSlots } from "../people-slots";

setupAuthTestServer();

const routes = createPeopleRoutes(peopleRouteSlots);

/** "Meu perfil" with the real slots, the registration and the hours of the API. */
async function renderProfile() {
  server.use(
    meHandler(),
    myProfileHandler(),
    myHoursSummaryHandler(),
    myHourEntriesHandler(),
    ...linkOptionsHandlers(),
  );
  await renderRoutes(routes, { route: "/profile" });
  await screen.findByText("Ana Torres", { selector: "p" });
}

describe("the slots of My profile, filled by the app", () => {
  it("puts + Lançar horas of the hours module after Editar meus dados in the header of My profile", async () => {
    await renderProfile();

    const editData = screen.getByRole("button", { name: "Editar meus dados" });
    const logHours = screen.getByRole("button", { name: "Lançar horas" });
    expect(logHours).toBeEnabled();
    expect(logHours).toHaveTextContent("+ Lançar horas");
    expect(logHours.parentElement).toBe(editData.parentElement);
    expect(
      editData.compareDocumentPosition(logHours) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("shows the hours summary and the two hours cards of the hours module with the data of the API", async () => {
    await renderProfile();

    const summary = screen.getByRole("region", { name: "Resumo de horas" });
    expect(await within(summary).findByText("58h")).toBeInTheDocument();
    const entries = await screen.findByRole("table", { name: "Meus lançamentos" });
    expect(within(entries).getByText("Reunião de coordenação")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Horas por categoria" })).toBeInTheDocument();
    expect(await screen.findByRole("table", { name: "Horas por categoria" })).toBeInTheDocument();
    expect(
      screen.queryByText("O banco de horas chega com o módulo de horas."),
    ).not.toBeInTheDocument();
  });

  it("opens Lançar horas from the header", async () => {
    const user = userEvent.setup();
    await renderProfile();

    await user.click(screen.getByRole("button", { name: "Lançar horas" }));

    expect(await screen.findByRole("dialog", { name: "Lançar horas" })).toBeInTheDocument();
  });
});

const MEMBER_ROUTE = `/members/${MEMBER_ID}`;
const ATTENDANCE_FORBIDDEN = "Você só vê a presença de membros do seu departamento.";

/** The three allocations of the Figma, in its order. */
const FIGMA_ASSIGNMENTS = [
  buildMemberAssignment({
    id: "01952ef7-0000-7000-8000-0000000001a1",
    lesson: {
      id: "01952ef7-0000-7000-8000-0000000001f1",
      title: "Conhecendo o computador",
      date: "2026-03-03",
      startTime: "14:00",
      endTime: "15:30",
      status: LessonStatus.done,
    },
  }),
  buildMemberAssignment({
    id: "01952ef7-0000-7000-8000-0000000001a2",
    lesson: {
      id: "01952ef7-0000-7000-8000-0000000001f2",
      title: "Teclado, mouse e janelas",
      date: "2026-03-10",
      startTime: "14:00",
      endTime: "15:30",
      status: LessonStatus.done,
    },
  }),
  buildMemberAssignment({
    id: "01952ef7-0000-7000-8000-0000000001a3",
    lesson: {
      id: "01952ef7-0000-7000-8000-0000000001f3",
      title: "Senhas e privacidade",
      date: "2026-03-24",
      startTime: "09:00",
      endTime: "10:30",
      status: LessonStatus.planned,
    },
    role: AssignmentRole.monitor,
    status: AssignmentStatus.pending,
    source: AssignmentSource.application,
  }),
];

const coordinator = () => buildMeUser({ role: Role.coordinator });
const director = () => buildMeUser({ role: Role.director });

interface RenderMemberOptions {
  user?: MeResponseDto;
  /** Handlers that answer before the ones of the Figma (an error, a held answer, a spy). */
  handlers?: Parameters<typeof server.use>;
}

/** The sheet of Beatriz with the real slots and the data of the Figma. */
async function renderMember({ user = coordinator(), handlers = [] }: RenderMemberOptions = {}) {
  server.use(
    ...handlers,
    meHandler({ user }),
    getMemberHandler(),
    listMemberAssignmentsHandler({ response: FIGMA_ASSIGNMENTS }),
    memberHoursHandler(),
    memberAttendanceHistoryHandler(),
  );
  const view = await renderRoutes(routes, { route: MEMBER_ROUTE });
  await screen.findByRole("heading", { level: 2, name: MEMBER_NAME });
  return view;
}

function card(title: string): HTMLElement {
  const root = screen.getByRole("heading", { name: title }).closest("[data-slot='card']");
  if (!(root instanceof HTMLElement)) throw new Error(`No card titled "${title}"`);
  return root;
}

/** Each label of the card `title` with the text of its value. */
function fieldsOf(title: string): [string | null, string | null | undefined][] {
  return within(card(title))
    .getAllByRole("term")
    .map((term) => [term.textContent, term.nextElementSibling?.textContent]);
}

const headerTags = (name = MEMBER_NAME) =>
  within(card(name))
    .getAllByRole("listitem")
    .map((tag) => tag.textContent);

/** The text of the cells of each body row of the table `name`, by the header of the column. */
function rowsOf(name: string): Record<string, string>[] {
  const table = screen.getByRole("table", { name });
  const headers = within(table)
    .getAllByRole("columnheader")
    .map((header) => header.textContent ?? "");
  return within(table)
    .getAllByRole("row")
    .slice(1)
    .map((row) =>
      Object.fromEntries(
        within(row)
          .getAllByRole("cell")
          .map((cell, index) => [headers[index], cell.textContent ?? ""]),
      ),
    );
}

/** Waits until every block of other modules shows its data. */
async function blocksLoaded() {
  await screen.findByText(/aprovadas$/);
  await screen.findByRole("table", { name: "Alocações do membro em aulas" });
  await screen.findByRole("table", { name: "Lançamentos de horas" });
  await screen.findByText("Planejamento no mês");
  await screen.findByRole("list", { name: "Aulas com presença registrada" });
}

/** The requests the screen makes, with the query, without the one of the session. */
function trackRequests() {
  const requests: string[] = [];
  server.events.on("request:start", ({ request }) => {
    const url = new URL(request.url);
    requests.push(`${request.method} ${url.pathname}${url.search}`);
  });
  return () => requests.filter((request) => !request.includes("/auth/me"));
}

describe("the slots of the sheet of a member, filled by the app", () => {
  afterEach(() => {
    server.events.removeAllListeners("request:start");
    vi.useRealTimers();
  });

  it.each([
    ["coordinator", coordinator],
    ["director", director],
  ])(
    "shows the four blocks with the data of the API, none of them em breve, for the %s",
    async (_label, user) => {
      await renderMember({ user: user() });
      await blocksLoaded();

      expect(headerTags()).toEqual([
        "Membro",
        "Ativa",
        "RA 202400003",
        "Tecnologia",
        "42h30 aprovadas",
      ]);

      const assignments = screen.getByRole("table", { name: "Alocações do membro em aulas" });
      expect(within(assignments).getByText("Senhas e privacidade")).toBeInTheDocument();
      expect(within(assignments).getByText("Inscrita")).toBeInTheDocument();

      expect(rowsOf("Lançamentos de horas").map((row) => [row.Data, row.Origem])).toEqual([
        ["10/03", "Automático"],
        ["08/03", "Manual"],
        ["03/03", "Automático"],
      ]);

      await waitFor(() => expect(within(card("Banco de horas")).getByText("4h30")).toBeVisible());
      expect(fieldsOf("Banco de horas")).toEqual([
        ["Horas validadas", "42h30"],
        ["Pendentes", "1h30"],
        ["Planejamento no mês", "4h30"],
      ]);

      expect(fieldsOf("Presença")).toEqual([["Presenças", "9"]]);

      expect(screen.queryByText(/em breve/i)).not.toBeInTheDocument();
    },
  );

  it("asks each read once, after the member: the assignments, the hours with no period, the hours of the month and the attendance", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 2, 16, 12));
    const requests = trackRequests();
    const onHours = vi.fn<(call: MemberHoursCall) => void>();
    await renderMember({ handlers: [memberHoursHandler({ onCall: onHours })] });
    await blocksLoaded();
    await screen.findByText("4h30");

    const sent = requests();
    expect(sent[0]).toBe(`GET /members/${MEMBER_ID}`);
    expect(sent.slice(1).sort()).toEqual([
      `GET /members/${MEMBER_ID}/assignments`,
      `GET /members/${MEMBER_ID}/attendance`,
      `GET /members/${MEMBER_ID}/hours?from=2026-03-01&to=2026-03-31&page=1&limit=1`,
      `GET /members/${MEMBER_ID}/hours?limit=5`,
    ]);
    expect(onHours).toHaveBeenCalledTimes(2);
    expect(onHours).toHaveBeenCalledWith({
      id: MEMBER_ID,
      from: null,
      to: null,
      page: null,
      limit: "5",
    });
  });

  it("shows the allocations and the attendance but no hours, no tag and no request of hours to a profile without hours.viewOthers", async () => {
    const user = coordinator();
    const onHours = vi.fn();
    await renderMember({
      user: { ...user, permissions: { ...user.permissions, "hours.viewOthers": "none" } },
      handlers: [memberHoursHandler({ onCall: onHours })],
    });

    expect(
      await screen.findByRole("table", { name: "Alocações do membro em aulas" }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("list", { name: "Aulas com presença registrada" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Lançamentos de horas" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Banco de horas" })).not.toBeInTheDocument();
    expect(headerTags()).toEqual(["Membro", "Ativa", "RA 202400003", "Tecnologia"]);
    expect(onHours).not.toHaveBeenCalled();
  });

  it("keeps the other blocks when the attendance fails, and says it only in Presença", async () => {
    await renderMember({
      handlers: [
        memberAttendanceHistoryHandler({
          error: { statusCode: 500, error: "INTERNAL_SERVER_ERROR" },
        }),
      ],
    });

    const alert = await screen.findByRole("alert");
    expect(card("Presença")).toContainElement(alert);
    expect(alert).toHaveTextContent("Não foi possível carregar as presenças.");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(await screen.findByRole("table", { name: "Lançamentos de horas" })).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Alocações do membro em aulas" })).toBeInTheDocument();
    expect(await screen.findByText("4h30")).toBeInTheDocument();
    expect(card("Banco de horas")).toContainElement(screen.getByText("4h30"));
    expect(screen.getByText("42h30 aprovadas")).toBeInTheDocument();
  });

  it("tells a 403 FORBIDDEN_SCOPE of one block in words, in that block only, for the director", async () => {
    await renderMember({
      user: director(),
      handlers: [
        memberAttendanceHistoryHandler({ error: { statusCode: 403, error: "FORBIDDEN_SCOPE" } }),
      ],
    });

    expect(card("Presença")).toContainElement(await screen.findByText(ATTENDANCE_FORBIDDEN));
    expect(screen.getAllByText(/só vê/)).toHaveLength(1);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(await screen.findByRole("table", { name: "Lançamentos de horas" })).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Alocações do membro em aulas" })).toBeInTheDocument();
    expect(card("Banco de horas")).toContainElement(await screen.findByText("4h30"));
    // The page itself is the sheet, not the page of no access.
    expect(screen.queryByText(/Você não tem acesso/)).not.toBeInTheDocument();
  });

  it("shows on the sheet of a coordinator the same numbers as on her My profile", async () => {
    const ana = buildMeUser({ id: ANA_ID, name: "Ana Paula Torres", role: Role.coordinator });
    const store = createHoursStore();
    server.use(
      meHandler({ user: ana }),
      myProfileHandler(),
      ...store.handlers,
      ...linkOptionsHandlers(),
    );
    const profile = await renderRoutes(routes, { route: "/profile" });
    const tiles = await screen.findByRole("region", { name: "Resumo de horas" });
    await within(tiles).findByText("48h");
    const tile = (label: string) =>
      within(tiles).getByText(label).closest("li")?.lastElementChild?.textContent;
    const validated = tile("Horas validadas");
    const pending = tile("Pendentes de validação");
    await screen.findByRole("table", { name: "Horas por categoria" });
    const planning = rowsOf("Horas por categoria").find(
      (row) => row.Categoria === "Planejamento",
    )?.Horas;
    await screen.findByRole("table", { name: "Meus lançamentos" });
    const mine = rowsOf("Meus lançamentos").map((row) => [
      row.Data,
      row.Categoria,
      row.Declarado,
      row.Validado,
      row.Status,
    ]);
    profile.unmount();

    // `getMemberHandler` answers `*/members/:id`, which would take `/members/me` too: it is only
    // registered once the profile is gone.
    server.use(
      getMemberHandler({ member: buildMemberDetail({ id: ANA_ID, name: "Ana Paula Torres" }) }),
      listMemberAssignmentsHandler({ response: [] }),
      memberAttendanceHistoryHandler(),
    );
    await renderRoutes(routes, { route: `/members/${ANA_ID}` });
    await screen.findByRole("heading", { level: 2, name: "Ana Paula Torres" });
    await screen.findByText("Planejamento no mês");
    await waitFor(() =>
      expect(fieldsOf("Banco de horas").every(([, value]) => /\dh/.test(value ?? ""))).toBe(true),
    );

    expect(validated).toBe("48h");
    expect(fieldsOf("Banco de horas")).toEqual([
      ["Horas validadas", validated],
      ["Pendentes", pending],
      ["Planejamento no mês", planning],
    ]);
    expect(await screen.findByText(`${validated} aprovadas`)).toBeInTheDocument();
    await screen.findByRole("table", { name: "Lançamentos de horas" });
    expect(
      rowsOf("Lançamentos de horas").map((row) => [
        row.Data,
        row.Categoria,
        row.Declarado,
        row.Validado,
        row.Status,
      ]),
    ).toEqual(mine);
  });

  it("Ver extrato › opens Banco de horas on the view of the member", async () => {
    const user = userEvent.setup();
    // The routes of the app for these two screens: the sheet, of `people`, and Banco de horas, of `hours`.
    const routesWithBank = [...routes, ...hoursRoutes];
    server.use(
      meHandler({ user: coordinator() }),
      getMemberHandler(),
      listMemberAssignmentsHandler({ response: FIGMA_ASSIGNMENTS }),
      memberHoursHandler(),
      memberAttendanceHistoryHandler(),
      // The queue of pending entries and the probes of the Período of Banco de horas: none.
      http.get("*/hour-entries", () =>
        HttpResponse.json({ data: [], page: 1, limit: 20, total: 0 }),
      ),
    );
    const { router } = await renderRoutes(routesWithBank, { route: MEMBER_ROUTE });
    const link = await screen.findByRole("link", { name: "Ver extrato" });
    expect(link).toHaveAttribute("href", `/hours?member=${MEMBER_ID}`);

    await user.click(link);

    expect(router.state.location.pathname).toBe("/hours");
    expect(new URLSearchParams(router.state.location.search).get("member")).toBe(MEMBER_ID);
    const view = await screen.findByRole("group", { name: "Visão" });
    expect(await within(view).findByText("Beatriz Nunes Carvalho")).toBeInTheDocument();
    expect(await screen.findByText("Horas por categoria do membro")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2, name: MEMBER_NAME })).not.toBeInTheDocument();
  });
});
