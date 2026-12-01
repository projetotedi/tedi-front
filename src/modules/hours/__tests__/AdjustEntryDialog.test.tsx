import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";

import {
  BEATRIZ_ID,
  buildEntry,
  ENTRY_0603_ID,
  ENTRY_0703_ID,
  ENTRY_0803_ID,
  ENTRY_1403_ID,
} from "./bank-fixtures";
import {
  apiError,
  createBankSpies,
  createBankStore,
  requestsTo,
  withMemberStatement,
  type BankSpies,
  type BankStore,
} from "./bank-handlers";
import {
  createDeferred,
  renderBankRoutes,
  setupBankTestServer,
  type BankRenderOptions,
} from "./bank-test-utils";

setupBankTestServer();

/**
 * Two presses before React renders again: the second one still sees the button free, which is the
 * race the guard of the double submit exists for (user-event lets React render between clicks).
 */
function pressTwiceAtOnce(element: HTMLElement) {
  act(() => {
    element.click();
    element.click();
  });
}

const JUSTIFICATION = "Feito em dupla com o Rafael: cada um registra 2h.";

type User = ReturnType<typeof userEvent.setup>;

async function renderAndOpen(user: User, options: BankRenderOptions = {}) {
  const view = await renderBankRoutes({ route: "/hours?period=2026-03", ...options });
  const queue = await screen.findByRole("table", {
    name: /^Lançamentos pendentes de validação, com/,
  });
  await within(queue).findByText("14/03");

  await user.click(
    within(queue).getByRole("button", { name: "Ajustar lançamento de Beatriz Nunes em 14/03" }),
  );

  const dialog = await screen.findByRole("dialog", { name: "Ajustar lançamento" });
  return { ...view, queue, dialog };
}

function adjustBodies(spies: BankSpies): unknown[] {
  return requestsTo(spies, "PATCH", `/hour-entries/${ENTRY_1403_ID}/adjust`).map(
    (request) => request.body,
  );
}

async function fill(user: User, dialog: HTMLElement, newValue: string, justification: string) {
  if (newValue !== "") {
    await user.type(
      within(dialog).getByRole("textbox", { name: /Novo valor \(horas\)/ }),
      newValue,
    );
  }
  if (justification !== "") {
    await user.type(within(dialog).getByRole("textbox", { name: /Justificativa/ }), justification);
  }
}

