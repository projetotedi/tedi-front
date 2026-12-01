import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { http } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getGetMemberHoursQueryKey } from "@api/generated/hours/hours";
import type { HoursMemberTotalDto, MemberRefDto } from "@api/generated/model";

import {
  BEATRIZ_ID,
  buildBeatrizSummary,
  coordinator,
  DIEGO_ID,
  director,
  ENTRY_0503_ID,
  ENTRY_1203_ID,
  RAFAEL_ID,
  TECNOLOGIA,
} from "./bank-fixtures";
import {
  apiError,
  buildDirectoryMember,
  createBankSpies,
  createBankStore,
  queueRequests,
  requestsTo,
  withMemberStatement,
  withNote,
  type BankStore,
} from "./bank-handlers";
import {
  createDeferred,
  renderBankRoutes,
  server,
  setupBankTestServer,
  type BankRenderOptions,
} from "./bank-test-utils";
import { linkOptionsHandlers } from "./entries-handlers";

setupBankTestServer();

const MARCH = "/hours?period=2026-03";
const BEATRIZ_VIEW = `/hours?period=2026-03&member=${BEATRIZ_ID}`;

function searchOf(location: { search: string }) {
  return new URLSearchParams(location.search);
}

function viewGroup() {
  return screen.getByRole("group", { name: "Visão" });
}

function searchField() {
  return screen.getByRole("combobox", { name: "Buscar membro" });
}

/**
 * The button of the field, which opens the list with or without a text. React Aria gives it the
 * `aria-label` "Show suggestions" (in the language of the browser) and, while the list is open,
 * hides it with the rest of the page, so then it has no accessible name, though a click still
 * reaches it: it is found by that attribute.
 */
function searchButton(): HTMLElement {
  const button = screen
    .getAllByRole("button", { hidden: true })
    .find((candidate) => /suggestions|sugest/i.test(candidate.getAttribute("aria-label") ?? ""));
  if (button === undefined) throw new Error("The button of Buscar membro is not on the screen.");
  return button;
}

/** What the live regions of the page say: the search says what it found in one of them. */
function announcements(): string[] {
  return screen.getAllByRole("status").map((region) => region.textContent ?? "");
}

/** The name of each option of the list: its label, without the line of the RA and the department. */
function optionNames(): string[] {
  return screen
    .getAllByRole("option")
    .map(
      (option) =>
        document.getElementById(option.getAttribute("aria-labelledby") ?? "")?.textContent ?? "",
    );
}

function categoriesTable() {
  return screen.findByRole("table", { name: /^Horas do membro por categoria/ });
}

function renderHoursPage(options: BankRenderOptions = {}) {
  return renderBankRoutes({ route: MARCH, ...options });
}

function membersTable() {
  return screen.findByRole("table", { name: /^Horas por membro/ });
}

/** The text of each cell of the body rows. */
function bodyRows(table: HTMLElement): string[][] {
  return within(table)
    .getAllByRole("row")
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole("cell")
        .map((cell) => cell.textContent ?? ""),
    );
}

/** Members 13 to 25, with no pending hours: enough for a second page of twenty. */
function extraMembers(): HoursMemberTotalDto[] {
  return Array.from({ length: 13 }, (_, index) => {
    const personId = `0197a000-0000-7000-8000-0000000c00${String(index).padStart(2, "0")}`;
    return {
      personId,
      member: { id: personId, name: `Membro ${index + 13}`, department: null },
      entries: 1,
      declaredMinutes: 60,
      bankMinutes: 60,
      pendingEntries: 0,
      pendingMinutes: 0,
    };
  });
}

