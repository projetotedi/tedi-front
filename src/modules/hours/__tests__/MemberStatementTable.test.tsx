import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http } from "msw";
import { describe, expect, it } from "vitest";

import { getGetMemberHoursQueryKey } from "@api/generated/hours/hours";
import {
  HourEntryStatus,
  type HourEntryCategory,
  type MemberHourEntryResponseDto,
} from "@api/generated/model";

import { MemberStatementTable } from "../components/MemberStatementTable";
import {
  ANA,
  ANA_ID,
  BEATRIZ_ID,
  buildBeatrizSummary,
  buildEntry,
  buildOwnEntry,
  buildOwnReviewedEntry,
  director,
  ENTRY_0603_ID,
  ENTRY_1403_ID,
  FROM,
  TO,
} from "./bank-fixtures";
import {
  apiError,
  createBankSpies,
  createBankStore,
  requestsTo,
  withMemberStatement,
  type BankStore,
} from "./bank-handlers";
import {
  createDeferred,
  renderBankUi,
  server,
  setupBankTestServer,
  type BankRenderOptions,
} from "./bank-test-utils";

setupBankTestServer();

const JUSTIFICATION = "Erro de digitação: foram 2h, não 4h.";

type User = ReturnType<typeof userEvent.setup>;

interface RenderOptions extends BankRenderOptions {
  memberId?: string;
  category?: HourEntryCategory | null;
}

/** The statement of Beatriz in March, over a store that has her entries of every status. */
function renderStatement({
  memberId = BEATRIZ_ID,
  category = null,
  store = withMemberStatement(createBankStore()),
  ...options
}: RenderOptions = {}) {
  return renderBankUi(
    <MemberStatementTable memberId={memberId} from={FROM} to={TO} category={category} />,
    { store, ...options },
  );
}

/** The table, once its first row is on the screen (`wait`, the day of an entry of the store). */
async function statementTable(wait = "06/03") {
  const table = await screen.findByRole("table", { name: /^Lançamentos do membro, com/ });
  await within(table).findByText(wait);
  return table;
}

function row(table: HTMLElement, date: string): HTMLElement {
  return within(table).getByRole("row", { name: new RegExp(`^${date}`) });
}

function cellsOf(element: HTMLElement): string[] {
  return within(element)
    .getAllByRole("cell")
    .map((cell) => cell.textContent ?? "");
}

/**
 * The cells of a row while a dialog is open: React Aria hides the page behind it from the
 * accessibility tree, so the row is looked up with `hidden`.
 */
function cellsBehindDialog(table: HTMLElement, date: string): string[] {
  const behind = within(table).getByRole("row", { name: new RegExp(`^${date}`), hidden: true });
  return within(behind)
    .getAllByRole("cell", { hidden: true })
    .map((cell) => cell.textContent ?? "");
}

function bodyRows(table: HTMLElement): string[][] {
  return within(table)
    .getAllByRole("row")
    .slice(1)
    .map((tableRow) => cellsOf(tableRow));
}

function headers(table: HTMLElement): string[] {
  return within(table)
    .getAllByRole("columnheader")
    .map((cell) => cell.textContent ?? "");
}

function pencil(table: HTMLElement, date: string): HTMLElement {
  return within(row(table, date)).getByRole("button", {
    name: new RegExp(`^Editar horas do lançamento de ${date}:`),
  });
}

function memberReads(spies: ReturnType<typeof createBankSpies>) {
  return requestsTo(spies, "GET", `/members/${BEATRIZ_ID}/hours`);
}

/** Entries of Beatriz in March beyond the ones of the store, approved, one a day from the 15th. */
function moreEntries(count: number): MemberHourEntryResponseDto[] {
  return Array.from({ length: count }, (_, index) =>
    buildEntry({
      id: `0197a000-0000-7000-8000-0000000f${String(index).padStart(4, "0")}`,
      date: `2026-03-${String(15 + (index % 15)).padStart(2, "0")}`,
      activity: `Atividade ${index + 1}`,
      declaredMinutes: 60,
      status: HourEntryStatus.approved,
      validatedMinutes: 60,
      reviewedAt: "2026-03-16T12:00:00.000Z",
      reviewedById: ANA_ID,
    }),
  );
}