describe("AdjustEntryDialog", () => {
  it("shows the summary, the declared value turned off and the required fields", async () => {
    const user = userEvent.setup();
    const { dialog } = await renderAndOpen(user);

    expect(within(dialog).getByText("Beatriz Nunes · Planejamento · 14/03")).toBeInTheDocument();
    expect(within(dialog).getByText("Planejamento de conteúdo do bimestre")).toBeInTheDocument();
    expect(
      within(dialog).getByText("Lançado pelo próprio membro em 14/03 · pendente de validação"),
    ).toBeInTheDocument();
    const declared = within(dialog).getByRole("textbox", { name: "Valor declarado" });
    expect(declared).toBeDisabled();
    expect(declared).toHaveValue("4h");
    expect(within(dialog).getByRole("textbox", { name: /Novo valor \(horas\)/ })).toBeRequired();
    expect(within(dialog).getByRole("textbox", { name: /Justificativa/ })).toBeRequired();
    expect(
      within(dialog).getByText("Obrigatória. O membro vê este texto no extrato."),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText("O valor declarado (4h) continua registrado ao lado do ajuste."),
    ).toBeInTheDocument();
  });

  it("shows the error on Justificativa and sends nothing when saving without a justification", async () => {
    const user = userEvent.setup();
    const spies = createBankSpies();
    const { dialog } = await renderAndOpen(user, { spies });
    await fill(user, dialog, "2h", "");

    await user.click(within(dialog).getByRole("button", { name: "Salvar ajuste" }));

    const justification = within(dialog).getByRole("textbox", { name: /Justificativa/ });
    await waitFor(() => expect(justification).toHaveAttribute("aria-invalid", "true"));
    expect(within(dialog).getByText("Escreva a justificativa.")).toBeInTheDocument();
    expect(justification).toHaveAccessibleDescription("Escreva a justificativa.");
    expect(adjustBodies(spies)).toEqual([]);
  });

  it.each([
    ["", "Informe o novo valor."],
    ["2:30", "Use o formato 2h ou 2h30."],
    ["25h", "Informe um valor entre 0h01 e 24h."],
    ["4h", "O novo valor precisa ser diferente do declarado."],
  ])("shows the error of Novo valor %j on the field and sends nothing", async (value, message) => {
    const user = userEvent.setup();
    const spies = createBankSpies();
    const { dialog } = await renderAndOpen(user, { spies });
    await fill(user, dialog, value, JUSTIFICATION);

    await user.click(within(dialog).getByRole("button", { name: "Salvar ajuste" }));

    const newValue = within(dialog).getByRole("textbox", { name: /Novo valor \(horas\)/ });
    await waitFor(() => expect(newValue).toHaveAttribute("aria-invalid", "true"));
    expect(newValue).toHaveAccessibleDescription(message);
    expect(adjustBodies(spies)).toEqual([]);
  });

  it("says the limit of the contract when the justification is too long", async () => {
    const user = userEvent.setup();
    const spies = createBankSpies();
    const { dialog } = await renderAndOpen(user, { spies });
    await fill(user, dialog, "2h", "");
    const justification = within(dialog).getByRole("textbox", { name: /Justificativa/ });
    await user.click(justification);
    await user.paste("a".repeat(501));

    await user.click(within(dialog).getByRole("button", { name: "Salvar ajuste" }));

    await waitFor(() =>
      expect(justification).toHaveAccessibleDescription("Use até 500 caracteres."),
    );
    expect(adjustBodies(spies)).toEqual([]);
  });

  it("says the new validated hours in the notice while the value is typed", async () => {
    const user = userEvent.setup();
    const { dialog } = await renderAndOpen(user);
    const newValue = within(dialog).getByRole("textbox", { name: /Novo valor \(horas\)/ });

    await user.type(newValue, "2h");

    expect(
      within(dialog).getByText(
        "O valor declarado (4h) continua registrado ao lado do ajuste. As horas validadas passam a ser 2h.",
      ),
    ).toBeInTheDocument();

    await user.type(newValue, "99");

    expect(
      within(dialog).getByText("O valor declarado (4h) continua registrado ao lado do ajuste."),
    ).toBeInTheDocument();
  });

  it("shows the error on Novo valor when the API says it did not change", async () => {
    const user = userEvent.setup();
    const { dialog } = await renderAndOpen(user, {
      extraHandlers: [
        http.patch("*/hour-entries/:id/adjust", () => apiError(400, "ADJUSTED_MINUTES_UNCHANGED")),
      ],
    });
    await fill(user, dialog, "2h", JUSTIFICATION);

    await user.click(within(dialog).getByRole("button", { name: "Salvar ajuste" }));

    const newValue = within(dialog).getByRole("textbox", { name: /Novo valor \(horas\)/ });
    await waitFor(() =>
      expect(newValue).toHaveAccessibleDescription(
        "O novo valor precisa ser diferente do declarado.",
      ),
    );
    expect(newValue).toHaveFocus();
    expect(screen.getByRole("dialog", { name: "Ajustar lançamento" })).toBeInTheDocument();
  });

  it("saves the adjustment, closes, refreshes the queue and the totals and shows the toast with Ver histórico", async () => {
    const user = userEvent.setup();
    const spies = createBankSpies();
    const { dialog, queue } = await renderAndOpen(user, { spies });
    await fill(user, dialog, "2h", JUSTIFICATION);

    await user.click(within(dialog).getByRole("button", { name: "Salvar ajuste" }));

    expect(await screen.findByText("Lançamento ajustado")).toBeInTheDocument();
    expect(screen.getByText("Beatriz Nunes: 4h declaradas, 2h validadas.")).toBeInTheDocument();
    expect(
      within(screen.getByRole("region", { name: "Notificações" })).getByRole("button", {
        name: "Ver histórico",
      }),
    ).toBeInTheDocument();
    expect(adjustBodies(spies)).toEqual([{ validatedMinutes: 120, justification: JUSTIFICATION }]);
    expect(screen.queryByRole("dialog", { name: "Ajustar lançamento" })).not.toBeInTheDocument();
    expect(within(queue).queryByText("14/03")).not.toBeInTheDocument();
    expect(screen.getByText("Lançamentos pendentes de validação (2)")).toHaveFocus();
    const totals = screen.getByRole("list", { name: "Totais do período" });
    await waitFor(() =>
      expect(
        within(totals)
          .getAllByRole("listitem")
          .map((item) => item.textContent),
      ).toEqual([
        "Total de horas lançadas312h",
        "Horas validadas278h",
        "Pendentes de validação8h",
        "Ajustadas / rejeitadas26h",
      ]),
    );
  });

  it("keeps Salvar ajuste busy and the dialog open until the queue answers again", async () => {
    const user = userEvent.setup();
    const spies = createBankSpies();
    const { dialog } = await renderAndOpen(user, { spies });
    await fill(user, dialog, "2h", JUSTIFICATION);
    const gate = createDeferred();
    spies.queueGate = gate.promise;
    const save = within(dialog).getByRole("button", { name: "Salvar ajuste" });

    await user.click(save);

    await waitFor(() => expect(adjustBodies(spies)).toHaveLength(1));
    await waitFor(() => expect(save).toHaveAttribute("aria-disabled", "true"));
    expect(screen.getByRole("dialog", { name: "Ajustar lançamento" })).toBeInTheDocument();
    await user.click(save);
    expect(adjustBodies(spies)).toHaveLength(1);

    spies.queueGate = null;
    gate.resolve();

    expect(await screen.findByText("Lançamento ajustado")).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Ajustar lançamento" })).not.toBeInTheDocument();
    expect(adjustBodies(spies)).toHaveLength(1);
  });

  it("closes the history opened from Ver histórico with the focus on the title of the queue", async () => {
    const user = userEvent.setup();
    const { dialog } = await renderAndOpen(user);
    await fill(user, dialog, "2h", JUSTIFICATION);
    await user.click(within(dialog).getByRole("button", { name: "Salvar ajuste" }));
    const region = screen.getByRole("region", { name: "Notificações" });
    await user.click(await within(region).findByRole("button", { name: "Ver histórico" }));
    const history = await screen.findByRole("dialog", { name: "Histórico do lançamento" });
    const buttons = within(history).getAllByRole("button", { name: "Fechar" });

    await user.click(buttons[buttons.length - 1]);

    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Histórico do lançamento" }),
      ).not.toBeInTheDocument(),
    );
    await waitFor(() =>
      expect(screen.getByText("Lançamentos pendentes de validação (2)")).toHaveFocus(),
    );
  });

  it("says in the toast the hours that were sent, whatever the answer carries", async () => {
    const user = userEvent.setup();
    const answer = buildEntry({
      id: ENTRY_1403_ID,
      date: "2026-03-14",
      status: "adjusted",
      validatedMinutes: null,
    });
    const { dialog } = await renderAndOpen(user, {
      extraHandlers: [http.patch("*/hour-entries/:id/adjust", () => HttpResponse.json(answer))],
    });
    await fill(user, dialog, "2h", JUSTIFICATION);

    await user.click(within(dialog).getByRole("button", { name: "Salvar ajuste" }));

    expect(
      await screen.findByText("Beatriz Nunes: 4h declaradas, 2h validadas."),
    ).toBeInTheDocument();
  });

  it("opens the history from Ver histórico of the toast", async () => {
    const user = userEvent.setup();
    const { dialog } = await renderAndOpen(user);
    await fill(user, dialog, "2h", JUSTIFICATION);
    await user.click(within(dialog).getByRole("button", { name: "Salvar ajuste" }));
    const region = screen.getByRole("region", { name: "Notificações" });

    await user.click(await within(region).findByRole("button", { name: "Ver histórico" }));

    const history = await screen.findByRole("dialog", { name: "Histórico do lançamento" });
    expect(
      within(history).getByText("Situação atual: Ajustado · declarado 4h · validado 2h"),
    ).toBeInTheDocument();
    expect(
      await within(history).findByText("Ana Paula Torres ajustou de 4h para 2h"),
    ).toBeInTheDocument();
    expect(within(history).getByText(`Justificativa: “${JUSTIFICATION}”`)).toBeInTheDocument();
    expect(screen.queryByText("Lançamento ajustado")).not.toBeInTheDocument();
  });

  it("closes and refreshes the queue when the entry is no longer pending", async () => {
    const user = userEvent.setup();
    const store = createBankStore();
    const { dialog, queue } = await renderAndOpen(user, { store });
    await fill(user, dialog, "2h", JUSTIFICATION);
    // Somebody else reviewed it in the meantime.
    store.entries = store.entries.map((entry) =>
      entry.id === ENTRY_1403_ID ? { ...entry, status: "approved", validatedMinutes: 240 } : entry,
    );

    await user.click(within(dialog).getByRole("button", { name: "Salvar ajuste" }));

    expect(await screen.findByText("Este lançamento já não está pendente.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Ajustar lançamento" })).not.toBeInTheDocument();
    await waitFor(() => expect(within(queue).queryByText("14/03")).not.toBeInTheDocument());
  });

  it("shows a VALIDATION_FAILED of the API on the fields it points at", async () => {
    const user = userEvent.setup();
    const { dialog } = await renderAndOpen(user, {
      extraHandlers: [
        http.patch("*/hour-entries/:id/adjust", () =>
          apiError(400, "VALIDATION_FAILED", [
            { field: "justification", message: "must not be blank" },
            { field: "validatedMinutes", message: "must be at most 1440" },
          ]),
        ),
      ],
    });
    await fill(user, dialog, "2h", JUSTIFICATION);

    await user.click(within(dialog).getByRole("button", { name: "Salvar ajuste" }));

    const newValue = within(dialog).getByRole("textbox", { name: /Novo valor \(horas\)/ });
    await waitFor(() =>
      expect(newValue).toHaveAccessibleDescription("Informe um valor entre 0h01 e 24h."),
    );
    expect(
      within(dialog).getByRole("textbox", { name: /Justificativa/ }),
    ).toHaveAccessibleDescription("Escreva a justificativa.");
    expect(newValue).toHaveFocus();
  });

  it.each([
    ["a VALIDATION_FAILED with no field of the form", apiError(400, "VALIDATION_FAILED", [])],
    ["the person's own entry", apiError(409, "SELF_REVIEW_NOT_ALLOWED")],
  ])("shows an alert for %s", async (_case, response) => {
    const user = userEvent.setup();
    const { dialog } = await renderAndOpen(user, {
      extraHandlers: [http.patch("*/hour-entries/:id/adjust", () => response.clone())],
    });
    await fill(user, dialog, "2h", JUSTIFICATION);

    await user.click(within(dialog).getByRole("button", { name: "Salvar ajuste" }));

    const alert = await within(dialog).findByRole("alert");
    expect(alert).toHaveTextContent(
      response.status === 409
        ? "Você não pode revisar o próprio lançamento."
        : "Não foi possível salvar o ajuste. Tente de novo.",
    );
  });

  it("keeps the dialog open with an alert when saving fails", async () => {
    const user = userEvent.setup();
    const { dialog } = await renderAndOpen(user, {
      extraHandlers: [http.patch("*/hour-entries/:id/adjust", () => apiError(500, "INTERNAL"))],
    });
    await fill(user, dialog, "2h", JUSTIFICATION);

    await user.click(within(dialog).getByRole("button", { name: "Salvar ajuste" }));

    const alert = await within(dialog).findByRole("alert");
    expect(alert).toHaveTextContent("Não foi possível salvar o ajuste. Tente de novo.");
    expect(screen.getByRole("dialog", { name: "Ajustar lançamento" })).toBeInTheDocument();
  });

  it("Escape and the × close without sending", async () => {
    const user = userEvent.setup();
    const spies = createBankSpies();
    const { dialog, queue } = await renderAndOpen(user, { spies });
    await fill(user, dialog, "2h", JUSTIFICATION);

    await user.keyboard("{Escape}");

    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Ajustar lançamento" })).not.toBeInTheDocument(),
    );
    await user.click(
      within(queue).getByRole("button", { name: "Ajustar lançamento de Beatriz Nunes em 14/03" }),
    );
    const again = await screen.findByRole("dialog", { name: "Ajustar lançamento" });
    await user.click(within(again).getByRole("button", { name: "Fechar" }));

    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Ajustar lançamento" })).not.toBeInTheDocument(),
    );
    expect(adjustBodies(spies)).toEqual([]);
  });

  it("sends one PATCH when Salvar ajuste is pressed twice in a row", async () => {
    const user = userEvent.setup();
    const spies = createBankSpies();
    const { dialog } = await renderAndOpen(user, { spies });
    await fill(user, dialog, "2h", JUSTIFICATION);

    pressTwiceAtOnce(within(dialog).getByRole("button", { name: "Salvar ajuste" }));

    expect(await screen.findByText("Lançamento ajustado")).toBeInTheDocument();
    expect(adjustBodies(spies)).toHaveLength(1);
  });

  it("Voltar closes without sending", async () => {
    const user = userEvent.setup();
    const spies = createBankSpies();
    const { dialog, queue } = await renderAndOpen(user, { spies });
    await fill(user, dialog, "2h", JUSTIFICATION);

    await user.click(within(dialog).getByRole("button", { name: "Voltar" }));

    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Ajustar lançamento" })).not.toBeInTheDocument(),
    );
    expect(adjustBodies(spies)).toEqual([]);
    expect(within(queue).getByText("14/03")).toBeInTheDocument();
  });
});

