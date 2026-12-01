import { screen, waitFor, within } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { MyEntriesDialog } from "../components/MyEntriesDialog";
import {
  ATTENDANCE_PENDING,
  buildEntry,
  createHoursStore,
  entryHistoryHandler,
  entryId,
  filteredPageOf,
  myHourEntriesHandler,
  pageOf,
  removeMyHourEntryHandler,
  STATEMENT,
  type HistoryCall,
  type ListCall,
} from "./entries-handlers";
import {
  createDeferred,
  renderWithProviders,
  server,
  setupHoursEntriesTestServer,
} from "./entries-test-utils";

setupHoursEntriesTestServer();

const SERVER_ERROR = { statusCode: 500, error: "INTERNAL_SERVER_ERROR" };
const REMOVE_E4 = "Remover o lançamento de 08/03: Feira de tecnologia (evento externo)";
const HISTORY_E2 = "Histórico do lançamento de 12/03: Planejamento de conteúdo do bimestre";
const HISTORY_E6 = "Histórico do lançamento de 28/02: Material de apoio sem comprovação";

const statement = () => screen.getByRole("dialog", { name: "Meus lançamentos" });
const table = () => within(statement()).getByRole("table", { name: "Meus lançamentos" });
const list = () => within(statement()).getByRole("region", { name: "Meus lançamentos" });
const filters = () => within(statement()).getByRole("group", { name: "Filtros do extrato" });
const statusFilter = () => within(filters()).getByRole("button", { name: /Status/ });
const categoryFilter = () => within(filters()).getByRole("button", { name: /Categoria/ });

/** The day of each row of the statement, top to bottom. */
function datesOfRows(): (string | null)[] {
  return within(table())
    .getAllByRole("row")
    .slice(1)
    .map((row) => within(row).getAllByRole("cell")[0].textContent);
}

async function choose(user: UserEvent, filter: HTMLElement, option: string) {
  await user.click(filter);
  await user.click(await screen.findByRole("option", { name: option }));
}

/** The options a filter offers, in its order; it closes the list on the option already chosen. */
async function optionsOf(user: UserEvent, filter: HTMLElement): Promise<(string | null)[]> {
  await user.click(filter);
  const options = await screen.findAllByRole("option");
  const labels = options.map((option) => option.textContent);
  await user.click(options[0]);
  return labels;
}

/** The cells of the row whose accessible name (the text of the row) matches `name`. */
function cellsOfRow(name: RegExp): HTMLElement[] {
  return within(within(table()).getByRole("row", { name })).getAllByRole("cell");
}

/** `count` pending entries of Ana, the newest first, named "Lançamento 1" and on. */
function manyEntries(count: number) {
  return Array.from({ length: count }, (_, index) =>
    buildEntry({ id: entryId(100 + index), activity: `Lançamento ${index + 1}` }),
  );
}

async function renderStatement() {
  const onClose = vi.fn();
  const view = await renderWithProviders(<MyEntriesDialog onClose={onClose} />);
  await screen.findByRole("dialog", { name: "Meus lançamentos" });
  return { ...view, onClose };
}