function storeWith(entries: MemberHourEntryResponseDto[]): BankStore {
  const store = createBankStore();
  store.entries.push(...entries);
  return store;
}

/** The store where the coordinator Ana has her own entries, one pending and one approved. */
function storeWithAnaEntries(): BankStore {
  const store = createBankStore();
  store.entries.push(buildOwnEntry(), buildOwnReviewedEntry());
  store.members.push({
    personId: ANA_ID,
    member: ANA,
    entries: 2,
    declaredMinutes: 240,
    bankMinutes: 120,
    pendingEntries: 1,
    pendingMinutes: 120,
  });
  store.memberSummaries.set(ANA_ID, buildBeatrizSummary());
  return store;
}

describe("MemberStatementTable", () => {
  it("lists the entries of the member of every status, the newest day first, with the day, the activity, the category, the origin, the hours and the status", async () => {
    await renderStatement();
    const table = await statementTable();

    expect(screen.getByText("Lançamentos do membro (7)")).toBeInTheDocument();
    expect(headers(table)).toEqual([
      "Data",
      "Atividade",
      "Categoria",
      "Origem",
      "Declarado",
      "Validado",
      "Status",
      "Ações",
    ]);
    expect(bodyRows(table)).toEqual([
      [
        "14/03",
        "Planejamento de conteúdo do bimestre",
        "Planejamento",
        "Manual",
        "4h",
        "—Ainda não validado",
        "Pendente",
        "✏️",
      ],
      [
        "11/03",
        "Monitoria da aula de robóticaAula cancelada",
        "Atendimento",
        "Manual",
        "2h",
        "2h",
        "Aprovado",
        "✏️",
      ],
      [
        "10/03",
        "Aula de lógica de programação",
        "Aula",
        "Automático",
        "2h",
        "2h",
        "Aprovado",
        "✏️",
      ],
      [
        "08/03",
        "Atendimento aos alunos (repetido)Rejeitado pela coordenação: “Lançamento repetido do dia 07/03.”",
        "Atendimento",
        "Manual",
        "2h",
        "0h",
        "Rejeitado",
        "✏️",
      ],
      [
        "07/03",
        "Planejamento do módulo de redesAjustado pela coordenação: “Parte do tempo foi de estudo individual.”",
        "Planejamento",
        "Manual",
        "4h",
        "2h30",
        "Ajustado",
        "✏️",
      ],
      [
        "06/03",
        "Organização do material da feira",
        "Evento",
        "Manual",
        "4h",
        "4h",
        "Aprovado",
        "✏️",
      ],
      [
        "05/03",
        "Planejamento de aula — WhatsApp",
        "Planejamento",
        "Manual",
        "4h",
        "—Ainda não validado",
        "Pendente",
        "✏️",
      ],
    ]);
  });

  it("is a region named by its title, which is the heading of its card", async () => {
    await renderStatement();
    await statementTable();

    const region = screen.getByRole("region", { name: "Lançamentos do membro (7)" });
    expect(within(region).getByRole("heading", { level: 2 })).toHaveTextContent(
      "Lançamentos do membro (7)",
    );
  });

  it("tags the entry linked to a lesson that was cancelled, which is still editable", async () => {
    await renderStatement();
    const table = await statementTable();

    expect(within(row(table, "11/03")).getByText("Aula cancelada")).toBeInTheDocument();
    expect(pencil(table, "11/03")).toBeEnabled();
    expect(within(row(table, "10/03")).queryByText("Aula cancelada")).not.toBeInTheDocument();
  });

  it("asks the period of the view, the first page of 20 and no category", async () => {
    const spies = createBankSpies();
    await renderStatement({ spies });
    await statementTable();

    const read = memberReads(spies).at(-1)?.url.searchParams;
    expect(read?.get("from")).toBe(FROM);
    expect(read?.get("to")).toBe(TO);
    expect(read?.get("page")).toBe("1");
    expect(read?.get("limit")).toBe("20");
    expect(read?.has("category")).toBe(false);
  });

  it("lists only the entries of the category of the view, and says so when it has none", async () => {
    const spies = createBankSpies();
    await renderStatement({ spies, category: "planning" });
    const table = await statementTable("07/03");

    expect(memberReads(spies).at(-1)?.url.searchParams.get("category")).toBe("planning");
    expect(screen.getByText("Lançamentos do membro (3)")).toBeInTheDocument();
    expect(bodyRows(table).map((cells) => [cells[0], cells[2]])).toEqual([
      ["14/03", "Planejamento"],
      ["07/03", "Planejamento"],
      ["05/03", "Planejamento"],
    ]);
  });

  it("says Nenhum lançamento de Aula deste membro no período when the category has no entry of hers", async () => {
    await renderStatement({ category: "lesson", store: createBankStore() });

    expect(
      await screen.findByText("Nenhum lançamento de Aula deste membro no período"),
    ).toBeInTheDocument();
    expect(screen.getByText("Lançamentos do membro (0)")).toBeInTheDocument();
  });

  it("paginates by 20 with Mostrando N de M lançamentos, and asks the page that was chosen", async () => {
    const user = userEvent.setup();
    const spies = createBankSpies();
    // 25 entries in March: the two pending ones and 23 more. The oldest ones are on page 2.
    await renderStatement({ spies, store: storeWith(moreEntries(23)) });
    const table = await statementTable("29/03");
    expect(screen.getByText("Lançamentos do membro (25)")).toBeInTheDocument();
    expect(screen.getByText("Mostrando 20 de 25 lançamentos")).toBeInTheDocument();
    expect(bodyRows(table)).toHaveLength(20);

    const pages = screen.getByRole("navigation", { name: "Páginas dos lançamentos do membro" });
    await user.click(within(pages).getByRole("button", { name: "Página 2" }));

    expect(await screen.findByText("Mostrando 5 de 25 lançamentos")).toBeInTheDocument();
    expect(memberReads(spies).at(-1)?.url.searchParams.get("page")).toBe("2");
    expect(memberReads(spies).at(-1)?.url.searchParams.get("limit")).toBe("20");
    await within(table).findByText("05/03");
    expect(bodyRows(table)).toHaveLength(5);
  });

  it("has no pagination nor the count of the page when everything fits in one", async () => {
    await renderStatement();
    await statementTable();

    expect(
      screen.queryByRole("navigation", { name: "Páginas dos lançamentos do membro" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/^Mostrando/)).not.toBeInTheDocument();
  });

  it("goes back to the last page that exists when the one on the screen is gone", async () => {
    const user = userEvent.setup();
    const store = storeWith(moreEntries(19));
    const { queryClient } = await renderStatement({ store });
    const table = await statementTable("29/03");
    const pages = screen.getByRole("navigation", { name: "Páginas dos lançamentos do membro" });
    await user.click(within(pages).getByRole("button", { name: "Página 2" }));
    await within(table).findByText("05/03");
    expect(screen.getByText("Mostrando 1 de 21 lançamentos")).toBeInTheDocument();

    // The oldest entry is reversed with its lesson: page 2 has nothing left.
    store.entries = store.entries.filter((entry) => entry.date !== "2026-03-05");
    await queryClient.invalidateQueries({ queryKey: getGetMemberHoursQueryKey(BEATRIZ_ID) });

    await waitFor(() => expect(screen.getByText("Lançamentos do membro (20)")).toBeInTheDocument());
    await waitFor(() => expect(bodyRows(table)).toHaveLength(20));
    expect(screen.queryByRole("navigation", { name: /Páginas/ })).not.toBeInTheDocument();
  });

  describe("states", () => {
    it("shows the headers and Carregando os lançamentos do membro… while the first read is on its way", async () => {
      const gate = createDeferred();
      await renderStatement({
        extraHandlers: [
          http.get("*/members/:id/hours", async () => {
            await gate.promise;
          }),
        ],
      });

      expect(await screen.findByText("Carregando os lançamentos do membro…")).toBeInTheDocument();
      expect(screen.getByText("Lançamentos do membro")).toBeInTheDocument();
      const table = screen.getByRole("table", { name: /^Lançamentos do membro, com/ });
      expect(headers(table)).toContain("Status");

      gate.resolve();

      await within(table).findByText("06/03");
      expect(screen.queryByText("Carregando os lançamentos do membro…")).not.toBeInTheDocument();
    });

    it("says Nenhum lançamento deste membro no período when she has none", async () => {
      const store = createBankStore();
      store.entries = store.entries.filter((entry) => entry.personId !== BEATRIZ_ID);
      await renderStatement({ store });

      expect(
        await screen.findByText("Nenhum lançamento deste membro no período"),
      ).toBeInTheDocument();
      expect(screen.getByText("Lançamentos do membro (0)")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /^Editar horas/ })).not.toBeInTheDocument();
    });

    it("shows the error with Tentar de novo, which reads it again", async () => {
      const user = userEvent.setup();
      await renderStatement({
        extraHandlers: [
          http.get("*/members/:id/hours", () => apiError(500, "INTERNAL_ERROR"), { once: true }),
        ],
      });

      expect(
        await screen.findByText("Não foi possível carregar os lançamentos do membro"),
      ).toBeInTheDocument();
      expect(screen.getByRole("alert")).toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Tentar de novo" }));

      const table = await statementTable();
      expect(bodyRows(table)).toHaveLength(7);
      expect(
        screen.queryByText("Não foi possível carregar os lançamentos do membro"),
      ).not.toBeInTheDocument();
    });

    it("keeps the list when a read of it fails after it was on the screen", async () => {
      const { queryClient } = await renderStatement();
      const table = await statementTable();
      server.use(http.get("*/members/:id/hours", () => apiError(500, "INTERNAL_ERROR")));

      await queryClient.invalidateQueries({ queryKey: getGetMemberHoursQueryKey(BEATRIZ_ID) });

      expect(bodyRows(table)).toHaveLength(7);
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it.each([
      [
        "403 FORBIDDEN_SCOPE (a director and a member of another department)",
        "FORBIDDEN_SCOPE",
        "Você só vê os lançamentos de membros do seu departamento.",
      ],
      [
        "403 FORBIDDEN (a profile that lost the permission)",
        "FORBIDDEN",
        "Você não tem permissão para ver os lançamentos deste membro.",
      ],
    ])("tells a %s in words, as text and not as a failure", async (_case, code, text) => {
      await renderStatement({
        extraHandlers: [http.get("*/members/:id/hours", () => apiError(403, code))],
      });

      expect(await screen.findByText(text)).toBeInTheDocument();
      expect(screen.getByText("Lançamentos do membro")).toBeInTheDocument();
      expect(screen.queryByRole("table")).not.toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Tentar de novo" })).not.toBeInTheDocument();
    });
  });

  describe("the pencil", () => {
    it("gives the coordination the column Ações with a pencil on every row, of every status", async () => {
      await renderStatement();
      const table = await statementTable();

      const pencils = within(table).getAllByRole("button");
      expect(pencils).toHaveLength(7);
      for (const button of pencils) {
        expect(button).toBeEnabled();
        expect(button).toHaveTextContent("✏️");
        expect(within(button).getByText("✏️")).toHaveAttribute("aria-hidden", "true");
        expect(button).toHaveClass("min-h-11", "min-w-11");
      }
      expect(pencils.map((button) => button.getAttribute("aria-label"))).toEqual([
        "Editar horas do lançamento de 14/03: Planejamento de conteúdo do bimestre",
        "Editar horas do lançamento de 11/03: Monitoria da aula de robótica",
        "Editar horas do lançamento de 10/03: Aula de lógica de programação",
        "Editar horas do lançamento de 08/03: Atendimento aos alunos (repetido)",
        "Editar horas do lançamento de 07/03: Planejamento do módulo de redes",
        "Editar horas do lançamento de 06/03: Organização do material da feira",
        "Editar horas do lançamento de 05/03: Planejamento de aula — WhatsApp",
      ]);
    });

    it("shows the director the table with every row and no column Ações, nor a pencil", async () => {
      await renderStatement({
        user: director(),
        store: withMemberStatement(createBankStore("department")),
      });
      const table = await statementTable();

      expect(headers(table)).toEqual([
        "Data",
        "Atividade",
        "Categoria",
        "Origem",
        "Declarado",
        "Validado",
        "Status",
      ]);
      expect(bodyRows(table)).toHaveLength(7);
      expect(bodyRows(table)[0]).toEqual([
        "14/03",
        "Planejamento de conteúdo do bimestre",
        "Planejamento",
        "Manual",
        "4h",
        "—Ainda não validado",
        "Pendente",
      ]);
      expect(within(table).queryByRole("button")).not.toBeInTheDocument();
      expect(screen.queryByText("✏️")).not.toBeInTheDocument();
    });

    it("turns off the pencil on the person's own entries, whatever their status, with the hint as its description", async () => {
      await renderStatement({ memberId: ANA_ID, store: storeWithAnaEntries() });
      const table = await statementTable("09/03");

      expect(screen.getByText("Lançamentos do membro (2)")).toBeInTheDocument();
      for (const date of ["16/03", "09/03"]) {
        const own = pencil(table, date);
        expect(own).toBeDisabled();
        expect(own).toHaveAccessibleDescription("Você não pode revisar o próprio lançamento.");
      }
    });
  });

  describe("editing the hours of an entry", () => {
    it("opens the adjustment of a pending entry, which is what the queue does, and saves it with PATCH …/adjust", async () => {
      const user = userEvent.setup();
      const spies = createBankSpies();
      await renderStatement({ spies });
      const table = await statementTable();

      await user.click(pencil(table, "14/03"));

      const dialog = await screen.findByRole("dialog", { name: "Ajustar lançamento" });
      expect(
        within(dialog).getByText("Lançado pelo próprio membro em 14/03 · pendente de validação"),
      ).toBeInTheDocument();
      await user.type(within(dialog).getByRole("textbox", { name: /Novo valor/ }), "2h");
      await user.type(
        within(dialog).getByRole("textbox", { name: /Justificativa/ }),
        "Feito em dupla.",
      );
      await user.click(within(dialog).getByRole("button", { name: "Salvar ajuste" }));

      expect(await screen.findByText("Lançamento ajustado")).toBeInTheDocument();
      expect(screen.getByText("Beatriz Nunes: 4h declaradas, 2h validadas.")).toBeInTheDocument();
      expect(
        requestsTo(spies, "PATCH", `/hour-entries/${ENTRY_1403_ID}/adjust`).map(
          (request) => request.body,
        ),
      ).toEqual([{ validatedMinutes: 120, justification: "Feito em dupla." }]);
      expect(requestsTo(spies, "PATCH", `/hour-entries/${ENTRY_1403_ID}/revise`)).toEqual([]);
      // The dialog waited for the hours of the member: the row says it by the time the toast shows.
      expect(cellsOf(row(table, "14/03")).slice(4, 7)).toEqual(["4h", "2h", "Ajustado"]);
    });

    /** Opens the adjustment of the pending entry of 14/03 from its pencil and fills it: 2h and a justification. */
    async function fillAdjustmentOf1403(user: User, table: HTMLElement): Promise<HTMLElement> {
      await user.click(pencil(table, "14/03"));
      const dialog = await screen.findByRole("dialog", { name: "Ajustar lançamento" });
      await user.type(within(dialog).getByRole("textbox", { name: /Novo valor/ }), "2h");
      await user.type(
        within(dialog).getByRole("textbox", { name: /Justificativa/ }),
        "Feito em dupla.",
      );
      return dialog;
    }

    it("keeps the adjustment of a pending entry open until the hours of the member are read again, so the row says Ajustado when the dialog is gone", async () => {
      const user = userEvent.setup();
      const spies = createBankSpies();
      await renderStatement({ spies });
      const table = await statementTable();
      const dialog = await fillAdjustmentOf1403(user, table);
      const readsBefore = memberReads(spies).length;
      const gate = createDeferred();
      spies.memberGate = gate.promise;
      const save = within(dialog).getByRole("button", { name: "Salvar ajuste" });

      await user.click(save);

      // It was saved, and the hours of the member were asked again: that read is held.
      await waitFor(() =>
        expect(requestsTo(spies, "PATCH", `/hour-entries/${ENTRY_1403_ID}/adjust`)).toHaveLength(1),
      );
      await waitFor(() => expect(memberReads(spies)).toHaveLength(readsBefore + 1));
      // The dialog waits for it: still open and busy, with no toast, and the row is still pending.
      expect(screen.getByRole("dialog", { name: "Ajustar lançamento" })).toBeInTheDocument();
      expect(save).toHaveAttribute("aria-disabled", "true");
      expect(screen.queryByText("Lançamento ajustado")).not.toBeInTheDocument();
      expect(cellsBehindDialog(table, "14/03").slice(4, 7)).toEqual([
        "4h",
        "—Ainda não validado",
        "Pendente",
      ]);

      spies.memberGate = null;
      gate.resolve();

      expect(await screen.findByText("Lançamento ajustado")).toBeInTheDocument();
      expect(screen.queryByRole("dialog", { name: "Ajustar lançamento" })).not.toBeInTheDocument();
      // Nothing to wait for: the dialog already did, so the row is the one of the API.
      expect(cellsOf(row(table, "14/03")).slice(4, 7)).toEqual(["4h", "2h", "Ajustado"]);
      expect(requestsTo(spies, "PATCH", `/hour-entries/${ENTRY_1403_ID}/adjust`)).toHaveLength(1);
    });

    it.each([
      ["approved", "06/03"],
      ["adjusted", "07/03"],
      ["rejected", "08/03"],
    ])("opens the correction of a %s entry, which sends PATCH …/revise", async (_status, date) => {
      const user = userEvent.setup();
      const spies = createBankSpies();
      await renderStatement({ spies });
      const table = await statementTable();

      await user.click(pencil(table, date));

      const dialog = await screen.findByRole("dialog", { name: "Editar horas do lançamento" });
      expect(screen.queryByRole("dialog", { name: "Ajustar lançamento" })).not.toBeInTheDocument();
      const newValue = within(dialog).getByRole("textbox", { name: /Novo valor/ });
      await user.clear(newValue);
      await user.type(newValue, "1h");
      await user.type(within(dialog).getByRole("textbox", { name: /Justificativa/ }), "Corrigido.");
      await user.click(within(dialog).getByRole("button", { name: "Salvar alteração" }));

      expect(await screen.findByText("Horas validadas corrigidas")).toBeInTheDocument();
      const [call] = requestsTo(spies, "PATCH", "/revise");
      expect(call.body).toEqual({ validatedMinutes: 60, justification: "Corrigido." });
      expect(requestsTo(spies, "PATCH", "/adjust")).toEqual([]);
    });

    it("updates the row after saving: the new status, the validated hours and the justification", async () => {
      const user = userEvent.setup();
      await renderStatement();
      const table = await statementTable();
      expect(cellsOf(row(table, "06/03")).slice(4, 7)).toEqual(["4h", "4h", "Aprovado"]);

      await user.click(pencil(table, "06/03"));
      const dialog = await screen.findByRole("dialog", { name: "Editar horas do lançamento" });
      const newValue = within(dialog).getByRole("textbox", { name: /Novo valor/ });
      await user.clear(newValue);
      await user.type(newValue, "2h");
      await user.type(
        within(dialog).getByRole("textbox", { name: /Justificativa/ }),
        JUSTIFICATION,
      );
      await user.click(within(dialog).getByRole("button", { name: "Salvar alteração" }));

      expect(await screen.findByText("Horas validadas corrigidas")).toBeInTheDocument();
      // The dialog waited for the list to be read again: the row already says it.
      expect(cellsOf(row(table, "06/03")).slice(4, 7)).toEqual(["4h", "2h", "Ajustado"]);
      expect(cellsOf(row(table, "06/03"))[1]).toBe(
        `Organização do material da feiraAjustado pela coordenação: “${JUSTIFICATION}”`,
      );
      // It stays where it was, and the table has the same entries.
      expect(bodyRows(table)).toHaveLength(7);
      expect(screen.getByText("Lançamentos do membro (7)")).toBeInTheDocument();
    });

    it("says in the toast whose entry changed and from which validated hours to which, with Ver histórico", async () => {
      const user = userEvent.setup();
      await renderStatement();
      const table = await statementTable();

      await user.click(pencil(table, "07/03"));
      const dialog = await screen.findByRole("dialog", { name: "Editar horas do lançamento" });
      const newValue = within(dialog).getByRole("textbox", { name: /Novo valor/ });
      await user.clear(newValue);
      await user.type(newValue, "3h");
      await user.type(
        within(dialog).getByRole("textbox", { name: /Justificativa/ }),
        JUSTIFICATION,
      );
      await user.click(within(dialog).getByRole("button", { name: "Salvar alteração" }));

      expect(await screen.findByText("Horas validadas corrigidas")).toBeInTheDocument();
      expect(screen.getByText("Beatriz Nunes: validado de 2h30 para 3h.")).toBeInTheDocument();
      const region = screen.getByRole("region", { name: "Notificações" });
      expect(within(region).getByRole("button", { name: "Ver histórico" })).toBeInTheDocument();
      expect(screen.queryByRole("dialog", { name: "Editar horas do lançamento" })).toBeNull();
    });

    it("gives the focus to the title when the dialog closes after saving", async () => {
      const user = userEvent.setup();
      await renderStatement();
      const table = await statementTable();

      await user.click(pencil(table, "06/03"));
      const dialog = await screen.findByRole("dialog", { name: "Editar horas do lançamento" });
      const newValue = within(dialog).getByRole("textbox", { name: /Novo valor/ });
      await user.clear(newValue);
      await user.type(newValue, "2h");
      await user.type(within(dialog).getByRole("textbox", { name: /Justificativa/ }), "Corrigido.");
      await user.click(within(dialog).getByRole("button", { name: "Salvar alteração" }));

      await screen.findByText("Horas validadas corrigidas");
      await waitFor(() => expect(screen.getByText("Lançamentos do membro (7)")).toHaveFocus());
    });

    it("opens the history from Ver histórico of the toast, with the correction and its justification, and closing it gives the focus to the title", async () => {
      const user = userEvent.setup();
      await renderStatement();
      const table = await statementTable();
      await user.click(pencil(table, "06/03"));
      const dialog = await screen.findByRole("dialog", { name: "Editar horas do lançamento" });
      const newValue = within(dialog).getByRole("textbox", { name: /Novo valor/ });
      await user.clear(newValue);
      await user.type(newValue, "2h");
      await user.type(
        within(dialog).getByRole("textbox", { name: /Justificativa/ }),
        JUSTIFICATION,
      );
      await user.click(within(dialog).getByRole("button", { name: "Salvar alteração" }));
      const region = await screen.findByRole("region", { name: "Notificações" });

      await user.click(await within(region).findByRole("button", { name: "Ver histórico" }));

      const history = await screen.findByRole("dialog", { name: "Histórico do lançamento" });
      expect(within(history).getByText("Beatriz Nunes · Evento · 06/03")).toBeInTheDocument();
      expect(
        within(history).getByText("Situação atual: Ajustado · declarado 4h · validado 2h"),
      ).toBeInTheDocument();
      expect(
        await within(history).findByText("Ana Paula Torres ajustou de 4h para 2h"),
      ).toBeInTheDocument();
      expect(within(history).getByText(`Justificativa: “${JUSTIFICATION}”`)).toBeInTheDocument();
      const buttons = within(history).getAllByRole("button", { name: "Fechar" });

      await user.click(buttons[buttons.length - 1]);

      await waitFor(() =>
        expect(
          screen.queryByRole("dialog", { name: "Histórico do lançamento" }),
        ).not.toBeInTheDocument(),
      );
      await waitFor(() => expect(screen.getByText("Lançamentos do membro (7)")).toHaveFocus());
    });

    it("closes the dialog and reads the list again when the entry was removed or reversed meanwhile", async () => {
      const user = userEvent.setup();
      const store = withMemberStatement(createBankStore());
      await renderStatement({ store });
      const table = await statementTable();
      await user.click(pencil(table, "06/03"));
      const dialog = await screen.findByRole("dialog", { name: "Editar horas do lançamento" });
      const newValue = within(dialog).getByRole("textbox", { name: /Novo valor/ });
      await user.clear(newValue);
      await user.type(newValue, "2h");
      await user.type(within(dialog).getByRole("textbox", { name: /Justificativa/ }), "Corrigido.");
      // Somebody reversed it in the meantime.
      store.entries = store.entries.filter((entry) => entry.id !== ENTRY_0603_ID);

      await user.click(within(dialog).getByRole("button", { name: "Salvar alteração" }));

      expect(
        await screen.findByText(
          "Este lançamento foi removido ou estornado. A lista foi atualizada.",
        ),
      ).toBeInTheDocument();
      expect(screen.queryByRole("dialog", { name: "Editar horas do lançamento" })).toBeNull();
      await waitFor(() => expect(within(table).queryByText("06/03")).not.toBeInTheDocument());
      expect(screen.getByText("Lançamentos do membro (6)")).toBeInTheDocument();
      await waitFor(() => expect(screen.getByText("Lançamentos do membro (6)")).toHaveFocus());
    });

    it("says the entry is no longer pending when somebody reviewed it first, and reads the list again", async () => {
      const user = userEvent.setup();
      const store = withMemberStatement(createBankStore());
      await renderStatement({ store });
      const table = await statementTable();
      await user.click(pencil(table, "14/03"));
      const dialog = await screen.findByRole("dialog", { name: "Ajustar lançamento" });
      await user.type(within(dialog).getByRole("textbox", { name: /Novo valor/ }), "2h");
      await user.type(within(dialog).getByRole("textbox", { name: /Justificativa/ }), "Dupla.");
      store.entries = store.entries.map((entry) =>
        entry.id === ENTRY_1403_ID
          ? { ...entry, status: HourEntryStatus.approved, validatedMinutes: 240 }
          : entry,
      );

      await user.click(within(dialog).getByRole("button", { name: "Salvar ajuste" }));

      expect(await screen.findByText("Este lançamento já não está pendente.")).toBeInTheDocument();
      expect(screen.queryByRole("dialog", { name: "Ajustar lançamento" })).toBeNull();
      // The lists were read again before the dialog closed: the row is the one of the API.
      expect(cellsOf(row(table, "14/03"))[6]).toBe("Aprovado");
    });

    it("keeps the dialog open until the hours of the member are read again when somebody reviewed the pending entry first, and then closes it with the row already updated", async () => {
      const user = userEvent.setup();
      const spies = createBankSpies();
      const store = withMemberStatement(createBankStore());
      await renderStatement({ spies, store });
      const table = await statementTable();
      const dialog = await fillAdjustmentOf1403(user, table);
      // Somebody else approved it in the meantime.
      store.entries = store.entries.map((entry) =>
        entry.id === ENTRY_1403_ID
          ? { ...entry, status: HourEntryStatus.approved, validatedMinutes: 240 }
          : entry,
      );
      const readsBefore = memberReads(spies).length;
      const gate = createDeferred();
      spies.memberGate = gate.promise;

      await user.click(within(dialog).getByRole("button", { name: "Salvar ajuste" }));

      await waitFor(() =>
        expect(requestsTo(spies, "PATCH", `/hour-entries/${ENTRY_1403_ID}/adjust`)).toHaveLength(1),
      );
      await waitFor(() => expect(memberReads(spies)).toHaveLength(readsBefore + 1));
      expect(screen.getByRole("dialog", { name: "Ajustar lançamento" })).toBeInTheDocument();
      expect(screen.queryByText("Este lançamento já não está pendente.")).not.toBeInTheDocument();
      expect(cellsBehindDialog(table, "14/03")[6]).toBe("Pendente");

      spies.memberGate = null;
      gate.resolve();

      expect(await screen.findByText("Este lançamento já não está pendente.")).toBeInTheDocument();
      expect(screen.queryByRole("dialog", { name: "Ajustar lançamento" })).not.toBeInTheDocument();
      expect(cellsOf(row(table, "14/03"))[6]).toBe("Aprovado");
    });

    it("gives the focus back to the pencil when the dialog is closed with Voltar, with nothing sent", async () => {
      const user = userEvent.setup();
      const spies = createBankSpies();
      await renderStatement({ spies });
      const table = await statementTable();
      await user.click(pencil(table, "06/03"));
      const dialog = await screen.findByRole("dialog", { name: "Editar horas do lançamento" });

      await user.click(within(dialog).getByRole("button", { name: "Voltar" }));

      await waitFor(() =>
        expect(screen.queryByRole("dialog", { name: "Editar horas do lançamento" })).toBeNull(),
      );
      await waitFor(() => expect(pencil(table, "06/03")).toHaveFocus());
      expect(requestsTo(spies, "PATCH", "/revise")).toEqual([]);
      expect(cellsOf(row(table, "06/03"))[6]).toBe("Aprovado");
    });
  });
});