/*
 * The revision of the validated hours of a reviewed entry (GUS-209): the same dialog, opened by the
 * pencil of a row of "Lançamentos do membro", in the view of Beatriz. The entries of the store are
 * the ones of `withMemberStatement`: 06/03 approved (4h), 07/03 adjusted (4h declared, 2h30
 * validated, with a note), 08/03 rejected (2h declared, with a reason).
 */

const BEATRIZ_VIEW = `/hours?period=2026-03&member=${BEATRIZ_ID}`;
const REVISION = "Erro de digitação: foram 2h, não 4h.";
const REVISE_DIALOG = "Editar horas do lançamento";

async function renderAndOpenRevision(
  user: User,
  date: string,
  options: BankRenderOptions & { store?: BankStore } = {},
) {
  const store = options.store ?? withMemberStatement(createBankStore());
  const view = await renderBankRoutes({ route: BEATRIZ_VIEW, ...options, store });
  const statement = await screen.findByRole("table", { name: /^Lançamentos do membro, com/ });
  await within(statement).findByText(date);

  await user.click(
    within(statement).getByRole("button", {
      name: new RegExp(`^Editar horas do lançamento de ${date}:`),
    }),
  );

  const dialog = await screen.findByRole("dialog", { name: REVISE_DIALOG });
  return { ...view, store, statement, dialog };
}