describe("MyEntriesDialog", () => {
  it("after removing, the row leaves the statement and the focus goes to the list", async () => {
    const store = createHoursStore();
    server.use(...store.handlers);
    const user = userEvent.setup();
    await renderStatement();
    await within(statement()).findByText("Feira de tecnologia (evento externo)");

    await user.click(within(statement()).getByRole("button", { name: REMOVE_E4 }));
    const confirm = await screen.findByRole("dialog", { name: "Remover lançamento" });
    await user.click(within(confirm).getByRole("button", { name: "Remover lançamento" }));

    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Remover lançamento" })).not.toBeInTheDocument(),
    );
    expect(
      within(table()).queryByText("Feira de tecnologia (evento externo)"),
    ).not.toBeInTheDocument();
    await waitFor(() => expect(list()).toHaveFocus());
    expect(store.entries.map((entry) => entry.id)).not.toContain(entryId(4));
  });

  it("asks the first page of 20 and lists the statement newest first, with the seven columns of the Figma", async () => {
    const onCall = vi.fn<(call: ListCall) => void>();
    server.use(myHourEntriesHandler({ onCall }));
    await renderStatement();
    await within(statement()).findByText("Reunião de coordenação");

    expect(onCall).toHaveBeenCalledExactlyOnceWith({
      page: "1",
      limit: "20",
      status: null,
      category: null,
    });
    expect(
      within(table())
        .getAllByRole("columnheader")
        .map((header) => header.textContent),
    ).toEqual(["Data", "Atividade", "Categoria", "Declarado", "Validado", "Status", "Ações"]);
    expect(
      within(table())
        .getAllByRole("row")
        .slice(1)
        .map((row) => within(row).getAllByRole("cell")[0].textContent),
    ).toEqual(["14/03", "12/03", "10/03", "08/03", "05/03", "28/02", "20/02", "15/02"]);
    expect(cellsOfRow(/Atendimento a membro novo/)[2]).toHaveTextContent(/^Atendimento$/);
  });

  it("shows Status: todos and Categoria: todas above the table and asks the statement with no status nor category", async () => {
    const onCall = vi.fn<(call: ListCall) => void>();
    server.use(myHourEntriesHandler({ onCall }));
    await renderStatement();
    await within(statement()).findByText("Reunião de coordenação");

    expect(statusFilter()).toHaveTextContent("Status: todos");
    expect(categoryFilter()).toHaveTextContent("Categoria: todas");
    expect(
      filters().compareDocumentPosition(table()) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // The region of the list keeps only the list: the filters stay when it is read again.
    expect(list()).not.toContainElement(filters());
    expect(onCall).toHaveBeenCalledExactlyOnceWith({
      page: "1",
      limit: "20",
      status: null,
      category: null,
    });
  });

  it("asks status=adjusted from page 1 and lists only the adjusted entries when Status is Ajustado", async () => {
    const onCall = vi.fn<(call: ListCall) => void>();
    server.use(myHourEntriesHandler({ onCall }));
    const user = userEvent.setup();
    const { router } = await renderStatement();
    await within(statement()).findByText("Reunião de coordenação");

    await choose(user, statusFilter(), "Ajustado");

    await waitFor(() => expect(datesOfRows()).toEqual(["12/03"]));
    expect(list()).not.toHaveAttribute("aria-busy");
    expect(statusFilter()).toHaveTextContent("Status: Ajustado");
    expect(onCall).toHaveBeenLastCalledWith({
      page: "1",
      limit: "20",
      status: "adjusted",
      category: null,
    });
    // The filters live in the dialog: the URL of the profile does not change.
    expect(router.state.location.search).toBe("");
  });

  it("combines Categoria with Status: asks both and lists the entries that match both", async () => {
    const onCall = vi.fn<(call: ListCall) => void>();
    server.use(myHourEntriesHandler({ onCall }));
    const user = userEvent.setup();
    await renderStatement();
    await within(statement()).findByText("Reunião de coordenação");

    await choose(user, categoryFilter(), "Planejamento");

    await waitFor(() => expect(datesOfRows()).toEqual(["12/03", "20/02"]));
    expect(categoryFilter()).toHaveTextContent("Categoria: Planejamento");
    expect(onCall).toHaveBeenLastCalledWith({
      page: "1",
      limit: "20",
      status: null,
      category: "planning",
    });

    await choose(user, statusFilter(), "Aprovado");

    await waitFor(() => expect(datesOfRows()).toEqual(["20/02"]));
    expect(onCall).toHaveBeenLastCalledWith({
      page: "1",
      limit: "20",
      status: "approved",
      category: "planning",
    });
  });

  it("goes back to page 1 when a filter changes", async () => {
    const onCall = vi.fn<(call: ListCall) => void>();
    const entries = manyEntries(21);
    server.use(myHourEntriesHandler({ onCall, response: (call) => filteredPageOf(entries, call) }));
    const user = userEvent.setup();
    await renderStatement();
    await within(statement()).findByText("Lançamento 1");
    await user.click(within(statement()).getByRole("button", { name: "Página 2" }));
    await within(statement()).findByText("Lançamento 21");

    await choose(user, statusFilter(), "Pendente");

    expect(await within(statement()).findByText("Lançamento 1")).toBeInTheDocument();
    expect(onCall).toHaveBeenLastCalledWith({
      page: "1",
      limit: "20",
      status: "pending",
      category: null,
    });
    expect(within(statement()).queryByText("Lançamento 21")).not.toBeInTheDocument();
  });

  it("offers every status and every category of the contract, Aula included, in the order of the contract", async () => {
    server.use(myHourEntriesHandler());
    const user = userEvent.setup();
    await renderStatement();
    await within(statement()).findByText("Reunião de coordenação");

    expect(await optionsOf(user, statusFilter())).toEqual([
      "Todos",
      "Pendente",
      "Aprovado",
      "Ajustado",
      "Rejeitado",
    ]);
    expect(await optionsOf(user, categoryFilter())).toEqual([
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

  it("says Nenhum lançamento com esses filtros, and Limpar filtros clears both and gives the focus to Status", async () => {
    const onCall = vi.fn<(call: ListCall) => void>();
    server.use(myHourEntriesHandler({ onCall }));
    const user = userEvent.setup();
    await renderStatement();
    await within(statement()).findByText("Reunião de coordenação");
    await choose(user, statusFilter(), "Aprovado");
    await waitFor(() => expect(datesOfRows()).toEqual(["14/03", "10/03", "05/03", "20/02"]));

    await choose(user, categoryFilter(), "Reunião");

    expect(
      await within(statement()).findByRole("heading", {
        name: "Nenhum lançamento com esses filtros",
      }),
    ).toBeInTheDocument();
    expect(
      within(statement()).getByText(
        "Troque o status ou a categoria, ou limpe os filtros para ver o extrato inteiro.",
      ),
    ).toBeInTheDocument();
    expect(
      within(statement()).queryByRole("heading", { name: "Nenhum lançamento ainda" }),
    ).not.toBeInTheDocument();
    expect(within(table()).getAllByRole("columnheader")).toHaveLength(7);

    await user.click(within(statement()).getByRole("button", { name: "Limpar filtros" }));

    await waitFor(() => expect(datesOfRows()).toHaveLength(8));
    expect(statusFilter()).toHaveFocus();
    expect(statusFilter()).toHaveTextContent("Status: todos");
    expect(categoryFilter()).toHaveTextContent("Categoria: todas");
    expect(onCall).toHaveBeenLastCalledWith({
      page: "1",
      limit: "20",
      status: null,
      category: null,
    });
  });

  it("shows the review note under the activity of an adjusted and a rejected entry, in quotes", async () => {
    server.use(myHourEntriesHandler());
    await renderStatement();
    await within(statement()).findByText("Reunião de coordenação");

    expect(cellsOfRow(/Planejamento de conteúdo do bimestre/)[1]).toHaveTextContent(
      "Planejamento de conteúdo do bimestreAjustado pela coordenação: “Feito em dupla: cada pessoa registra 2h.”",
    );
    expect(cellsOfRow(/Material de apoio sem comprovação/)[1]).toHaveTextContent(
      "Material de apoio sem comprovaçãoRejeitado pela coordenação: “Sem link do material. Lance de novo com o link.”",
    );
    expect(cellsOfRow(/Reunião de coordenação/)[1]).toHaveTextContent(/^Reunião de coordenação$/);
    expect(within(statement()).getAllByText(/pela coordenação:/)).toHaveLength(2);
  });

  it("does not show a review note on an approved or a pending entry, even if the API sends one", async () => {
    const entries = [
      buildEntry({
        id: entryId(1),
        activity: "Reunião de coordenação",
        status: "approved",
        validatedMinutes: 240,
        reviewNote: "Nota que não devia aparecer.",
      }),
      buildEntry({
        id: entryId(4),
        activity: "Feira de tecnologia (evento externo)",
        status: "pending",
        reviewNote: "Outra nota que não devia aparecer.",
      }),
    ];
    server.use(myHourEntriesHandler({ response: (call) => pageOf(entries, call) }));
    await renderStatement();
    await within(statement()).findByText("Reunião de coordenação");

    expect(cellsOfRow(/Reunião de coordenação/)[1]).toHaveTextContent(/^Reunião de coordenação$/);
    expect(cellsOfRow(/Feira de tecnologia/)[1]).toHaveTextContent(
      /^Feira de tecnologia \(evento externo\)$/,
    );
    expect(within(statement()).queryByText(/não devia aparecer/)).not.toBeInTheDocument();
    expect(within(statement()).queryByText(/pela coordenação/)).not.toBeInTheDocument();
  });

  it("shows 1h30 and 1h40 in hours", async () => {
    server.use(myHourEntriesHandler());
    await renderStatement();
    await within(statement()).findByText("Reunião de coordenação");

    const calendar = cellsOfRow(/Planejamento do calendário do bimestre/);
    expect(calendar[3]).toHaveTextContent(/^1h30$/);
    expect(calendar[4]).toHaveTextContent(/^1h30$/);
    expect(cellsOfRow(/Cobertura de aula substituta/)[3]).toHaveTextContent(/^1h40$/);
    expect(within(statement()).queryByText(/\d+\s*min\b/)).not.toBeInTheDocument();
  });

  it("offers Remover only on pending entries that did not come from the attendance", async () => {
    const entries = [...STATEMENT.slice(0, 3), ATTENDANCE_PENDING, ...STATEMENT.slice(3)];
    server.use(myHourEntriesHandler({ response: (call) => pageOf(entries, call) }));
    await renderStatement();
    await within(statement()).findByText("Reunião de coordenação");

    const actionsOf = (name: RegExp) => within(table()).getAllByRole("row", { name });
    for (const name of [/^08\/03 Feira/, /^15\/02 Cobertura/]) {
      expect(
        within(actionsOf(name)[0]).getByRole("button", { name: /^Remover o lançamento/ }),
      ).toBeInTheDocument();
    }
    for (const name of [/^14\/03/, /^12\/03/, /^05\/03/, /^28\/02/, /^20\/02/]) {
      expect(
        within(actionsOf(name)[0]).queryByRole("button", { name: /^Remover/ }),
      ).not.toBeInTheDocument();
    }
    // The two of 10/03 are lesson hours: the approved one and the pending one (e9).
    const lessons = actionsOf(/^10\/03/);
    expect(lessons).toHaveLength(2);
    for (const row of lessons) expect(within(row).queryByRole("button")).not.toBeInTheDocument();
    expect(within(lessons[1]).getByText("Pendente")).toBeInTheDocument();
    expect(within(table()).getAllByRole("button", { name: /^Remover/ })).toHaveLength(2);
  });

  it("offers Histórico only on adjusted and rejected entries, named by the day and the activity", async () => {
    server.use(myHourEntriesHandler());
    await renderStatement();
    await within(statement()).findByText("Reunião de coordenação");

    const buttons = within(table()).getAllByRole("button", { name: /^Histórico/ });
    expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual([
      HISTORY_E2,
      HISTORY_E6,
    ]);
    for (const button of buttons) expect(button).toHaveTextContent(/^Histórico$/);
    expect(
      within(within(table()).getByRole("row", { name: /^12\/03/ })).getByText("Ajustado"),
    ).toBeInTheDocument();
    expect(
      within(within(table()).getByRole("row", { name: /^28\/02/ })).getByText("Rejeitado"),
    ).toBeInTheDocument();
    // Approved and pending entries have no history to offer: 14/03, 10/03, 05/03 and 20/02 are
    // approved, 08/03 and 15/02 are pending.
    for (const name of [/^14\/03/, /^10\/03/, /^08\/03/, /^05\/03/, /^20\/02/, /^15\/02/]) {
      expect(
        within(within(table()).getByRole("row", { name })).queryByRole("button", {
          name: /^Histórico/,
        }),
      ).not.toBeInTheDocument();
    }
  });

  it("opens the history of the entry over the statement, with the name of the person, and Esc gives the focus back to Histórico", async () => {
    const onHistory = vi.fn<(call: HistoryCall) => void>();
    server.use(myHourEntriesHandler(), entryHistoryHandler({ onCall: onHistory }));
    const user = userEvent.setup();
    const { onClose } = await renderStatement();
    await within(statement()).findByText("Reunião de coordenação");
    const history = within(table()).getByRole("button", { name: HISTORY_E2 });

    await user.click(history);

    const dialog = await screen.findByRole("dialog", { name: "Histórico do lançamento" });
    expect(within(dialog).getByText("Ana Paula Torres · Planejamento · 12/03")).toBeInTheDocument();
    expect(within(dialog).getByText("Planejamento de conteúdo do bimestre")).toBeInTheDocument();
    expect(
      within(dialog).getByText("Situação atual: Ajustado · declarado 3h · validado 2h"),
    ).toBeInTheDocument();
    expect(
      await within(dialog).findByText("Juliana Prado ajustou de 3h para 2h"),
    ).toBeInTheDocument();
    expect(onHistory).toHaveBeenCalledExactlyOnceWith({ id: entryId(2) });
    // The statement stays behind, hidden from the tree while the history is on top of it, and its
    // X is turned off: it does not close under the history.
    const behind = screen.getByRole("dialog", { name: "Meus lançamentos", hidden: true });
    expect(screen.queryByRole("dialog", { name: "Meus lançamentos" })).not.toBeInTheDocument();
    const [statementX] = within(behind).getAllByRole("button", { name: "Fechar", hidden: true });
    expect(statementX).toBeDisabled();

    await user.keyboard("{Escape}");

    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Histórico do lançamento" }),
      ).not.toBeInTheDocument(),
    );
    expect(onClose).not.toHaveBeenCalled();
    expect(statement()).toBeInTheDocument();
    await waitFor(() => expect(history).toHaveFocus());
  });

  it("opens the history of a rejected entry with its reason", async () => {
    server.use(myHourEntriesHandler(), entryHistoryHandler());
    const user = userEvent.setup();
    await renderStatement();
    await within(statement()).findByText("Reunião de coordenação");

    await user.click(within(table()).getByRole("button", { name: HISTORY_E6 }));

    const dialog = await screen.findByRole("dialog", { name: "Histórico do lançamento" });
    expect(within(dialog).getByText("Ana Paula Torres · Outros · 28/02")).toBeInTheDocument();
    expect(
      await within(dialog).findByText("Juliana Prado rejeitou o lançamento"),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText("Motivo: “Sem link do material. Lance de novo com o link.”"),
    ).toBeInTheDocument();
  });

  it("names each Remover by the day and the activity", async () => {
    server.use(myHourEntriesHandler());
    await renderStatement();
    await within(statement()).findByText("Reunião de coordenação");

    const buttons = within(table()).getAllByRole("button", { name: /^Remover/ });
    expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual([
      REMOVE_E4,
      "Remover o lançamento de 15/02: Cobertura de aula substituta",
    ]);
    expect(buttons[0]).toHaveTextContent(/^Remover$/);
  });

  it("shows the pagination only past 20 entries and asks the next page", async () => {
    const onCall = vi.fn<(call: ListCall) => void>();
    const entries = manyEntries(21);
    server.use(myHourEntriesHandler({ onCall, response: (call) => pageOf(entries, call) }));
    const user = userEvent.setup();
    await renderStatement();
    await within(statement()).findByText("Lançamento 1");

    const pages = within(statement()).getByRole("navigation", { name: "Paginação do extrato" });
    await user.click(within(pages).getByRole("button", { name: "Página 2" }));

    expect(await within(statement()).findByText("Lançamento 21")).toBeInTheDocument();
    expect(within(statement()).queryByText("Lançamento 1")).not.toBeInTheDocument();
    expect(onCall).toHaveBeenLastCalledWith({
      page: "2",
      limit: "20",
      status: null,
      category: null,
    });
  });

  it("has no pagination with 20 entries or fewer", async () => {
    const entries = manyEntries(20);
    server.use(myHourEntriesHandler({ response: (call) => pageOf(entries, call) }));
    await renderStatement();
    await within(statement()).findByText("Lançamento 20");

    expect(within(statement()).queryByRole("navigation")).not.toBeInTheDocument();
  });

  it("keeps the page on screen, busy, while the next one loads", async () => {
    const entries = manyEntries(21);
    const nextPage = createDeferred();
    server.use(
      myHourEntriesHandler({
        response: (call) => pageOf(entries, call),
      }),
    );
    const user = userEvent.setup();
    await renderStatement();
    await within(statement()).findByText("Lançamento 1");

    server.use(
      myHourEntriesHandler({
        delay: nextPage.promise,
        response: (call) => pageOf(entries, call),
      }),
    );
    await user.click(within(statement()).getByRole("button", { name: "Página 2" }));

    await waitFor(() => expect(list()).toHaveAttribute("aria-busy", "true"));
    expect(within(statement()).getByText("Lançamento 1")).toBeInTheDocument();

    nextPage.resolve();

    expect(await within(statement()).findByText("Lançamento 21")).toBeInTheDocument();
    expect(list()).not.toHaveAttribute("aria-busy");
  });

  it("keeps the headers and shows the loading state", async () => {
    const response = createDeferred();
    server.use(myHourEntriesHandler({ delay: response.promise }));
    await renderStatement();

    expect(within(table()).getAllByRole("columnheader")).toHaveLength(7);
    expect(within(statement()).getByRole("status")).toHaveTextContent(
      "Carregando os seus lançamentos…",
    );

    response.resolve();

    expect(await within(statement()).findByText("Reunião de coordenação")).toBeInTheDocument();
    expect(within(statement()).queryByRole("status")).not.toBeInTheDocument();
  });

  it("shows the empty state", async () => {
    server.use(myHourEntriesHandler({ response: (call) => pageOf([], call) }));
    await renderStatement();

    expect(
      await within(statement()).findByRole("heading", { name: "Nenhum lançamento ainda" }),
    ).toBeInTheDocument();
    expect(
      within(statement()).getByText(
        "Use + Lançar horas no seu perfil para registrar horas de planejamento, eventos e gestão.",
      ),
    ).toBeInTheDocument();
    expect(within(table()).getAllByRole("columnheader")).toHaveLength(7);
    expect(within(statement()).queryByRole("navigation")).not.toBeInTheDocument();
  });

  it("shows the error state with Tentar de novo, which asks again", async () => {
    server.use(myHourEntriesHandler({ error: SERVER_ERROR }));
    const user = userEvent.setup();
    await renderStatement();

    const alert = await within(statement()).findByRole("alert");
    expect(alert).toHaveTextContent("Não foi possível carregar os seus lançamentos");
    expect(alert).toHaveTextContent("Verifique a conexão e tente de novo.");
    expect(within(table()).getAllByRole("columnheader")).toHaveLength(7);

    server.use(myHourEntriesHandler());
    await user.click(within(statement()).getByRole("button", { name: "Tentar de novo" }));

    expect(await within(statement()).findByText("Reunião de coordenação")).toBeInTheDocument();
    expect(within(statement()).queryByRole("alert")).not.toBeInTheDocument();
  });

  it("closes with Fechar, with the X and with Esc", async () => {
    server.use(myHourEntriesHandler());
    const user = userEvent.setup();
    const { onClose } = await renderStatement();
    await within(statement()).findByText("Reunião de coordenação");

    const [closeX, closeFooter] = within(statement()).getAllByRole("button", { name: "Fechar" });
    await user.click(closeFooter);
    expect(onClose).toHaveBeenCalledTimes(1);

    await user.click(closeX);
    expect(onClose).toHaveBeenCalledTimes(2);

    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it("opens Remover lançamento over the statement, and Voltar gives the focus back to that Remover", async () => {
    server.use(myHourEntriesHandler());
    const user = userEvent.setup();
    const { onClose } = await renderStatement();
    await within(statement()).findByText("Reunião de coordenação");
    const remove = within(table()).getByRole("button", { name: REMOVE_E4 });

    await user.click(remove);

    const confirm = await screen.findByRole("dialog", { name: "Remover lançamento" });
    // The statement stays behind, hidden from the tree while the confirmation is on top of it.
    expect(
      screen.getByRole("dialog", { name: "Meus lançamentos", hidden: true }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Meus lançamentos" })).not.toBeInTheDocument();
    // Esc closes the one on top only.
    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Remover lançamento" })).not.toBeInTheDocument(),
    );
    expect(onClose).not.toHaveBeenCalled();
    await waitFor(() => expect(remove).toHaveFocus());

    await user.click(remove);
    const again = await screen.findByRole("dialog", { name: "Remover lançamento" });
    expect(again).not.toBe(confirm);
    await user.click(within(again).getByRole("button", { name: "Voltar" }));

    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Remover lançamento" })).not.toBeInTheDocument(),
    );
    await waitFor(() => expect(remove).toHaveFocus());
    expect(onClose).not.toHaveBeenCalled();
  });

  it("goes back a page when the only entry of the last page is removed", async () => {
    let entries = manyEntries(21);
    const onCall = vi.fn<(call: ListCall) => void>();
    server.use(
      myHourEntriesHandler({ onCall, response: (call) => pageOf(entries, call) }),
      removeMyHourEntryHandler({
        onRemoved: (id) => {
          entries = entries.filter((entry) => entry.id !== id);
        },
      }),
    );
    const user = userEvent.setup();
    await renderStatement();
    await within(statement()).findByText("Lançamento 1");
    await user.click(within(statement()).getByRole("button", { name: "Página 2" }));
    await within(statement()).findByText("Lançamento 21");

    await user.click(
      within(table()).getByRole("button", { name: /^Remover o lançamento de .*: Lançamento 21$/ }),
    );
    const confirm = await screen.findByRole("dialog", { name: "Remover lançamento" });
    await user.click(within(confirm).getByRole("button", { name: "Remover lançamento" }));

    expect(await within(statement()).findByText("Lançamento 1")).toBeInTheDocument();
    expect(within(statement()).queryByText("Lançamento 21")).not.toBeInTheDocument();
    expect(onCall).toHaveBeenLastCalledWith({
      page: "1",
      limit: "20",
      status: null,
      category: null,
    });
    expect(within(statement()).queryByRole("navigation")).not.toBeInTheDocument();
  });

  it("after a refusal that the entry changed, Voltar takes the focus to the list", async () => {
    // The coordination validated the 08/03 meanwhile: the API refuses, and the list read again shows it approved.
    let entries = STATEMENT;
    server.use(
      myHourEntriesHandler({ response: (call) => pageOf(entries, call) }),
      removeMyHourEntryHandler({
        error: { statusCode: 409, error: "ENTRY_NOT_PENDING" },
        onCall: () => {
          entries = STATEMENT.map((entry) =>
            entry.id === entryId(4)
              ? { ...entry, status: "approved", validatedMinutes: 240 }
              : entry,
          );
        },
      }),
    );
    const user = userEvent.setup();
    await renderStatement();
    await within(statement()).findByText("Feira de tecnologia (evento externo)");

    await user.click(within(table()).getByRole("button", { name: REMOVE_E4 }));
    const confirm = await screen.findByRole("dialog", { name: "Remover lançamento" });
    await user.click(within(confirm).getByRole("button", { name: "Remover lançamento" }));
    await within(confirm).findByText(
      "A coordenação já validou este lançamento. Ele não pode mais ser removido.",
    );
    // The list behind was read again: the 08/03 has no Remover any more.
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: REMOVE_E4, hidden: true }),
      ).not.toBeInTheDocument(),
    );

    await user.click(within(confirm).getByRole("button", { name: "Voltar" }));

    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Remover lançamento" })).not.toBeInTheDocument(),
    );
    await waitFor(() => expect(list()).toHaveFocus());
  });
});