describe("HoursPage", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the filters: Buscar membro, Período with Março/2026, Visão with Todos pressed, and Exportar relatório", async () => {
    await renderHoursPage();

    expect(searchField()).toHaveAttribute("placeholder", "Buscar membro por nome…");
    expect(screen.getByRole("button", { name: /Período/ })).toHaveTextContent("Março/2026");
    const view = screen.getByRole("group", { name: "Visão" });
    expect(within(view).getByRole("button", { name: "Todos" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "Exportar relatório" })).toBeInTheDocument();
  });

  it("shows the four totals of the period", async () => {
    await renderHoursPage();

    const totals = await screen.findByRole("list", { name: "Totais do período" });
    await within(totals).findByText("312h");
    expect(
      within(totals)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      "Total de horas lançadas312h",
      "Horas validadas276h",
      "Pendentes de validação12h",
      "Ajustadas / rejeitadas24h",
    ]);
  });

  it("lists 4 members with the pending ones first and Ver todos", async () => {
    await renderHoursPage();

    const table = await membersTable();
    await within(table).findByText("Beatriz Nunes");
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent),
    ).toEqual(expect.arrayContaining(["Membro", "Departamento", "Lançadas", "Pendentes"]));
    expect(bodyRows(table).map((cells) => cells.slice(0, 4))).toEqual([
      ["Beatriz Nunes", "Tecnologia", "46h", "8h"],
      ["Rafael Souza", "Comunicação", "38h", "4h"],
      ["Carla Mendes", "Pedagogia", "32h", "—Sem pendência"],
      ["Diego Alves", "Tecnologia", "28h", "—Sem pendência"],
    ]);
    expect(
      screen.getByText("Mostrando 4 de 12 membros, com pendências primeiro"),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ver todos" })).toBeInTheDocument();
  });

  it("Ver todos lists 20 per page with pagination and hides the button", async () => {
    const user = userEvent.setup();
    const store = createBankStore();
    store.members.push(...extraMembers());
    const spies = createBankSpies();
    await renderHoursPage({ store, spies });
    await within(await membersTable()).findByText("Beatriz Nunes");

    await user.click(screen.getByRole("button", { name: "Ver todos" }));

    expect(
      await screen.findByText("Mostrando 20 de 25 membros, com pendências primeiro"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ver todos" })).not.toBeInTheDocument();
    const lastOverview = requestsTo(spies, "GET", "/hours/overview").at(-1);
    expect(lastOverview?.url.searchParams.get("limit")).toBe("20");
    expect(lastOverview?.url.searchParams.get("page")).toBe("1");

    const pages = screen.getByRole("navigation", { name: "Páginas dos membros" });
    await user.click(within(pages).getByRole("button", { name: "Página 2" }));

    expect(
      await screen.findByText("Mostrando 5 de 25 membros, com pendências primeiro"),
    ).toBeInTheDocument();
    expect(requestsTo(spies, "GET", "/hours/overview").at(-1)?.url.searchParams.get("page")).toBe(
      "2",
    );
  });

  it("lists the members of GET /members after the pause as the person types, and changes nothing on the screen", async () => {
    const user = userEvent.setup();
    const spies = createBankSpies();
    const { router } = await renderHoursPage({ spies });
    await within(await membersTable()).findByText("Beatriz Nunes");
    const overviewReads = requestsTo(spies, "GET", "/hours/overview").length;

    await user.type(searchField(), "Bea");

    expect(requestsTo(spies, "GET", "/members")).toEqual([]);
    const option = await screen.findByRole("option", { name: "Beatriz Nunes" });
    expect(option).toHaveAccessibleDescription("RA 202400001 · Tecnologia");
    const reads = requestsTo(spies, "GET", "/members");
    expect(reads).toHaveLength(1);
    expect(Object.fromEntries(reads[0].url.searchParams)).toEqual({ search: "Bea", limit: "20" });
    expect(requestsTo(spies, "GET", "/members/me")).toEqual([]);
    await waitFor(() => expect(announcements()).toContain("1 membro encontrado"));
    expect(searchOf(router.state.location).has("member")).toBe(false);

    await user.keyboard("{Escape}");

    expect(searchOf(router.state.location).has("member")).toBe(false);
    expect(requestsTo(spies, "GET", "/hours/overview")).toHaveLength(overviewReads);
    expect(bodyRows(await membersTable())).toHaveLength(4);
    expect(screen.getByRole("button", { name: "Exportar relatório" })).toBeInTheDocument();
  });

  it("opens the list with the first members when the person presses the button of the field with nothing typed", async () => {
    const user = userEvent.setup();
    const spies = createBankSpies();
    const { router } = await renderHoursPage({ spies });
    await within(await membersTable()).findByText("Beatriz Nunes");
    // Nothing is asked until the person opens the list.
    expect(requestsTo(spies, "GET", "/members")).toEqual([]);

    await user.click(searchButton());

    expect(await screen.findByRole("option", { name: "Beatriz Nunes" })).toBeInTheDocument();
    expect(screen.getByRole("listbox")).toBeInTheDocument();
    const reads = requestsTo(spies, "GET", "/members");
    expect(reads).toHaveLength(1);
    expect(Object.fromEntries(reads[0].url.searchParams)).toEqual({ limit: "20" });
    // Opening the list picks nobody: the screen is the same.
    expect(searchOf(router.state.location).has("member")).toBe(false);
  });

  it("keeps the list open, saying Buscando membros…, while the first members are on their way", async () => {
    const user = userEvent.setup();
    const gate = createDeferred();
    await renderHoursPage({
      extraHandlers: [
        http.get("*/members", async () => {
          await gate.promise;
        }),
      ],
    });
    await within(await membersTable()).findByText("Beatriz Nunes");

    await user.click(searchButton());

    const listbox = await screen.findByRole("listbox");
    expect(within(listbox).getByText("Buscando membros…")).toBeInTheDocument();

    gate.resolve();

    expect(await screen.findByRole("option", { name: "Beatriz Nunes" })).toBeInTheDocument();
    expect(screen.getByRole("listbox")).toBeInTheDocument();
  });

  it("opens the list again with what was typed when the person presses the button", async () => {
    const user = userEvent.setup();
    await renderHoursPage();
    await within(await membersTable()).findByText("Beatriz Nunes");

    await user.type(searchField(), "Bea");
    await screen.findByRole("option", { name: "Beatriz Nunes" });
    // The button closes the list and opens it again: the text typed stays in the field.
    await user.click(searchButton());
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(searchField()).toHaveValue("Bea");

    await user.click(searchButton());

    expect(await screen.findByRole("option", { name: "Beatriz Nunes" })).toBeInTheDocument();
    expect(optionNames()).toEqual(["Beatriz Nunes"]);
    expect(searchField()).toHaveValue("Bea");
  });

  it("finds a member by the RA", async () => {
    const user = userEvent.setup();
    await renderHoursPage();
    await within(await membersTable()).findByText("Beatriz Nunes");

    await user.type(searchField(), "202400004");

    expect(await screen.findByRole("option", { name: "Diego Alves" })).toBeInTheDocument();
    expect(screen.getAllByRole("option")).toHaveLength(1);
  });

  it("opens the view of the member picked in the list, with her name in the field and the focus in it", async () => {
    const user = userEvent.setup();
    const spies = createBankSpies();
    const { router } = await renderHoursPage({ spies });
    await within(await membersTable()).findByText("Beatriz Nunes");
    const field = searchField();

    await user.type(field, "bea");
    await user.click(await screen.findByRole("option", { name: "Beatriz Nunes" }));

    expect(searchOf(router.state.location).get("member")).toBe(BEATRIZ_ID);
    expect(searchOf(router.state.location).get("period")).toBe("2026-03");
    expect(await categoriesTable()).toBeInTheDocument();
    expect(await within(viewGroup()).findByText("Beatriz Nunes")).toBeInTheDocument();
    expect(field).toHaveValue("Beatriz Nunes");
    expect(field).toHaveFocus();
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    // The name in the field is the pick, not a new search.
    expect(requestsTo(spies, "GET", "/members")).toHaveLength(1);
  });

  it("picks a member with the arrows and Enter", async () => {
    const user = userEvent.setup();
    const { router } = await renderHoursPage();
    await within(await membersTable()).findByText("Beatriz Nunes");

    await user.type(searchField(), "alves");
    await screen.findByRole("option", { name: "Diego Alves" });
    expect(optionNames()).toEqual(["Diego Alves", "João Pedro Alves"]);

    await user.keyboard("{ArrowDown}{ArrowDown}{Enter}");

    const joao = createBankStore().directory.find((row) => row.name === "João Pedro Alves");
    expect(searchOf(router.state.location).get("member")).toBe(joao?.id);
    await waitFor(() => expect(searchField()).toHaveValue("João Pedro Alves"));
  });

  it("shows the name of the member opened by the URL in the field, and keeps it on leaving the field", async () => {
    const user = userEvent.setup();
    const { router } = await renderHoursPage({ route: BEATRIZ_VIEW });
    const field = searchField();
    await waitFor(() => expect(field).toHaveValue("Beatriz Nunes"));

    await user.click(field);
    await user.tab();

    expect(field).toHaveValue("Beatriz Nunes");
    expect(searchOf(router.state.location).get("member")).toBe(BEATRIZ_ID);
  });

  it("keeps the member view while the person types another name, and shows her name again on leaving the field", async () => {
    const user = userEvent.setup();
    const { router } = await renderHoursPage({ route: BEATRIZ_VIEW });
    const field = searchField();
    await waitFor(() => expect(field).toHaveValue("Beatriz Nunes"));

    await user.tripleClick(field);
    await user.keyboard("Car");

    expect(await screen.findByRole("option", { name: "Carla Mendes" })).toBeInTheDocument();
    expect(field).toHaveValue("Car");
    expect(searchOf(router.state.location).get("member")).toBe(BEATRIZ_ID);

    await user.tab();

    expect(field).toHaveValue("Beatriz Nunes");
    expect(searchOf(router.state.location).get("member")).toBe(BEATRIZ_ID);
    expect(await categoriesTable()).toBeInTheDocument();
  });

  it("goes back to Todos when the person empties the field, with the focus kept in it", async () => {
    const user = userEvent.setup();
    const { router } = await renderHoursPage({ route: BEATRIZ_VIEW });
    const field = searchField();
    await waitFor(() => expect(field).toHaveValue("Beatriz Nunes"));

    await user.clear(field);

    expect(searchOf(router.state.location).has("member")).toBe(false);
    expect(await within(await membersTable()).findByText("Rafael Souza")).toBeInTheDocument();
    expect(field).toHaveValue("");
    expect(field).toHaveFocus();
  });

  it("clears what was typed without a pick when the person leaves the field in Todos", async () => {
    const user = userEvent.setup();
    const { router } = await renderHoursPage();
    await within(await membersTable()).findByText("Beatriz Nunes");

    await user.type(searchField(), "Car");
    await screen.findByRole("option", { name: "Carla Mendes" });
    await user.tab();

    expect(searchField()).toHaveValue("");
    expect(searchOf(router.state.location).has("member")).toBe(false);
  });

  it("says Nenhum membro encontrado in the list when the search finds nobody", async () => {
    const user = userEvent.setup();
    await renderHoursPage();
    await within(await membersTable()).findByText("Beatriz Nunes");

    await user.type(searchField(), "Zé Ninguém");

    const listbox = await screen.findByRole("listbox");
    expect(await within(listbox).findByText("Nenhum membro encontrado.")).toBeInTheDocument();
    await waitFor(() => expect(announcements()).toContain("Nenhum membro encontrado."));

    await user.keyboard("{Escape}");

    expect(bodyRows(await membersTable())).toHaveLength(4);
  });

  it("says Buscando membros… while the API has not answered", async () => {
    const user = userEvent.setup();
    const gate = createDeferred();
    await renderHoursPage({
      extraHandlers: [
        http.get("*/members", async () => {
          await gate.promise;
        }),
      ],
    });
    await within(await membersTable()).findByText("Beatriz Nunes");

    await user.type(searchField(), "Bea");

    const listbox = await screen.findByRole("listbox");
    expect(within(listbox).getByText("Buscando membros…")).toBeInTheDocument();

    gate.resolve();

    expect(await screen.findByRole("option", { name: "Beatriz Nunes" })).toBeInTheDocument();
  });

  it("says in the list that the search failed, and searches again when the person types", async () => {
    const user = userEvent.setup();
    let fail = true;
    await renderHoursPage({
      extraHandlers: [
        http.get("*/members", () => (fail ? apiError(500, "INTERNAL_ERROR") : undefined)),
      ],
    });
    await within(await membersTable()).findByText("Beatriz Nunes");
    const message = "Não foi possível buscar os membros. Confira a conexão e digite de novo.";

    await user.type(searchField(), "Bea");

    const listbox = await screen.findByRole("listbox");
    expect(await within(listbox).findByText(message)).toBeInTheDocument();
    await waitFor(() => expect(announcements()).toContain(message));

    fail = false;
    await user.type(searchField(), "t");

    expect(await screen.findByRole("option", { name: "Beatriz Nunes" })).toBeInTheDocument();
  });

  it("says how many members there are when the search finds more than it shows", async () => {
    const user = userEvent.setup();
    const store = createBankStore();
    store.directory.push(
      ...Array.from({ length: 25 }, (_, index) =>
        buildDirectoryMember(
          {
            id: `0197a000-0000-7000-8000-0000000d00${String(index).padStart(2, "0")}`,
            name: `Membro ${index + 1}`,
            department: null,
          },
          20 + index,
        ),
      ),
    );
    await renderHoursPage({ store });
    await within(await membersTable()).findByText("Beatriz Nunes");

    await user.type(searchField(), "Membro");

    await screen.findByRole("option", { name: "Membro 1" });
    expect(screen.getAllByRole("option")).toHaveLength(20);
    expect(
      screen.getByText(
        "Mostrando os 20 primeiros de 25. Digite mais do nome para encontrar outros.",
      ),
    ).toBeInTheDocument();
    await waitFor(() => expect(announcements()).toContain("25 membros encontrados"));
  });

  it("shows Nenhum lançamento neste período when the period has no entries", async () => {
    const store = createBankStore();
    store.members = [];
    await renderHoursPage({ store });

    expect(await screen.findByText("Nenhum lançamento neste período")).toBeInTheDocument();
    expect(
      screen.getByText("Quando os membros lançarem horas, elas aparecem aqui."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/^Mostrando/)).not.toBeInTheDocument();
  });

  it("shows the error of the bank with Tentar de novo, which reads it again", async () => {
    const user = userEvent.setup();
    await renderHoursPage({
      extraHandlers: [
        http.get("*/hours/overview", () => apiError(500, "INTERNAL_ERROR"), { once: true }),
      ],
    });

    expect(
      await screen.findByText("Não foi possível carregar o banco de horas"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Totais do período" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Tentar de novo" }));

    expect(await within(await membersTable()).findByText("Beatriz Nunes")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Totais do período" })).toHaveTextContent("312h");
  });

  it("shows the loading state before the first answer", async () => {
    const gate = createDeferred();
    await renderHoursPage({
      extraHandlers: [
        http.get("*/hours/overview", async () => {
          await gate.promise;
        }),
      ],
    });

    expect(screen.getByText("Carregando membros…")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Totais do período" })).not.toHaveTextContent("312h");

    gate.resolve();

    expect(await screen.findByText("312h")).toBeInTheDocument();
    expect(screen.queryByText("Carregando membros…")).not.toBeInTheDocument();
  });

  it("asks every block for the first and last day of the chosen month", async () => {
    const user = userEvent.setup();
    const spies = createBankSpies();
    const { router } = await renderHoursPage({ spies });
    await within(await membersTable()).findByText("Beatriz Nunes");
    const before = requestsTo(spies, "GET", "/hours/overview").at(-1);
    expect(before?.url.searchParams.get("from")).toBe("2026-03-01");
    expect(before?.url.searchParams.get("to")).toBe("2026-03-31");

    await user.click(screen.getByRole("button", { name: /Período/ }));
    await user.click(await screen.findByRole("option", { name: "Fevereiro/2026" }));

    await waitFor(() => {
      const last = requestsTo(spies, "GET", "/hours/overview").at(-1);
      expect(last?.url.searchParams.get("from")).toBe("2026-02-01");
      expect(last?.url.searchParams.get("to")).toBe("2026-02-28");
    });
    await waitFor(() => {
      const queue = queueRequests(spies).at(-1);
      expect(queue?.url.searchParams.get("from")).toBe("2026-02-01");
      expect(queue?.url.searchParams.get("to")).toBe("2026-02-28");
    });
    expect(new URLSearchParams(router.state.location.search).get("period")).toBe("2026-02");
  });

  it("offers the months from the oldest entry to the current month, newest first", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-03-16T12:00:00-03:00"));
    const user = userEvent.setup();
    await renderBankRoutes({ route: "/hours" });
    const period = screen.getByRole("button", { name: /Período/ });
    expect(period).toHaveTextContent("Março/2026");

    await user.click(period);

    await waitFor(() =>
      expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
        "Março/2026",
        "Fevereiro/2026",
      ]),
    );
  });

  it("offers the last 24 months when the oldest entry of a status could not be read", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-03-16T12:00:00-03:00"));
    const user = userEvent.setup();
    await renderBankRoutes({
      route: "/hours",
      extraHandlers: [
        http.get("*/hour-entries", ({ request }) =>
          new URL(request.url).searchParams.get("status") === "approved"
            ? apiError(500, "INTERNAL_ERROR")
            : undefined,
        ),
      ],
    });

    await user.click(screen.getByRole("button", { name: /Período/ }));

    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(24));
    const options = screen.getAllByRole("option").map((option) => option.textContent);
    expect(options[0]).toBe("Março/2026");
    expect(options[23]).toBe("Abril/2024");
  });

  it("opens the member view from Ver membro and from the row", async () => {
    const user = userEvent.setup();
    const { router } = await renderHoursPage();
    const table = await membersTable();
    await within(table).findByText("Beatriz Nunes");

    await user.click(within(table).getByRole("button", { name: "Ver membro Beatriz Nunes" }));

    expect(searchOf(router.state.location).get("member")).toBe(BEATRIZ_ID);
    expect(searchOf(router.state.location).get("period")).toBe("2026-03");
    expect(await within(viewGroup()).findByText("Beatriz Nunes")).toBeInTheDocument();
    expect(within(viewGroup()).getByRole("button", { name: "Todos" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(screen.getByText("Horas por categoria do membro")).toHaveFocus();
    expect(searchField()).toHaveValue("Beatriz Nunes");

    await user.click(within(viewGroup()).getByRole("button", { name: "Todos" }));
    expect(searchField()).toHaveValue("");
    await user.click(await within(await membersTable()).findByText("Rafael Souza"));

    expect(searchOf(router.state.location).get("member")).toBe(RAFAEL_ID);
    expect(await within(viewGroup()).findByText("Rafael Souza")).toBeInTheDocument();
  });

  it("shows the totals of the member: 46h, 36h, 8h and 2h", async () => {
    await renderHoursPage({ route: BEATRIZ_VIEW });

    const totals = await screen.findByRole("list", { name: "Totais do período" });
    await within(totals).findByText("46h");
    expect(
      within(totals)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      "Total de horas lançadas46h",
      "Horas validadas36h",
      "Pendentes de validação8h",
      "Ajustadas / rejeitadas2h",
    ]);
    expect(screen.queryByRole("table", { name: /^Horas por membro/ })).not.toBeInTheDocument();
  });

  it("shows the hours by category of the member, only the categories with entries, with the column Observação", async () => {
    await renderHoursPage({ route: BEATRIZ_VIEW });

    const table = await categoriesTable();
    await within(table).findByText("Aula");
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent),
    ).toEqual(["Categoria", "Horas", "Pendentes", "Observação"]);
    expect(bodyRows(table).map((cells) => cells.slice(0, 3))).toEqual([
      ["Aula", "28h", "—Sem pendência"],
      ["Planejamento", "8h", "8h"],
      ["Evento", "4h", "—Sem pendência"],
      ["Gestão", "4h", "—Sem pendência"],
      ["Outros", "2h", "—Sem pendência"],
    ]);
    // The coordination, who has Adicionar in every cell: the dash first, read as Sem observação.
    expect(bodyRows(table).map((cells) => cells[3])).toEqual(
      Array.from({ length: 5 }, () => "—Sem observaçãoAdicionar"),
    );
  });

  it("shows the note of a category and the dash, read as Sem observação, without one", async () => {
    const store = withNote(
      createBankStore(),
      BEATRIZ_ID,
      "planning",
      "Ajuste de 2h por lançamento duplicado",
    );
    await renderHoursPage({ route: BEATRIZ_VIEW, store });

    const table = await categoriesTable();
    await within(table).findByText("Aula");
    const planning = within(within(table).getByRole("row", { name: /^Planejamento/ })).getAllByRole(
      "cell",
    )[3];
    const lesson = within(within(table).getByRole("row", { name: /^Aula/ })).getAllByRole(
      "cell",
    )[3];

    expect(within(planning).getByText("Ajuste de 2h por lançamento duplicado")).toBeInTheDocument();
    expect(
      within(planning).getByRole("button", { name: "Editar a observação de Planejamento" }),
    ).toHaveTextContent("Editar");
    expect(within(lesson).getByText("—")).toHaveAttribute("aria-hidden", "true");
    expect(within(lesson).getByText("Sem observação")).toBeInTheDocument();
    expect(
      within(lesson).getByRole("button", { name: "Adicionar observação em Aula" }),
    ).toHaveTextContent("Adicionar");
    expect(screen.getAllByText("Ajuste de 2h por lançamento duplicado")).toHaveLength(1);
  });

  it("shows a category with a note and no entries in the period, with 0h, in the order of the contract", async () => {
    const store = withNote(
      createBankStore(),
      BEATRIZ_ID,
      "meeting",
      "Reuniões do semestre lançadas na planilha",
    );
    await renderHoursPage({ route: BEATRIZ_VIEW, store });

    const table = await categoriesTable();
    await within(table).findByText("Aula");

    expect(bodyRows(table).map((cells) => cells.slice(0, 3))).toEqual([
      ["Aula", "28h", "—Sem pendência"],
      ["Planejamento", "8h", "8h"],
      ["Evento", "4h", "—Sem pendência"],
      ["Gestão", "4h", "—Sem pendência"],
      ["Reunião", "0h", "—Sem pendência"],
      ["Outros", "2h", "—Sem pendência"],
    ]);
    expect(
      within(within(table).getByRole("row", { name: /^Reunião/ })).getByText(
        "Reuniões do semestre lançadas na planilha",
      ),
    ).toBeInTheDocument();
    expect(within(table).queryByRole("row", { name: /^Atendimento/ })).not.toBeInTheDocument();
  });

  it("shows the director the column Observação to read, with no button", async () => {
    const store = withNote(
      createBankStore("department"),
      BEATRIZ_ID,
      "planning",
      "Ajuste de 2h por lançamento duplicado",
    );
    await renderHoursPage({ route: BEATRIZ_VIEW, user: director(), store });

    const table = await categoriesTable();
    await within(table).findByText("Aula");

    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent),
    ).toEqual(["Categoria", "Horas", "Pendentes", "Observação"]);
    expect(bodyRows(table).map((cells) => cells[3])).toEqual([
      "—Sem observação",
      "Ajuste de 2h por lançamento duplicado",
      "—Sem observação",
      "—Sem observação",
      "—Sem observação",
    ]);
    expect(within(table).queryByRole("button")).not.toBeInTheDocument();
  });

  it.each([
    {
      who: "the director, who has no button",
      options: { user: director(), store: createBankStore("department") },
      padding: "py-4",
    },
    { who: "the coordination, who has the button", options: {}, padding: "py-1.5!" },
  ])("draws the rows of the categories 56px tall, with $padding for $who", async (the) => {
    await renderHoursPage({ route: BEATRIZ_VIEW, ...the.options });

    const table = await categoriesTable();
    await within(table).findByText("Aula");

    const cells = within(table).getAllByRole("cell");
    expect(cells).toHaveLength(20);
    for (const cell of cells) {
      expect(cell).toHaveClass(the.padding);
    }
  });

  it("goes back to Todos by the × of the chip and by Todos", async () => {
    const user = userEvent.setup();
    const { router } = await renderHoursPage({ route: BEATRIZ_VIEW });
    await within(viewGroup()).findByText("Beatriz Nunes");

    await user.click(within(viewGroup()).getByRole("button", { name: "Voltar para Todos" }));

    expect(searchOf(router.state.location).has("member")).toBe(false);
    expect(searchField()).toHaveValue("");
    expect(within(viewGroup()).getByRole("button", { name: "Todos" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByText("Horas por membro")).toHaveFocus();

    await user.click(
      await within(await membersTable()).findByRole("button", { name: "Ver membro Beatriz Nunes" }),
    );
    await within(viewGroup()).findByText("Beatriz Nunes");
    await user.click(within(viewGroup()).getByRole("button", { name: "Todos" }));

    expect(searchOf(router.state.location).has("member")).toBe(false);
    expect(within(viewGroup()).queryByText("Beatriz Nunes")).not.toBeInTheDocument();
    expect(screen.getByText("Horas por membro")).toHaveFocus();
  });

  it("shows Membro removido without Ver membro, and a click on its row does not open the member view", async () => {
    const user = userEvent.setup();
    const store = createBankStore();
    store.members.push({
      personId: "0197a000-0000-7000-8000-0000000000ff",
      member: null,
      entries: 9,
      declaredMinutes: 2000,
      bankMinutes: 2000,
      pendingEntries: 0,
      pendingMinutes: 0,
    });
    const { router } = await renderHoursPage({ store });
    const table = await membersTable();
    await within(table).findByText("Membro removido");
    const removed = within(table).getByRole("row", { name: /Membro removido/ });
    const location = router.state.location;

    expect(
      within(removed)
        .getAllByRole("cell")
        .map((cell) => cell.textContent),
    ).toEqual(["Membro removido", "—Não informado", "33h20", "—Sem pendência", ""]);
    expect(within(removed).queryByRole("button")).not.toBeInTheDocument();

    await user.click(within(removed).getByText("Membro removido"));

    expect(router.state.location).toBe(location);
    expect(within(viewGroup()).getByRole("button", { name: "Todos" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("shows Nenhum lançamento deste membro no período when the member has no entries in the month", async () => {
    const store = createBankStore();
    const summary = buildBeatrizSummary();
    store.memberSummaries.set(BEATRIZ_ID, {
      ...summary,
      byCategory: summary.byCategory.map((total) => ({
        ...total,
        entries: 0,
        declaredMinutes: 0,
        pendingMinutes: 0,
        bankMinutes: 0,
      })),
    });
    await renderHoursPage({ route: BEATRIZ_VIEW, store });

    expect(
      await screen.findByText("Nenhum lançamento deste membro no período"),
    ).toBeInTheDocument();
    expect(within(await categoriesTable()).getAllByRole("row")).toHaveLength(1);
  });

  it("shows Não foi possível abrir este membro with Voltar para Todos when the member is not found", async () => {
    const user = userEvent.setup();
    const { router } = await renderHoursPage({
      route: "/hours?period=2026-03&member=0197a000-0000-7000-8000-00000000ffff",
    });

    expect(await screen.findByText("Não foi possível abrir este membro")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Totais do período" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Voltar para Todos" }));

    expect(searchOf(router.state.location).has("member")).toBe(false);
    const table = await membersTable();
    await within(table).findByText("Beatriz Nunes");

    // A member out of the department of the director answers 403 FORBIDDEN_SCOPE.
    server.use(http.get("*/members/:id/hours", () => apiError(403, "FORBIDDEN_SCOPE")));
    await user.click(within(table).getByRole("button", { name: "Ver membro Beatriz Nunes" }));

    expect(await screen.findByText("Não foi possível abrir este membro")).toBeInTheDocument();
  });

  // "Ver extrato ›" of the sheet of a member (GUS-188) links to `/hours?member=<id>`, with no period.
  it("opens the view of the member from /hours?member=<id> with no period, on the current month", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-03-16T12:00:00-03:00"));
    const spies = createBankSpies();
    await renderBankRoutes({ route: `/hours?member=${BEATRIZ_ID}`, spies });

    expect(await within(viewGroup()).findByText("Beatriz Nunes")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Período/ })).toHaveTextContent("Março/2026");
    expect(await categoriesTable()).toBeInTheDocument();
    const read = requestsTo(spies, "GET", `/members/${BEATRIZ_ID}/hours`).at(-1);
    expect(read?.url.searchParams.get("from")).toBe("2026-03-01");
    expect(read?.url.searchParams.get("to")).toBe("2026-03-31");
    expect(screen.queryByRole("table", { name: /^Horas por membro/ })).not.toBeInTheDocument();
  });

  it("lists the pending entries of the member in the period", async () => {
    const spies = createBankSpies();
    await renderHoursPage({ route: BEATRIZ_VIEW, spies });

    expect(await screen.findByText("Lançamentos pendentes de validação (2)")).toBeInTheDocument();
    const queue = queueRequests(spies).at(-1);
    expect(queue?.url.searchParams.get("personId")).toBe(BEATRIZ_ID);
    expect(queue?.url.searchParams.get("from")).toBe("2026-03-01");
    expect(queue?.url.searchParams.get("to")).toBe("2026-03-31");
    const table = screen.getByRole("table", { name: /^Lançamentos pendentes de validação, com/ });
    await within(table).findByText("05/03");
    expect(within(table).getByText("14/03")).toBeInTheDocument();
    expect(within(table).queryByText("12/03")).not.toBeInTheDocument();
  });

  it("validates the selected entries in batch: the totals change and the rows leave the queue without reloading", async () => {
    const user = userEvent.setup();
    const spies = createBankSpies();
    const { router } = await renderHoursPage({ spies });
    const totals = await screen.findByRole("list", { name: "Totais do período" });
    await within(totals).findByText("276h");
    const queue = await screen.findByRole("table", {
      name: /^Lançamentos pendentes de validação, com/,
    });
    await within(queue).findByText("05/03");
    const location = router.state.location;

    await user.click(
      screen.getByRole("checkbox", { name: "Selecionar lançamento de Beatriz Nunes em 05/03" }),
    );
    await user.click(
      screen.getByRole("checkbox", { name: "Selecionar lançamento de Rafael Souza em 12/03" }),
    );
    await user.click(screen.getByRole("button", { name: "Validar selecionados (2)" }));

    expect(await screen.findByText("2 lançamentos validados")).toBeInTheDocument();
    expect(requestsTo(spies, "PATCH", "/hour-entries/validate").map((r) => r.body)).toEqual([
      { ids: [ENTRY_0503_ID, ENTRY_1203_ID] },
    ]);
    await waitFor(() =>
      expect(
        within(totals)
          .getAllByRole("listitem")
          .map((item) => item.textContent),
      ).toEqual([
        "Total de horas lançadas312h",
        "Horas validadas284h",
        "Pendentes de validação4h",
        "Ajustadas / rejeitadas24h",
      ]),
    );
    expect(screen.getByRole("list", { name: "Totais do período" })).toBe(totals);
    expect(screen.getByText("Lançamentos pendentes de validação (1)")).toBeInTheDocument();
    expect(within(queue).queryByText("05/03")).not.toBeInTheDocument();
    expect(within(queue).queryByText("12/03")).not.toBeInTheDocument();
    await waitFor(() =>
      expect(
        bodyRows(within(document.body).getByRole("table", { name: /^Horas por membro/ })).map(
          (cells) => cells.slice(0, 4),
        ),
      ).toEqual([
        ["Beatriz Nunes", "Tecnologia", "46h", "4h"],
        ["Rafael Souza", "Comunicação", "38h", "—Sem pendência"],
        ["Carla Mendes", "Pedagogia", "32h", "—Sem pendência"],
        ["Diego Alves", "Tecnologia", "28h", "—Sem pendência"],
      ]),
    );
    expect(router.state.location).toBe(location);
  });

  it("shows the director the department the API returns, with Exportar and Ver membro", async () => {
    const spies = createBankSpies();
    await renderHoursPage({ user: director(), store: createBankStore("department"), spies });

    const totals = await screen.findByRole("list", { name: "Totais do período" });
    await within(totals).findByText("74h");
    expect(
      within(totals)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      "Total de horas lançadas74h",
      "Horas validadas64h",
      "Pendentes de validação8h",
      "Ajustadas / rejeitadas2h",
    ]);
    const members = await membersTable();
    await within(members).findByText("Beatriz Nunes");
    expect(bodyRows(members).map((cells) => cells[0])).toEqual(["Beatriz Nunes", "Diego Alves"]);
    expect(within(members).getByRole("button", { name: "Ver membro Diego Alves" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Exportar relatório" })).toBeInTheDocument();
    for (const request of [
      ...requestsTo(spies, "GET", "/hours/overview"),
      ...queueRequests(spies),
    ]) {
      expect([...request.url.searchParams.keys()].sort()).toEqual(
        expect.not.arrayContaining(["department", "departmentId"]),
      );
    }

    const queue = screen.getByRole("table", { name: /^Lançamentos pendentes de validação, com/ });
    await within(queue).findByText("05/03");
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(
      within(queue).queryByRole("button", { name: /Validar|Ajustar|Rejeitar/ }),
    ).not.toBeInTheDocument();
  });

  it("searches only the director's department, among the approved registrations", async () => {
    const user = userEvent.setup();
    const spies = createBankSpies();
    const { router } = await renderHoursPage({
      user: director(),
      store: createBankStore("department"),
      spies,
    });
    await within(await membersTable()).findByText("Beatriz Nunes");
    expect(requestsTo(spies, "GET", "/members/me")).toEqual([]);

    await user.type(searchField(), "a");

    await screen.findByRole("option", { name: "Beatriz Nunes" });
    expect(optionNames()).toEqual([
      "Beatriz Nunes",
      "Diego Alves",
      "Gabriela Dias",
      "Larissa Gomes",
    ]);
    expect(requestsTo(spies, "GET", "/members/me")).toHaveLength(1);
    const [read] = requestsTo(spies, "GET", "/members");
    expect(Object.fromEntries(read.url.searchParams)).toEqual({
      search: "a",
      limit: "20",
      departmentId: TECNOLOGIA.id,
      registrationStatus: "approved",
    });

    await user.click(screen.getByRole("option", { name: "Diego Alves" }));

    expect(searchOf(router.state.location).get("member")).toBe(DIEGO_ID);
    expect(await within(viewGroup()).findByText("Diego Alves")).toBeInTheDocument();
  });

  it("lists the approved members of the director's department when she opens the list with nothing typed", async () => {
    const user = userEvent.setup();
    const spies = createBankSpies();
    await renderHoursPage({
      user: director(),
      store: createBankStore("department"),
      spies,
    });
    await within(await membersTable()).findByText("Beatriz Nunes");
    expect(requestsTo(spies, "GET", "/members/me")).toEqual([]);

    await user.click(searchButton());

    await screen.findByRole("option", { name: "Beatriz Nunes" });
    expect(requestsTo(spies, "GET", "/members/me")).toHaveLength(1);
    const [read] = requestsTo(spies, "GET", "/members");
    expect(Object.fromEntries(read.url.searchParams)).toEqual({
      limit: "20",
      departmentId: TECNOLOGIA.id,
      registrationStatus: "approved",
    });
  });

  it("reads the director's profile again when she types after it failed", async () => {
    const user = userEvent.setup();
    const spies = createBankSpies();
    let isDown = true;
    await renderHoursPage({
      user: director(),
      store: createBankStore("department"),
      spies,
      extraHandlers: [
        http.get("*/members/me", () => (isDown ? apiError(503, "SERVICE_UNAVAILABLE") : undefined)),
      ],
    });
    await within(await membersTable()).findByText("Beatriz Nunes");
    const message = "Não foi possível buscar os membros. Confira a conexão e digite de novo.";

    await user.type(searchField(), "Bea");

    const listbox = await screen.findByRole("listbox");
    expect(await within(listbox).findByText(message)).toBeInTheDocument();
    expect(requestsTo(spies, "GET", "/members")).toEqual([]);

    isDown = false;
    await user.type(searchField(), "t");

    expect(await screen.findByRole("option", { name: "Beatriz Nunes" })).toBeInTheDocument();
    expect(requestsTo(spies, "GET", "/members/me")).toHaveLength(1);
  });

  it("finds nobody for a director without department, without asking for the members", async () => {
    const user = userEvent.setup();
    const spies = createBankSpies();
    const store = createBankStore("department");
    store.profileDepartment = null;
    await renderHoursPage({ user: director(), store, spies });
    await within(await membersTable()).findByText("Beatriz Nunes");

    await user.type(searchField(), "Bea");

    const listbox = await screen.findByRole("listbox");
    expect(await within(listbox).findByText("Nenhum membro encontrado.")).toBeInTheDocument();
    expect(requestsTo(spies, "GET", "/members")).toEqual([]);
  });

  it("labels Exportar in the member view as the report of everyone", async () => {
    await renderHoursPage({ route: BEATRIZ_VIEW });

    expect(
      await screen.findByRole("button", { name: "Exportar relatório de todos" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Exportar relatório" })).not.toBeInTheDocument();
  });
});

describe("HoursPage: the filter Categoria", () => {
  const MARCH_PLANNING = `${MARCH}&category=planning`;
  const categoryFilter = () => screen.getByRole("button", { name: /Categoria/ });

  async function chooseCategory(user: UserEvent, option: string) {
    await user.click(categoryFilter());
    await user.click(await screen.findByRole("option", { name: option }));
  }

  /** The text of each of the four totals. */
  function totalsText(): (string | null)[] {
    return within(screen.getByRole("list", { name: "Totais do período" }))
      .getAllByRole("listitem")
      .map((item) => item.textContent);
  }

  /** The value of `category` in each request: `null` when it was not sent. */
  function categoriesSent(requests: { url: URL }[]): (string | null)[] {
    return requests.map((request) => request.url.searchParams.get("category"));
  }

  const PLANNING_TOTALS = [
    "Total de horas lançadas8h",
    "Horas validadas0h",
    "Pendentes de validação8h",
    "Ajustadas / rejeitadas0h",
  ];

  it("shows Categoria with Todas between Período and Visão, and sends no category", async () => {
    const spies = createBankSpies();
    await renderHoursPage({ spies });
    await within(await membersTable()).findByText("Beatriz Nunes");
    await screen.findByText("Lançamentos pendentes de validação (3)");

    expect(categoryFilter()).toHaveTextContent("Todas");
    const period = screen.getByRole("button", { name: /Período/ });
    expect(
      period.compareDocumentPosition(categoryFilter()) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      categoryFilter().compareDocumentPosition(viewGroup()) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    for (const request of [
      ...requestsTo(spies, "GET", "/hours/overview"),
      ...requestsTo(spies, "GET", "/hour-entries"),
    ]) {
      expect(request.url.searchParams.has("category")).toBe(false);
    }
  });

  it("offers Todas and every category of the contract, Aula included, in the order of the contract", async () => {
    const user = userEvent.setup();
    await renderHoursPage();
    await within(await membersTable()).findByText("Beatriz Nunes");

    await user.click(categoryFilter());

    expect((await screen.findAllByRole("option")).map((option) => option.textContent)).toEqual([
      "Todas",
      "Aula",
      "Planejamento",
      "Evento",
      "Gestão",
      "Reunião",
      "Atendimento",
      "Outros",
    ]);
  });

  it("filters the totals, Horas por membro and the queue by the category picked, and keeps it in the URL by replace", async () => {
    const user = userEvent.setup();
    const spies = createBankSpies();
    const { router } = await renderHoursPage({ spies });
    await within(await membersTable()).findByText("Rafael Souza");
    await screen.findByText("Lançamentos pendentes de validação (3)");

    await chooseCategory(user, "Planejamento");

    await waitFor(() => expect(totalsText()).toEqual(PLANNING_TOTALS));
    await waitFor(async () =>
      expect(bodyRows(await membersTable()).map((cells) => cells.slice(0, 4))).toEqual([
        ["Beatriz Nunes", "Tecnologia", "8h", "8h"],
      ]),
    );
    expect(await screen.findByText("Lançamentos pendentes de validação (2)")).toBeInTheDocument();
    const queue = screen.getByRole("table", { name: /^Lançamentos pendentes de validação, com/ });
    expect(within(queue).getByText("05/03")).toBeInTheDocument();
    expect(within(queue).getByText("14/03")).toBeInTheDocument();
    expect(within(queue).queryByText("12/03")).not.toBeInTheDocument();
    expect(categoryFilter()).toHaveTextContent("Planejamento");
    expect(searchOf(router.state.location).get("category")).toBe("planning");
    expect(searchOf(router.state.location).get("period")).toBe("2026-03");
    expect(router.state.historyAction).toBe("REPLACE");
    const overview = requestsTo(spies, "GET", "/hours/overview").at(-1);
    expect(overview?.url.searchParams.get("category")).toBe("planning");
    expect(overview?.url.searchParams.get("page")).toBe("1");
    expect(queueRequests(spies).at(-1)?.url.searchParams.get("category")).toBe("planning");
  });

  it("goes back to the first page of Horas por membro when the category changes", async () => {
    const user = userEvent.setup();
    const store = createBankStore();
    store.members.push(...extraMembers());
    const spies = createBankSpies();
    await renderHoursPage({ store, spies });
    await within(await membersTable()).findByText("Beatriz Nunes");
    await user.click(screen.getByRole("button", { name: "Ver todos" }));
    const pages = await screen.findByRole("navigation", { name: "Páginas dos membros" });
    await user.click(within(pages).getByRole("button", { name: "Página 2" }));
    await screen.findByText("Mostrando 5 de 25 membros, com pendências primeiro");

    await chooseCategory(user, "Planejamento");

    await waitFor(() => {
      const overview = requestsTo(spies, "GET", "/hours/overview").at(-1);
      expect(overview?.url.searchParams.get("category")).toBe("planning");
      expect(overview?.url.searchParams.get("page")).toBe("1");
    });
    expect(
      await screen.findByText("Mostrando 1 de 1 membros, com pendências primeiro"),
    ).toBeInTheDocument();
  });

  it("opens with the category of the URL in the filter and in every request", async () => {
    const spies = createBankSpies();
    await renderHoursPage({ route: MARCH_PLANNING, spies });

    await waitFor(() => expect(totalsText()).toEqual(PLANNING_TOTALS));
    expect(await screen.findByText("Lançamentos pendentes de validação (2)")).toBeInTheDocument();
    expect(categoryFilter()).toHaveTextContent("Planejamento");
    const overviews = requestsTo(spies, "GET", "/hours/overview");
    expect(overviews.length).toBeGreaterThan(0);
    expect(new Set(categoriesSent(overviews))).toEqual(new Set(["planning"]));
    expect(new Set(categoriesSent(queueRequests(spies)))).toEqual(new Set(["planning"]));
  });

  it("Todas takes the category out of the URL and of the requests", async () => {
    const user = userEvent.setup();
    const spies = createBankSpies();
    const { router } = await renderHoursPage({ route: MARCH_PLANNING, spies });
    await waitFor(() => expect(totalsText()).toEqual(PLANNING_TOTALS));

    await chooseCategory(user, "Todas");

    await waitFor(() => expect(totalsText()[0]).toBe("Total de horas lançadas312h"));
    expect(await screen.findByText("Lançamentos pendentes de validação (3)")).toBeInTheDocument();
    expect(categoryFilter()).toHaveTextContent("Todas");
    expect(searchOf(router.state.location).has("category")).toBe(false);
    expect(searchOf(router.state.location).get("period")).toBe("2026-03");
    expect(
      requestsTo(spies, "GET", "/hours/overview").at(-1)?.url.searchParams.has("category"),
    ).toBe(false);
    expect(queueRequests(spies).at(-1)?.url.searchParams.has("category")).toBe(false);
  });

  it("reads a category that is not one of the contract as Todas, and sends none", async () => {
    const spies = createBankSpies();
    await renderHoursPage({ route: `${MARCH}&category=xyz`, spies });

    await waitFor(() => expect(totalsText()[0]).toBe("Total de horas lançadas312h"));
    expect(await screen.findByText("Lançamentos pendentes de validação (3)")).toBeInTheDocument();
    expect(categoryFilter()).toHaveTextContent("Todas");
    for (const request of [
      ...requestsTo(spies, "GET", "/hours/overview"),
      ...requestsTo(spies, "GET", "/hour-entries"),
    ]) {
      expect(request.url.searchParams.has("category")).toBe(false);
    }
  });

  it("keeps the category when the view of a member opens, and filters her totals, her categories and her queue", async () => {
    const user = userEvent.setup();
    const spies = createBankSpies();
    const { router } = await renderHoursPage({ route: MARCH_PLANNING, spies });
    const members = await membersTable();
    await within(members).findByText("Beatriz Nunes");

    await user.click(within(members).getByRole("button", { name: "Ver membro Beatriz Nunes" }));

    expect(searchOf(router.state.location).get("member")).toBe(BEATRIZ_ID);
    expect(searchOf(router.state.location).get("category")).toBe("planning");
    const table = await categoriesTable();
    await waitFor(() =>
      expect(bodyRows(table).map((cells) => cells.slice(0, 3))).toEqual([
        ["Planejamento", "8h", "8h"],
      ]),
    );
    expect(totalsText()).toEqual(PLANNING_TOTALS);
    expect(await screen.findByText("Lançamentos pendentes de validação (2)")).toBeInTheDocument();
    expect(
      requestsTo(spies, "GET", `/members/${BEATRIZ_ID}/hours`)
        .at(-1)
        ?.url.searchParams.get("category"),
    ).toBe("planning");
    const queue = queueRequests(spies).at(-1);
    expect(queue?.url.searchParams.get("personId")).toBe(BEATRIZ_ID);
    expect(queue?.url.searchParams.get("category")).toBe("planning");
    expect(categoryFilter()).toHaveTextContent("Planejamento");
  });

  it("keeps the category when the member view closes and when the period changes", async () => {
    const user = userEvent.setup();
    const spies = createBankSpies();
    const { router } = await renderHoursPage({
      route: `${BEATRIZ_VIEW}&category=planning`,
      spies,
    });
    await within(viewGroup()).findByText("Beatriz Nunes");

    await user.click(within(viewGroup()).getByRole("button", { name: "Todos" }));

    expect(searchOf(router.state.location).has("member")).toBe(false);
    expect(searchOf(router.state.location).get("category")).toBe("planning");
    await waitFor(() => expect(totalsText()).toEqual(PLANNING_TOTALS));

    await user.click(screen.getByRole("button", { name: /Período/ }));
    await user.click(await screen.findByRole("option", { name: "Fevereiro/2026" }));

    expect(searchOf(router.state.location).get("period")).toBe("2026-02");
    expect(searchOf(router.state.location).get("category")).toBe("planning");
    await waitFor(() => {
      const overview = requestsTo(spies, "GET", "/hours/overview").at(-1);
      expect(overview?.url.searchParams.get("from")).toBe("2026-02-01");
      expect(overview?.url.searchParams.get("category")).toBe("planning");
    });
  });

  it("shows in Horas por categoria do membro only the row of the category, even when another category has a note", async () => {
    const store = withNote(
      createBankStore(),
      BEATRIZ_ID,
      "meeting",
      "Reuniões do semestre lançadas na planilha",
    );
    await renderHoursPage({ route: `${BEATRIZ_VIEW}&category=planning`, store });

    const table = await categoriesTable();
    await within(table).findByText("Planejamento");

    expect(bodyRows(table).map((cells) => cells.slice(0, 3))).toEqual([
      ["Planejamento", "8h", "8h"],
    ]);
    expect(within(table).queryByRole("row", { name: /^Reunião/ })).not.toBeInTheDocument();
    expect(screen.queryByText("Reuniões do semestre lançadas na planilha")).not.toBeInTheDocument();
  });

  it("names the category when the member has no entries of it in the period", async () => {
    await renderHoursPage({ route: `${BEATRIZ_VIEW}&category=meeting` });

    expect(
      await screen.findByText("Nenhum lançamento de Reunião deste membro no período"),
    ).toBeInTheDocument();
    expect(within(await categoriesTable()).getAllByRole("row")).toHaveLength(1);
    expect(screen.queryByText("Nenhum lançamento deste membro no período")).not.toBeInTheDocument();
  });

  it("says Nenhum lançamento de Aula neste período when nobody has entries of the category", async () => {
    await renderHoursPage({ route: `${MARCH}&category=lesson` });

    expect(
      await screen.findByRole("heading", { name: "Nenhum lançamento de Aula neste período" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Escolha outra categoria, ou Todas, no filtro Categoria."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Nenhum lançamento neste período")).not.toBeInTheDocument();
    expect(screen.queryByText(/^Mostrando/)).not.toBeInTheDocument();
    expect(totalsText()).toEqual([
      "Total de horas lançadas0h",
      "Horas validadas0h",
      "Pendentes de validação0h",
      "Ajustadas / rejeitadas0h",
    ]);
  });

  it("asks the options of Período with no category", async () => {
    const spies = createBankSpies();
    await renderHoursPage({ route: MARCH_PLANNING, spies });
    await screen.findByText("Lançamentos pendentes de validação (2)");

    const probes = () =>
      requestsTo(spies, "GET", "/hour-entries").filter((request) =>
        request.url.searchParams.has("status"),
      );
    await waitFor(() => expect(probes()).toHaveLength(4));
    expect(categoriesSent(probes())).toEqual([null, null, null, null]);
  });

  describe("export", () => {
    beforeEach(() => {
      // jsdom has no object URLs and does not follow a download link.
      Object.defineProperty(URL, "createObjectURL", {
        value: vi.fn(() => "blob:hours"),
        configurable: true,
      });
      Object.defineProperty(URL, "revokeObjectURL", { value: vi.fn(), configurable: true });
      vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it("exports with no category, whatever the filter", async () => {
      const user = userEvent.setup();
      const spies = createBankSpies();
      await renderHoursPage({ route: MARCH_PLANNING, spies });
      await waitFor(() => expect(totalsText()).toEqual(PLANNING_TOTALS));

      await user.click(screen.getByRole("button", { name: "Exportar relatório" }));

      await waitFor(() => expect(requestsTo(spies, "GET", "/hours/export")).toHaveLength(1));
      const [request] = requestsTo(spies, "GET", "/hours/export");
      expect(Object.fromEntries(request.url.searchParams)).toEqual({
        from: "2026-03-01",
        to: "2026-03-31",
        format: "csv",
      });
    });
  });
});

describe("HoursPage: + Lançar horas in the view of a member", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const logHoursButton = () => screen.queryByRole("button", { name: "Lançar horas" });
  const UNKNOWN_MEMBER_VIEW = "/hours?period=2026-03&member=0197a000-0000-7000-8000-00000000ffff";

  /** The group on the right of the row of the filters (+ Lançar horas and the export): what follows the filters. */
  function rightOfFilters(): HTMLElement {
    let filters: HTMLElement | null = searchField();
    while (filters !== null && !filters.contains(viewGroup())) filters = filters.parentElement;
    const group = filters?.nextElementSibling;
    if (!(group instanceof HTMLElement)) throw new Error("Nothing on the right of the filters");
    return group;
  }

  /** `store` with a row and a summary for `person`, so her view opens: the fixtures have only the members of the Figma. */
  function withMemberRow(store: BankStore, person: MemberRefDto): BankStore {
    store.members.push({
      personId: person.id,
      member: person,
      entries: 1,
      declaredMinutes: 60,
      bankMinutes: 60,
      pendingEntries: 0,
      pendingMinutes: 0,
    });
    store.memberSummaries.set(person.id, buildBeatrizSummary());
    return store;
  }

  it("has no + Lançar horas in the view of everyone", async () => {
    await renderHoursPage();

    const totals = await screen.findByRole("list", { name: "Totais do período" });
    await within(totals).findByText("312h");
    expect(screen.getByRole("button", { name: "Exportar relatório" })).toBeInTheDocument();
    expect(logHoursButton()).not.toBeInTheDocument();
  });

  it("shows + Lançar horas only once the open member is read", async () => {
    const gate = createDeferred();
    await renderHoursPage({
      route: BEATRIZ_VIEW,
      extraHandlers: [
        http.get("*/members/:id/hours", async () => {
          await gate.promise;
        }),
      ],
    });

    expect(
      await screen.findByRole("button", { name: "Exportar relatório de todos" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Totais do período" })).not.toHaveTextContent("46h");
    expect(logHoursButton()).not.toBeInTheDocument();

    gate.resolve();

    expect(await screen.findByRole("button", { name: "Lançar horas" })).toBeEnabled();
  });

  it.each([
    {
      failure: "403 FORBIDDEN_SCOPE, for a director",
      options: {
        route: BEATRIZ_VIEW,
        user: director(),
        store: createBankStore("department"),
        extraHandlers: [http.get("*/members/:id/hours", () => apiError(403, "FORBIDDEN_SCOPE"))],
      },
    },
    { failure: "404 MEMBER_NOT_FOUND", options: { route: UNKNOWN_MEMBER_VIEW } },
  ])(
    "shows no + Lançar horas when the view of the member fails ($failure)",
    async ({ options }) => {
      await renderHoursPage(options);

      expect(await screen.findByText("Não foi possível abrir este membro")).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "Exportar relatório de todos" }),
      ).toBeInTheDocument();
      expect(logHoursButton()).not.toBeInTheDocument();
    },
  );

  it("puts + Lançar horas on the right of the filters, before Exportar relatório de todos", async () => {
    await renderHoursPage({ route: BEATRIZ_VIEW });

    const logHours = await screen.findByRole("button", { name: "Lançar horas" });
    const exportAll = screen.getByRole("button", { name: "Exportar relatório de todos" });
    expect(logHours).toHaveTextContent("+ Lançar horas");
    expect(logHours).toHaveClass("button--secondary");
    expect(logHours.parentElement).toBe(rightOfFilters());
    expect(logHours.parentElement).toBe(exportAll.parentElement);
    expect(
      logHours.compareDocumentPosition(exportAll) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      viewGroup().compareDocumentPosition(logHours) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it.each([
    { who: "coordinator", options: {} },
    { who: "director", options: { user: director(), store: createBankStore("department") } },
  ])("shows + Lançar horas to the $who in the view of a member", async ({ options }) => {
    await renderHoursPage({ route: BEATRIZ_VIEW, ...options });

    expect(await screen.findByRole("button", { name: "Lançar horas" })).toBeEnabled();
  });

  it("shows no + Lançar horas to a profile without hours.logForOthers", async () => {
    const user = coordinator();
    await renderHoursPage({
      route: BEATRIZ_VIEW,
      user: { ...user, permissions: { ...user.permissions, "hours.logForOthers": "none" } },
    });

    expect(await within(viewGroup()).findByText("Beatriz Nunes")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Exportar relatório de todos" })).toBeInTheDocument();
    expect(logHoursButton()).not.toBeInTheDocument();
  });

  it("leaves the group on the right of the filters empty for a profile without hours.export, in the view of everyone", async () => {
    const user = coordinator();
    await renderHoursPage({
      user: { ...user, permissions: { ...user.permissions, "hours.export": "none" } },
    });

    const totals = await screen.findByRole("list", { name: "Totais do período" });
    await within(totals).findByText("312h");
    expect(screen.queryByRole("button", { name: /Exportar/ })).not.toBeInTheDocument();
    expect(rightOfFilters()).toBeEmptyDOMElement();
    expect(rightOfFilters()).toHaveClass("empty:hidden");
  });

  it.each([
    { who: "coordinator", me: coordinator(), store: () => createBankStore() },
    { who: "director", me: director(), store: () => createBankStore("department") },
  ])("shows no + Lançar horas to the $who in her own view", async ({ me, store }) => {
    await renderHoursPage({
      route: `/hours?period=2026-03&member=${me.id}`,
      user: me,
      store: withMemberRow(store(), { id: me.id, name: me.name, department: null }),
    });

    expect(await within(viewGroup()).findByText(me.name)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Exportar relatório de todos" })).toBeInTheDocument();
    expect(logHoursButton()).not.toBeInTheDocument();
  });

  it("hides + Lançar horas when a re-read of the member fails, even with her numbers kept on the screen", async () => {
    const { queryClient } = await renderHoursPage({
      route: BEATRIZ_VIEW,
      user: director(),
      store: createBankStore("department"),
    });
    const totals = await screen.findByRole("list", { name: "Totais do período" });
    await within(totals).findByText("46h");
    expect(await screen.findByRole("button", { name: "Lançar horas" })).toBeInTheDocument();

    server.use(http.get("*/members/:id/hours", () => apiError(403, "FORBIDDEN_SCOPE")));
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: getGetMemberHoursQueryKey(BEATRIZ_ID) });
    });

    await waitFor(() => expect(logHoursButton()).not.toBeInTheDocument());
    expect(within(totals).getByText("46h")).toBeInTheDocument();
  });

  it("closes the dialog of a member when the URL goes back to another member, so nothing is logged for the wrong one", async () => {
    const user = userEvent.setup();
    const { router } = await renderHoursPage({
      route: BEATRIZ_VIEW,
      extraHandlers: linkOptionsHandlers(),
    });
    expect(await within(viewGroup()).findByText("Beatriz Nunes")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Lançar horas" })).toBeInTheDocument();

    await act(() => router.navigate(`/hours?period=2026-03&member=${DIEGO_ID}`));
    expect(await within(viewGroup()).findByText("Diego Alves")).toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "Lançar horas" }));
    const dialog = await screen.findByRole("dialog", { name: "Lançar horas para Diego Alves" });
    await user.type(
      within(dialog).getByRole("textbox", { name: /^Atividade/ }),
      "Apoio no laboratório",
    );

    await act(() => router.navigate(-1));

    expect(searchOf(router.state.location).get("member")).toBe(BEATRIZ_ID);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(await within(viewGroup()).findByText("Beatriz Nunes")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Lançar horas" })).toBeInTheDocument();
  });

  it("lets the director log hours for the open member of her department: the entry joins the pending queue and the totals, with no reload", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-03-16T12:00:00-03:00"));
    const user = userEvent.setup();
    const spies = createBankSpies();
    const { router } = await renderHoursPage({
      route: BEATRIZ_VIEW,
      user: director(),
      store: createBankStore("department"),
      spies,
      extraHandlers: linkOptionsHandlers(),
    });
    const totals = await screen.findByRole("list", { name: "Totais do período" });
    await within(totals).findByText("46h");
    expect(await screen.findByText("Lançamentos pendentes de validação (2)")).toBeInTheDocument();
    const location = router.state.location;

    const logHours = screen.getByRole("button", { name: "Lançar horas" });
    await user.click(logHours);

    const dialog = await screen.findByRole("dialog", { name: "Lançar horas para Beatriz Nunes" });
    expect(dialog).toHaveAccessibleDescription(/Você está lançando em nome de Beatriz Nunes\./);
    await user.type(
      within(dialog).getByRole("textbox", { name: /^Atividade/ }),
      "Montagem do estande da feira de tecnologia",
    );
    await user.click(within(dialog).getByRole("button", { name: /Categoria/ }));
    await user.click(await screen.findByRole("option", { name: "Evento" }));
    await user.type(within(dialog).getByRole("textbox", { name: /^Horas/ }), "3h");
    await user.click(within(dialog).getByRole("button", { name: "Lançar horas" }));

    expect(await screen.findByText("Horas lançadas para Beatriz Nunes")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(
      requestsTo(spies, "POST", `/members/${BEATRIZ_ID}/hour-entries`).map((r) => r.body),
    ).toEqual([
      expect.objectContaining({ category: "event", date: "2026-03-16", declaredMinutes: 180 }),
    ]);
    await waitFor(() => expect(logHours).toHaveFocus());

    await waitFor(() =>
      expect(
        within(totals)
          .getAllByRole("listitem")
          .map((item) => item.textContent),
      ).toEqual([
        "Total de horas lançadas49h",
        "Horas validadas36h",
        "Pendentes de validação11h",
        "Ajustadas / rejeitadas2h",
      ]),
    );
    expect(await screen.findByText("Lançamentos pendentes de validação (3)")).toBeInTheDocument();
    const queue = screen.getByRole("table", { name: /^Lançamentos pendentes de validação, com/ });
    expect(await within(queue).findByText("16/03")).toBeInTheDocument();
    expect(router.state.location).toBe(location);
  });
});

describe("HoursPage: Lançamentos do membro in the view of a member", () => {
  const STATEMENT = /^Lançamentos do membro, com/;
  const statementTable = () => screen.findByRole("table", { name: STATEMENT });

  function storeWithStatement(scope: "all" | "department" = "all"): BankStore {
    return withMemberStatement(createBankStore(scope));
  }

  /** The text of each of the four totals. */
  function totalsText(): (string | null)[] {
    return within(screen.getByRole("list", { name: "Totais do período" }))
      .getAllByRole("listitem")
      .map((item) => item.textContent);
  }

  function cellsOf(table: HTMLElement, date: string): string[] {
    return within(within(table).getByRole("row", { name: new RegExp(`^${date}`) }))
      .getAllByRole("cell")
      .map((cell) => cell.textContent ?? "");
  }

  /** Revises 06/03 (approved, 4h) to 2h from the pencil of its row, which leaves the toast. */
  async function reviseApprovedEntry(user: UserEvent, table: HTMLElement) {
    await user.click(
      within(table).getByRole("button", { name: /^Editar horas do lançamento de 06\/03:/ }),
    );
    const dialog = await screen.findByRole("dialog", { name: "Editar horas do lançamento" });
    const newValue = within(dialog).getByRole("textbox", { name: /Novo valor/ });
    await user.clear(newValue);
    await user.type(newValue, "2h");
    await user.type(
      within(dialog).getByRole("textbox", { name: /Justificativa da correção/ }),
      "Erro de digitação.",
    );
    await user.click(within(dialog).getByRole("button", { name: "Salvar alteração" }));
    await screen.findByText("Horas validadas corrigidas");
  }

  it("shows the table after the queue of pending entries, as the last block of the view", async () => {
    await renderHoursPage({ route: BEATRIZ_VIEW, store: storeWithStatement() });
    const queue = await screen.findByRole("table", {
      name: /^Lançamentos pendentes de validação, com/,
    });
    const statement = await statementTable();
    await within(statement).findByText("06/03");

    expect(screen.getByText("Lançamentos do membro (7)")).toBeInTheDocument();
    expect(
      queue.compareDocumentPosition(statement) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      screen
        .getAllByRole("region", { name: /^Lançamentos/ })
        .map((region) => region.getAttribute("aria-labelledby"))
        .map((id) => document.getElementById(id ?? "")?.textContent),
    ).toEqual(["Lançamentos pendentes de validação (2)", "Lançamentos do membro (7)"]);
  });

  it("keeps the queue and the table of the member apart for React: no two siblings share a key", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await renderHoursPage({ route: BEATRIZ_VIEW, store: storeWithStatement() });
      const statement = await statementTable();
      await within(statement).findByText("06/03");
      await screen.findByText("Lançamentos pendentes de validação (2)");

      expect(error.mock.calls.filter(([message]) => String(message).includes("same key"))).toEqual(
        [],
      );
    } finally {
      error.mockRestore();
    }
  });

  it("does not show the table in the view of everyone, and asks nothing of a member", async () => {
    const spies = createBankSpies();
    await renderHoursPage({ spies });
    await within(await membersTable()).findByText("Beatriz Nunes");

    expect(screen.queryByRole("table", { name: STATEMENT })).not.toBeInTheDocument();
    expect(screen.queryByText(/^Lançamentos do membro/)).not.toBeInTheDocument();
    expect(requestsTo(spies, "GET", `/members/${BEATRIZ_ID}/hours`)).toEqual([]);
  });

  it("lists every entry of the member in the month of the page, with the pencil on each row for the coordination", async () => {
    await renderHoursPage({ route: BEATRIZ_VIEW, store: storeWithStatement() });
    const statement = await statementTable();
    await within(statement).findByText("06/03");

    expect(
      within(statement)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent),
    ).toEqual([
      "Data",
      "Atividade",
      "Categoria",
      "Origem",
      "Declarado",
      "Validado",
      "Status",
      "Ações",
    ]);
    expect(
      within(statement)
        .getAllByRole("row")
        .slice(1)
        .map((row) => within(row).getAllByRole("cell")[6].textContent),
    ).toEqual([
      "Pendente",
      "Aprovado",
      "Aprovado",
      "Rejeitado",
      "Ajustado",
      "Aprovado",
      "Pendente",
    ]);
    expect(within(statement).getAllByRole("button", { name: /^Editar horas/ })).toHaveLength(7);
  });

  it("asks the hours of the member for the month and the category of the page, a page of 20", async () => {
    const spies = createBankSpies();
    await renderHoursPage({
      route: `${BEATRIZ_VIEW}&category=planning`,
      store: storeWithStatement(),
      spies,
    });
    const statement = await statementTable();
    await within(statement).findByText("07/03");

    const read = requestsTo(spies, "GET", `/members/${BEATRIZ_ID}/hours`)
      .filter((request) => request.url.searchParams.get("limit") === "20")
      .at(-1)?.url.searchParams;
    expect(read?.get("from")).toBe("2026-03-01");
    expect(read?.get("to")).toBe("2026-03-31");
    expect(read?.get("page")).toBe("1");
    expect(read?.get("category")).toBe("planning");
    expect(screen.getByText("Lançamentos do membro (3)")).toBeInTheDocument();
  });

  it("follows the month: another period lists the entries of that month, from the first page", async () => {
    const user = userEvent.setup();
    await renderHoursPage({ route: BEATRIZ_VIEW, store: storeWithStatement() });
    const statement = await statementTable();
    await within(statement).findByText("06/03");

    await user.click(screen.getByRole("button", { name: /Período/ }));
    await user.click(await screen.findByRole("option", { name: "Fevereiro/2026" }));

    await waitFor(() => expect(screen.getByText("Lançamentos do membro (1)")).toBeInTheDocument());
    const february = await statementTable();
    expect(cellsOf(february, "02/02")).toEqual([
      "02/02",
      "Aula de lógica",
      "Aula",
      "Automático",
      "4h",
      "4h",
      "Aprovado",
      "✏️",
    ]);
  });

  it("shows the director the table with no column Ações and no pencil, in her department", async () => {
    await renderHoursPage({
      route: BEATRIZ_VIEW,
      user: director(),
      store: storeWithStatement("department"),
    });
    const statement = await statementTable();
    await within(statement).findByText("06/03");

    expect(
      within(statement)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent),
    ).not.toContain("Ações");
    expect(within(statement).getAllByRole("row")).toHaveLength(8);
    expect(within(statement).queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Editar horas/ })).not.toBeInTheDocument();
  });

  it("updates the row, the totals and the hours of the member after a correction, with no reload", async () => {
    const user = userEvent.setup();
    const spies = createBankSpies();
    await renderHoursPage({ route: BEATRIZ_VIEW, store: storeWithStatement(), spies });
    const totals = await screen.findByRole("list", { name: "Totais do período" });
    await within(totals).findByText("46h");
    const statement = await statementTable();
    await within(statement).findByText("06/03");
    expect(totalsText()).toEqual([
      "Total de horas lançadas46h",
      "Horas validadas36h",
      "Pendentes de validação8h",
      "Ajustadas / rejeitadas2h",
    ]);
    expect(cellsOf(statement, "06/03").slice(4, 7)).toEqual(["4h", "4h", "Aprovado"]);
    const readsBefore = requestsTo(spies, "GET", `/members/${BEATRIZ_ID}/hours`).length;

    await reviseApprovedEntry(user, statement);

    await waitFor(() =>
      expect(totalsText()).toEqual([
        "Total de horas lançadas46h",
        "Horas validadas34h",
        "Pendentes de validação8h",
        "Ajustadas / rejeitadas4h",
      ]),
    );
    expect(screen.getByRole("list", { name: "Totais do período" })).toBe(totals);
    expect(cellsOf(statement, "06/03").slice(4, 7)).toEqual(["4h", "2h", "Ajustado"]);
    // The two reads of the member on the screen were asked again: her totals (one entry) and her statement.
    const reads = requestsTo(spies, "GET", `/members/${BEATRIZ_ID}/hours`).slice(readsBefore);
    expect(reads.map((read) => read.url.searchParams.get("limit")).sort()).toEqual(["1", "20"]);
    expect(requestsTo(spies, "PATCH", "/revise")).toHaveLength(1);
  });

  it("opens the correction of a pending entry as the adjustment of the queue, and the queue and the table both say it was adjusted", async () => {
    const user = userEvent.setup();
    await renderHoursPage({ route: BEATRIZ_VIEW, store: storeWithStatement() });
    const statement = await statementTable();
    await within(statement).findByText("14/03");
    expect(await screen.findByText("Lançamentos pendentes de validação (2)")).toBeInTheDocument();

    await user.click(
      within(statement).getByRole("button", { name: /^Editar horas do lançamento de 14\/03:/ }),
    );
    const dialog = await screen.findByRole("dialog", { name: "Ajustar lançamento" });
    await user.type(within(dialog).getByRole("textbox", { name: /Novo valor/ }), "2h");
    await user.type(within(dialog).getByRole("textbox", { name: /Justificativa/ }), "Em dupla.");
    await user.click(within(dialog).getByRole("button", { name: "Salvar ajuste" }));

    expect(await screen.findByText("Lançamento ajustado")).toBeInTheDocument();
    // The dialog waited for the queue and for the hours of the member: both say it by the time the toast shows.
    expect(screen.getByText("Lançamentos pendentes de validação (1)")).toBeInTheDocument();
    expect(cellsOf(statement, "14/03").slice(4, 7)).toEqual(["4h", "2h", "Ajustado"]);
  });

  it("keeps the adjustment of the queue open until the hours of the member are read again too, so her statement below says Ajustado when the toast shows", async () => {
    const user = userEvent.setup();
    const spies = createBankSpies();
    await renderHoursPage({ route: BEATRIZ_VIEW, store: storeWithStatement(), spies });
    const statement = await statementTable();
    await within(statement).findByText("14/03");
    const queue = await screen.findByRole("table", {
      name: /^Lançamentos pendentes de validação, com/,
    });
    await within(queue).findByText("14/03");
    await user.click(
      within(queue).getByRole("button", { name: "Ajustar lançamento de Beatriz Nunes em 14/03" }),
    );
    const dialog = await screen.findByRole("dialog", { name: "Ajustar lançamento" });
    await user.type(within(dialog).getByRole("textbox", { name: /Novo valor/ }), "2h");
    await user.type(within(dialog).getByRole("textbox", { name: /Justificativa/ }), "Em dupla.");
    const memberReads = () => requestsTo(spies, "GET", `/members/${BEATRIZ_ID}/hours`);
    const readsBefore = memberReads().length;
    const gate = createDeferred();
    spies.memberGate = gate.promise;

    await user.click(within(dialog).getByRole("button", { name: "Salvar ajuste" }));

    // The two reads of the member on the screen (her totals and her statement) are held.
    await waitFor(() => expect(memberReads()).toHaveLength(readsBefore + 2));
    expect(screen.getByRole("dialog", { name: "Ajustar lançamento" })).toBeInTheDocument();
    expect(screen.queryByText("Lançamento ajustado")).not.toBeInTheDocument();
    // React Aria hides the page behind the dialog from the accessibility tree: the row is read with `hidden`.
    const behind = within(statement).getByRole("row", { name: /^14\/03/, hidden: true });
    expect(within(behind).getAllByRole("cell", { hidden: true })[6]).toHaveTextContent("Pendente");

    spies.memberGate = null;
    gate.resolve();

    expect(await screen.findByText("Lançamento ajustado")).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Ajustar lançamento" })).not.toBeInTheDocument();
    expect(cellsOf(statement, "14/03").slice(4, 7)).toEqual(["4h", "2h", "Ajustado"]);
    expect(screen.getByText("Lançamentos pendentes de validação (1)")).toBeInTheDocument();
  });

  it("closes the toast of Ver histórico when the view goes back to Todos", async () => {
    const user = userEvent.setup();
    await renderHoursPage({ route: BEATRIZ_VIEW, store: storeWithStatement() });
    const statement = await statementTable();
    await within(statement).findByText("06/03");
    await reviseApprovedEntry(user, statement);
    const region = screen.getByRole("region", { name: "Notificações" });
    expect(await within(region).findByRole("button", { name: "Ver histórico" })).toBeVisible();

    await user.click(within(viewGroup()).getByRole("button", { name: "Todos" }));

    await waitFor(() =>
      expect(screen.queryByText("Horas validadas corrigidas")).not.toBeInTheDocument(),
    );
    expect(screen.queryByRole("button", { name: "Ver histórico" })).not.toBeInTheDocument();
  });
});