function reviseBodies(spies: BankSpies, entryId: string): unknown[] {
  return requestsTo(spies, "PATCH", `/hour-entries/${entryId}/revise`).map(
    (request) => request.body,
  );
}

function newValueField(dialog: HTMLElement): HTMLElement {
  return within(dialog).getByRole("textbox", { name: /Novo valor \(horas\)/ });
}

function justificationField(dialog: HTMLElement): HTMLElement {
  return within(dialog).getByRole("textbox", { name: /Justificativa da correção/ });
}

/** Replaces the new value, which starts with the current validated hours, and writes the justification. */
async function fillRevision(
  user: User,
  dialog: HTMLElement,
  newValue: string,
  justification: string,
) {
  const field = newValueField(dialog);
  await user.clear(field);
  if (newValue !== "") await user.type(field, newValue);
  if (justification !== "") await user.type(justificationField(dialog), justification);
}

function rowOf(statement: HTMLElement, date: string): HTMLElement {
  return within(statement).getByRole("row", { name: new RegExp(`^${date}`) });
}

function rowCells(statement: HTMLElement, date: string): string[] {
  return within(rowOf(statement, date))
    .getAllByRole("cell")
    .map((cell) => cell.textContent ?? "");
}

describe("AdjustEntryDialog: Editar horas do lançamento", () => {
  it("shows the summary with the day it was reviewed, the declared and the current validated hours turned off, and the new value starting with the current ones", async () => {
    const user = userEvent.setup();
    const { dialog } = await renderAndOpenRevision(user, "07/03");

    expect(within(dialog).getByText("Beatriz Nunes · Planejamento · 07/03")).toBeInTheDocument();
    expect(within(dialog).getByText("Planejamento do módulo de redes")).toBeInTheDocument();
    expect(
      within(dialog).getByText("Lançado pelo próprio membro em 07/03 · ajustado em 08/03"),
    ).toBeInTheDocument();
    const declared = within(dialog).getByRole("textbox", { name: "Valor declarado" });
    expect(declared).toBeDisabled();
    expect(declared).toHaveValue("4h");
    const current = within(dialog).getByRole("textbox", { name: "Validado atual" });
    expect(current).toBeDisabled();
    expect(current).toHaveValue("2h30");
    expect(newValueField(dialog)).toBeRequired();
    expect(newValueField(dialog)).toHaveValue("2h30");
    expect(justificationField(dialog)).toBeRequired();
    expect(justificationField(dialog)).toHaveValue("");
    expect(
      within(dialog).getByText(
        "Obrigatória. Fica no histórico do lançamento. O membro a vê no extrato quando as horas validadas ficam diferentes das declaradas.",
      ),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Salvar alteração" })).toBeEnabled();
    expect(within(dialog).getByRole("button", { name: "Voltar" })).toBeEnabled();
  });

  it("shows what the coordination wrote the last time: the justification of an adjusted entry", async () => {
    const user = userEvent.setup();
    const { dialog } = await renderAndOpenRevision(user, "07/03");

    expect(
      within(dialog).getByText(
        "Justificativa anterior: “Parte do tempo foi de estudo individual.”",
      ),
    ).toBeInTheDocument();
    expect(within(dialog).queryByText(/^Motivo da rejeição/)).not.toBeInTheDocument();
  });

  it("shows the reason of a rejected entry, which has 0h validated, and starts with no new value", async () => {
    const user = userEvent.setup();
    const { dialog } = await renderAndOpenRevision(user, "08/03");

    expect(
      within(dialog).getByText("Motivo da rejeição: “Lançamento repetido do dia 07/03.”"),
    ).toBeInTheDocument();
    expect(within(dialog).queryByText(/^Justificativa anterior/)).not.toBeInTheDocument();
    expect(
      within(dialog).getByText("Lançado pelo próprio membro em 08/03 · rejeitado em 09/03"),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole("textbox", { name: "Validado atual" })).toHaveValue("0h");
    expect(within(dialog).getByRole("textbox", { name: "Valor declarado" })).toHaveValue("2h");
    expect(newValueField(dialog)).toHaveValue("");
  });

  it("shows no previous justification for an approved entry, which has none", async () => {
    const user = userEvent.setup();
    const { dialog } = await renderAndOpenRevision(user, "06/03");

    expect(
      within(dialog).getByText("Lançado pelo próprio membro em 06/03 · aprovado em 07/03"),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole("textbox", { name: "Validado atual" })).toHaveValue("4h");
    expect(newValueField(dialog)).toHaveValue("4h");
    expect(within(dialog).queryByText(/^Justificativa anterior/)).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/^Motivo da rejeição/)).not.toBeInTheDocument();
  });

  it("says in the notice what the validated hours become while the value is typed, and when the entry goes back to Aprovado", async () => {
    const user = userEvent.setup();
    const { dialog } = await renderAndOpenRevision(user, "07/03");
    // The new value starts equal to the current ones, which the form refuses: only what stays.
    expect(
      within(dialog).getByText(
        "O valor declarado (4h) continua registrado. As horas validadas, hoje 2h30, só mudam quando você salvar.",
      ),
    ).toBeInTheDocument();

    await fillRevision(user, dialog, "3h", "");

    expect(
      within(dialog).getByText(
        "O valor declarado (4h) continua registrado. As horas validadas passam de 2h30 para 3h.",
      ),
    ).toBeInTheDocument();

    await fillRevision(user, dialog, "4h", "");

    expect(
      within(dialog).getByText(
        "O valor declarado (4h) continua registrado. As horas validadas passam de 2h30 para 4h, iguais ao declarado, e o lançamento volta a Aprovado.",
      ),
    ).toBeInTheDocument();

    await fillRevision(user, dialog, "99", "");

    expect(
      within(dialog).getByText(
        "O valor declarado (4h) continua registrado. As horas validadas, hoje 2h30, só mudam quando você salvar.",
      ),
    ).toBeInTheDocument();
  });

  it("sends nothing and shows the error on Justificativa when saving without a justification", async () => {
    const user = userEvent.setup();
    const spies = createBankSpies();
    const { dialog } = await renderAndOpenRevision(user, "06/03", { spies });
    await fillRevision(user, dialog, "2h", "");

    await user.click(within(dialog).getByRole("button", { name: "Salvar alteração" }));

    const field = justificationField(dialog);
    await waitFor(() => expect(field).toHaveAttribute("aria-invalid", "true"));
    expect(field).toHaveAccessibleDescription("Escreva a justificativa.");
    expect(reviseBodies(spies, ENTRY_0603_ID)).toEqual([]);
    expect(screen.getByRole("dialog", { name: REVISE_DIALOG })).toBeInTheDocument();
  });

  it("sends nothing when the justification is only spaces", async () => {
    const user = userEvent.setup();
    const spies = createBankSpies();
    const { dialog } = await renderAndOpenRevision(user, "06/03", { spies });
    await fillRevision(user, dialog, "2h", "   ");

    await user.click(within(dialog).getByRole("button", { name: "Salvar alteração" }));

    await waitFor(() =>
      expect(justificationField(dialog)).toHaveAccessibleDescription("Escreva a justificativa."),
    );
    expect(reviseBodies(spies, ENTRY_0603_ID)).toEqual([]);
  });

  it.each([
    ["", "Informe o novo valor."],
    ["2:30", "Use o formato 2h ou 2h30."],
    ["25h", "Informe um valor entre 0h01 e 24h."],
    ["0h", "Informe um valor entre 0h01 e 24h."],
    ["4h", "O novo valor precisa ser diferente do validado atual."],
  ])(
    "shows the error of Novo valor %j on the field, which keeps the current validated hours out",
    async (value, message) => {
      const user = userEvent.setup();
      const spies = createBankSpies();
      // 06/03 is approved with 4h: the "4h" the form refuses is what the entry already has.
      const { dialog } = await renderAndOpenRevision(user, "06/03", { spies });
      await fillRevision(user, dialog, value, REVISION);

      await user.click(within(dialog).getByRole("button", { name: "Salvar alteração" }));

      const field = newValueField(dialog);
      await waitFor(() => expect(field).toHaveAttribute("aria-invalid", "true"));
      expect(field).toHaveAccessibleDescription(message);
      expect(reviseBodies(spies, ENTRY_0603_ID)).toEqual([]);
    },
  );

  it("refuses 0h on a rejected entry as out of range, not as the same value", async () => {
    const user = userEvent.setup();
    const spies = createBankSpies();
    const { dialog } = await renderAndOpenRevision(user, "08/03", { spies });
    await fillRevision(user, dialog, "0h", REVISION);

    await user.click(within(dialog).getByRole("button", { name: "Salvar alteração" }));

    await waitFor(() =>
      expect(newValueField(dialog)).toHaveAccessibleDescription(
        "Informe um valor entre 0h01 e 24h.",
      ),
    );
    expect(reviseBodies(spies, ENTRY_0803_ID)).toEqual([]);
  });

  it("says the limit of the contract when the justification is too long", async () => {
    const user = userEvent.setup();
    const spies = createBankSpies();
    const { dialog } = await renderAndOpenRevision(user, "06/03", { spies });
    await fillRevision(user, dialog, "2h", "");
    await user.click(justificationField(dialog));
    await user.paste("a".repeat(501));

    await user.click(within(dialog).getByRole("button", { name: "Salvar alteração" }));

    await waitFor(() =>
      expect(justificationField(dialog)).toHaveAccessibleDescription("Use até 500 caracteres."),
    );
    expect(reviseBodies(spies, ENTRY_0603_ID)).toEqual([]);
  });

  it("sends the new validated minutes and the trimmed justification, closes, and shows the toast with Ver histórico", async () => {
    const user = userEvent.setup();
    const spies = createBankSpies();
    const { dialog } = await renderAndOpenRevision(user, "06/03", { spies });
    await fillRevision(user, dialog, "2h", `  ${REVISION}  `);

    await user.click(within(dialog).getByRole("button", { name: "Salvar alteração" }));

    expect(await screen.findByText("Horas validadas corrigidas")).toBeInTheDocument();
    expect(screen.getByText("Beatriz Nunes: validado de 4h para 2h.")).toBeInTheDocument();
    expect(
      within(screen.getByRole("region", { name: "Notificações" })).getByRole("button", {
        name: "Ver histórico",
      }),
    ).toBeInTheDocument();
    expect(reviseBodies(spies, ENTRY_0603_ID)).toEqual([
      { validatedMinutes: 120, justification: REVISION },
    ]);
    expect(screen.queryByRole("dialog", { name: REVISE_DIALOG })).not.toBeInTheDocument();
  });

  it("says in the toast the hours that were sent, whatever the answer carries", async () => {
    const user = userEvent.setup();
    const answer = buildEntry({
      id: ENTRY_0603_ID,
      date: "2026-03-06",
      status: "adjusted",
      validatedMinutes: null,
    });
    const { dialog } = await renderAndOpenRevision(user, "06/03", {
      extraHandlers: [http.patch("*/hour-entries/:id/revise", () => HttpResponse.json(answer))],
    });
    await fillRevision(user, dialog, "2h", REVISION);

    await user.click(within(dialog).getByRole("button", { name: "Salvar alteração" }));

    expect(await screen.findByText("Beatriz Nunes: validado de 4h para 2h.")).toBeInTheDocument();
  });

  it("reopens a rejected entry: it becomes Ajustado with the justification, and says from 0h", async () => {
    const user = userEvent.setup();
    const spies = createBankSpies();
    const { dialog, statement } = await renderAndOpenRevision(user, "08/03", { spies });
    await fillRevision(user, dialog, "1h", REVISION);

    await user.click(within(dialog).getByRole("button", { name: "Salvar alteração" }));

    expect(await screen.findByText("Beatriz Nunes: validado de 0h para 1h.")).toBeInTheDocument();
    expect(reviseBodies(spies, ENTRY_0803_ID)).toEqual([
      { validatedMinutes: 60, justification: REVISION },
    ]);
    expect(rowCells(statement, "08/03").slice(1)).toEqual([
      `Atendimento aos alunos (repetido)Ajustado pela coordenação: “${REVISION}”`,
      "Atendimento",
      "Manual",
      "2h",
      "1h",
      "Ajustado",
      "✏️",
    ]);
  });

  it("sends the declared hours to take an adjusted entry back to Aprovado, which then shows no justification in the row", async () => {
    const user = userEvent.setup();
    const spies = createBankSpies();
    const { dialog, statement } = await renderAndOpenRevision(user, "07/03", { spies });
    await fillRevision(user, dialog, "4h", REVISION);

    await user.click(within(dialog).getByRole("button", { name: "Salvar alteração" }));

    expect(await screen.findByText("Beatriz Nunes: validado de 2h30 para 4h.")).toBeInTheDocument();
    expect(reviseBodies(spies, ENTRY_0703_ID)).toEqual([
      { validatedMinutes: 240, justification: REVISION },
    ]);
    expect(rowCells(statement, "07/03").slice(1, 7)).toEqual([
      "Planejamento do módulo de redes",
      "Planejamento",
      "Manual",
      "4h",
      "4h",
      "Aprovado",
    ]);
  });

  it("shows the justification of a correction that took the entry back to Aprovado in its history", async () => {
    const user = userEvent.setup();
    const { dialog } = await renderAndOpenRevision(user, "07/03");
    await fillRevision(user, dialog, "4h", REVISION);
    await user.click(within(dialog).getByRole("button", { name: "Salvar alteração" }));
    const region = await screen.findByRole("region", { name: "Notificações" });

    await user.click(await within(region).findByRole("button", { name: "Ver histórico" }));

    const history = await screen.findByRole("dialog", { name: "Histórico do lançamento" });
    expect(
      within(history).getByText("Situação atual: Aprovado · declarado 4h · validado 4h"),
    ).toBeInTheDocument();
    expect(await within(history).findByText("Ana Paula Torres validou 4h")).toBeInTheDocument();
    expect(within(history).getByText(`Justificativa: “${REVISION}”`)).toBeInTheDocument();
  });

  it("keeps Salvar alteração busy and the dialog open until the hours of the member are read again", async () => {
    const user = userEvent.setup();
    const spies = createBankSpies();
    const { dialog } = await renderAndOpenRevision(user, "06/03", { spies });
    await fillRevision(user, dialog, "2h", REVISION);
    const gate = createDeferred();
    spies.memberGate = gate.promise;
    const save = within(dialog).getByRole("button", { name: "Salvar alteração" });

    await user.click(save);

    await waitFor(() => expect(reviseBodies(spies, ENTRY_0603_ID)).toHaveLength(1));
    await waitFor(() => expect(save).toHaveAttribute("aria-disabled", "true"));
    expect(screen.getByRole("dialog", { name: REVISE_DIALOG })).toBeInTheDocument();
    await user.click(save);
    expect(reviseBodies(spies, ENTRY_0603_ID)).toHaveLength(1);

    spies.memberGate = null;
    gate.resolve();

    expect(await screen.findByText("Horas validadas corrigidas")).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: REVISE_DIALOG })).not.toBeInTheDocument();
    expect(reviseBodies(spies, ENTRY_0603_ID)).toHaveLength(1);
  });

  it("sends one PATCH when Salvar alteração is pressed twice in a row", async () => {
    const user = userEvent.setup();
    const spies = createBankSpies();
    const { dialog } = await renderAndOpenRevision(user, "06/03", { spies });
    await fillRevision(user, dialog, "2h", REVISION);

    pressTwiceAtOnce(within(dialog).getByRole("button", { name: "Salvar alteração" }));

    expect(await screen.findByText("Horas validadas corrigidas")).toBeInTheDocument();
    expect(reviseBodies(spies, ENTRY_0603_ID)).toHaveLength(1);
  });

  it("shows the error on Novo valor when the API says the validated hours did not change, and keeps the dialog open", async () => {
    const user = userEvent.setup();
    const { dialog } = await renderAndOpenRevision(user, "06/03", {
      extraHandlers: [
        http.patch("*/hour-entries/:id/revise", () =>
          apiError(400, "VALIDATED_MINUTES_UNCHANGED", [
            { field: "validatedMinutes", message: "must differ" },
          ]),
        ),
      ],
    });
    await fillRevision(user, dialog, "2h", REVISION);

    await user.click(within(dialog).getByRole("button", { name: "Salvar alteração" }));

    await waitFor(() =>
      expect(newValueField(dialog)).toHaveAccessibleDescription(
        "O novo valor precisa ser diferente do validado atual.",
      ),
    );
    expect(newValueField(dialog)).toHaveFocus();
    expect(screen.getByRole("dialog", { name: REVISE_DIALOG })).toBeInTheDocument();
  });

  it("shows a VALIDATION_FAILED of the API on the fields it points at", async () => {
    const user = userEvent.setup();
    const { dialog } = await renderAndOpenRevision(user, "06/03", {
      extraHandlers: [
        http.patch("*/hour-entries/:id/revise", () =>
          apiError(400, "VALIDATION_FAILED", [
            { field: "justification", message: "must not be blank" },
            { field: "validatedMinutes", message: "must be at most 1440" },
          ]),
        ),
      ],
    });
    await fillRevision(user, dialog, "2h", REVISION);

    await user.click(within(dialog).getByRole("button", { name: "Salvar alteração" }));

    await waitFor(() =>
      expect(newValueField(dialog)).toHaveAccessibleDescription(
        "Informe um valor entre 0h01 e 24h.",
      ),
    );
    expect(justificationField(dialog)).toHaveAccessibleDescription("Escreva a justificativa.");
    expect(newValueField(dialog)).toHaveFocus();
  });

  it.each([
    [
      "a VALIDATION_FAILED with no field of the form",
      apiError(400, "VALIDATION_FAILED", []),
      "Não foi possível salvar a alteração. Tente de novo.",
    ],
    [
      "the person's own entry",
      apiError(409, "SELF_REVIEW_NOT_ALLOWED"),
      "Você não pode revisar o próprio lançamento.",
    ],
    [
      "a failure of the server",
      apiError(500, "INTERNAL"),
      "Não foi possível salvar a alteração. Tente de novo.",
    ],
    [
      "a profile that may not review",
      apiError(403, "FORBIDDEN"),
      "Não foi possível salvar a alteração. Tente de novo.",
    ],
  ])("shows an alert for %s and keeps the dialog open", async (_case, response, text) => {
    const user = userEvent.setup();
    const { dialog } = await renderAndOpenRevision(user, "06/03", {
      extraHandlers: [http.patch("*/hour-entries/:id/revise", () => response.clone())],
    });
    await fillRevision(user, dialog, "2h", REVISION);

    await user.click(within(dialog).getByRole("button", { name: "Salvar alteração" }));

    const alert = await within(dialog).findByRole("alert");
    expect(alert).toHaveTextContent(text);
    expect(screen.getByRole("dialog", { name: REVISE_DIALOG })).toBeInTheDocument();
  });

  it.each([
    ["404 HOUR_ENTRY_NOT_FOUND (removed or reversed)", apiError(404, "HOUR_ENTRY_NOT_FOUND")],
    ["409 ENTRY_NOT_REVIEWED (still pending)", apiError(409, "ENTRY_NOT_REVIEWED")],
  ])(
    "closes the dialog and tells the person the list was updated after %s",
    async (_case, response) => {
      const user = userEvent.setup();
      const { dialog } = await renderAndOpenRevision(user, "06/03", {
        extraHandlers: [http.patch("*/hour-entries/:id/revise", () => response.clone())],
      });
      await fillRevision(user, dialog, "2h", REVISION);

      await user.click(within(dialog).getByRole("button", { name: "Salvar alteração" }));

      expect(
        await screen.findByText(
          "Este lançamento foi removido ou estornado. A lista foi atualizada.",
        ),
      ).toBeInTheDocument();
      expect(screen.queryByRole("dialog", { name: REVISE_DIALOG })).not.toBeInTheDocument();
    },
  );

  it("Escape and the × close without sending", async () => {
    const user = userEvent.setup();
    const spies = createBankSpies();
    const { dialog, statement } = await renderAndOpenRevision(user, "06/03", { spies });
    await fillRevision(user, dialog, "2h", REVISION);

    await user.keyboard("{Escape}");

    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: REVISE_DIALOG })).not.toBeInTheDocument(),
    );
    await user.click(
      within(statement).getByRole("button", {
        name: /^Editar horas do lançamento de 06\/03:/,
      }),
    );
    const again = await screen.findByRole("dialog", { name: REVISE_DIALOG });
    // The form starts over: what was typed before is not there.
    expect(newValueField(again)).toHaveValue("4h");
    expect(justificationField(again)).toHaveValue("");
    await user.click(within(again).getByRole("button", { name: "Fechar" }));

    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: REVISE_DIALOG })).not.toBeInTheDocument(),
    );
    expect(reviseBodies(spies, ENTRY_0603_ID)).toEqual([]);
  });
});
