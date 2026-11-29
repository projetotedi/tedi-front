import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { getGetMemberHoursQueryKey } from "@api/generated/hours/hours";
import type { HourEntriesPageDto } from "@api/generated/model";
import { Role } from "@shared/lib/role";

import { MemberEntriesCard } from "../components/MemberEntriesCard";
import {
  BEATRIZ_ID,
  buildEntry,
  entryHistoryHandler,
  entryId,
  MEMBER_ENTRIES,
  memberHoursHandler,
  type HistoryCall,
  type MemberHoursCall,
} from "./entries-handlers";
import {
  createDeferred,
  renderWithProviders,
  server,
  sessionUser,
  sessionUserWith,
  setupHoursEntriesTestServer,
} from "./entries-test-utils";

setupHoursEntriesTestServer();

const TITLE = "Lançamentos de horas";
const FOOTNOTE =
  "A hora de aula nasce da presença confirmada, com a duração real da aula. O valor declarado nunca é apagado — o ajuste fica ao lado dele, com justificativa.";
const SERVER_ERROR = { statusCode: 500, error: "INTERNAL_SERVER_ERROR" };
const FORBIDDEN_SCOPE = { statusCode: 403, error: "FORBIDDEN_SCOPE" };
const FORBIDDEN = { statusCode: 403, error: "FORBIDDEN" };
const EMPTY_PAGE: HourEntriesPageDto = { data: [], page: 1, limit: 5, total: 0 };

const table = () => screen.getByRole("table", { name: TITLE });

/** The text of each cell of the body rows of the table. */
function bodyRows(): string[][] {
  return within(table())
    .getAllByRole("row")
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole("cell")
        .map((cell) => cell.textContent ?? ""),
    );
}

function renderCard(options: Parameters<typeof renderWithProviders>[1] = {}) {
  return renderWithProviders(<MemberEntriesCard memberId={BEATRIZ_ID} />, options);
}

describe("MemberEntriesCard", () => {
  it("lists the most recent entries of the member, with the date, the category, the origin, the declared and the validated hours and the status", async () => {
    server.use(memberHoursHandler());
    await renderCard();

    await screen.findByRole("table", { name: TITLE });

    expect(screen.getByRole("heading", { level: 2, name: TITLE })).toBeInTheDocument();
    expect(
      within(table())
        .getAllByRole("columnheader")
        .map((header) => header.textContent),
    ).toEqual(["Data", "Categoria", "Origem", "Declarado", "Validado", "Status", "Ações"]);
    expect(bodyRows()).toEqual([
      ["10/03", "Aula", "Automático", "2h", "2h", "Aprovado", ""],
      ["08/03", "Planejamento", "Manual", "3h", "2h", "Ajustado", "Histórico"],
      ["03/03", "Aula", "Automático", "2h", "2h", "Aprovado", ""],
    ]);
    // No Atividade, as in the Figma: the activity and the link of the entry are not shown.
    expect(within(table()).queryByText(/Teclado, mouse e janelas/)).not.toBeInTheDocument();
  });

  it("offers Histórico only on adjusted and rejected entries, named by the day and the activity", async () => {
    const entries: HourEntriesPageDto = {
      data: [
        buildEntry({ id: entryId(41), date: "2026-03-12", status: "pending" }),
        buildEntry({
          id: entryId(42),
          date: "2026-03-11",
          activity: "Feira de ciências",
          status: "rejected",
          validatedMinutes: 0,
        }),
        buildEntry({
          id: entryId(43),
          date: "2026-03-10",
          status: "approved",
          validatedMinutes: 240,
        }),
        buildEntry({
          id: entryId(44),
          date: "2026-03-09",
          activity: "Reunião de planejamento",
          status: "adjusted",
          validatedMinutes: 120,
        }),
      ],
      page: 1,
      limit: 5,
      total: 4,
    };
    server.use(memberHoursHandler({ entries }));
    await renderCard();

    await screen.findByRole("table", { name: TITLE });

    expect(
      within(table())
        .getAllByRole("button", { name: /^Histórico/ })
        .map((button) => button.getAttribute("aria-label")),
    ).toEqual([
      "Histórico do lançamento de 11/03: Feira de ciências",
      "Histórico do lançamento de 09/03: Reunião de planejamento",
    ]);
    expect(bodyRows().map((cells) => cells[6])).toEqual(["", "Histórico", "", "Histórico"]);
  });

  it("opens the history of the entry with the name of the member, and Fechar gives the focus back to Histórico", async () => {
    const onHistory = vi.fn<(call: HistoryCall) => void>();
    server.use(memberHoursHandler(), entryHistoryHandler({ onCall: onHistory }));
    const user = userEvent.setup();
    await renderCard();
    await screen.findByRole("table", { name: TITLE });
    const history = within(table()).getByRole("button", {
      name: "Histórico do lançamento de 08/03: Planejamento da aula de redes sociais",
    });

    await user.click(history);

    const dialog = await screen.findByRole("dialog", { name: "Histórico do lançamento" });
    expect(
      within(dialog).getByText("Beatriz Nunes Carvalho · Planejamento · 08/03"),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText("Situação atual: Ajustado · declarado 3h · validado 2h"),
    ).toBeInTheDocument();
    expect(
      await within(dialog).findByText("Juliana Prado ajustou de 3h para 2h"),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText("Justificativa: “Planejamento revisado com a coordenação.”"),
    ).toBeInTheDocument();
    expect(onHistory).toHaveBeenCalledExactlyOnceWith({ id: entryId(22) });

    const [, closeFooter] = within(dialog).getAllByRole("button", { name: "Fechar" });
    await user.click(closeFooter);

    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Histórico do lançamento" }),
      ).not.toBeInTheDocument(),
    );
    await waitFor(() => expect(history).toHaveFocus());
  });

  it("asks GET /members/:id/hours for the member, with limit 5 and no period", async () => {
    const onCall = vi.fn<(call: MemberHoursCall) => void>();
    server.use(memberHoursHandler({ onCall }));
    await renderCard();

    await screen.findByRole("table", { name: TITLE });

    expect(onCall).toHaveBeenCalledExactlyOnceWith({
      id: BEATRIZ_ID,
      from: null,
      to: null,
      page: null,
      limit: "5",
    });
  });

  it("names the origin: Automático for the attendance, Manual for the person and for who logged on her behalf", async () => {
    const entries: HourEntriesPageDto = {
      data: [
        buildEntry({
          id: entryId(31),
          date: "2026-03-12",
          origin: "attendance",
          category: "lesson",
        }),
        buildEntry({ id: entryId(32), date: "2026-03-11", origin: "manual" }),
        buildEntry({ id: entryId(33), date: "2026-03-10", origin: "on_behalf" }),
      ],
      page: 1,
      limit: 5,
      total: 3,
    };
    server.use(memberHoursHandler({ entries }));
    await renderCard();

    await screen.findByRole("table", { name: TITLE });

    expect(bodyRows().map((cells) => cells[2])).toEqual(["Automático", "Manual", "Manual"]);
  });

  it("shows a dash read as Ainda não validado while an entry was not validated", async () => {
    const entries: HourEntriesPageDto = {
      data: [buildEntry({ id: entryId(34), validatedMinutes: null, status: "pending" })],
      page: 1,
      limit: 5,
      total: 1,
    };
    server.use(memberHoursHandler({ entries }));
    await renderCard();

    await screen.findByRole("table", { name: TITLE });

    const validated = within(table()).getAllByRole("cell")[4];
    expect(within(validated).getByText("—")).toHaveAttribute("aria-hidden", "true");
    expect(within(validated).getByText("Ainda não validado")).toHaveClass("sr-only");
    expect(within(validated).queryByText("Não informado")).not.toBeInTheDocument();
    expect(bodyRows()[0][5]).toBe("Pendente");
  });

  it("links Ver extrato › to the view of the member in Banco de horas", async () => {
    server.use(memberHoursHandler());
    await renderCard();

    const link = await screen.findByRole("link", { name: "Ver extrato" });

    expect(link).toHaveAttribute("href", `/hours?member=${BEATRIZ_ID}`);
    expect(link).toHaveTextContent(/^Ver extrato›$/);
    // The link is a flex box, where a blank between the words and the arrow collapses: the margin is
    // the space of the Figma ("Ver extrato ›").
    expect(within(link).getByText("›")).toHaveAttribute("aria-hidden", "true");
    expect(within(link).getByText("›")).toHaveClass("ms-1");
    // It is next to the title, in the header of the card.
    expect(screen.getByRole("heading", { name: TITLE }).parentElement).toContainElement(link);
  });

  it("shows the note of the Figma under the table, and under the empty state too", async () => {
    server.use(memberHoursHandler());
    const first = await renderCard();

    await screen.findByRole("table", { name: TITLE });
    const note = screen.getByText(FOOTNOTE);
    expect(note).toHaveClass("text-sm", "text-muted");
    expect(table().compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    first.unmount();

    server.use(memberHoursHandler({ entries: EMPTY_PAGE }));
    await renderCard();

    const empty = await screen.findByText("Nenhum lançamento ainda.");
    expect(
      empty.compareDocumentPosition(screen.getByText(FOOTNOTE)) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("says there is no entry yet, with no table and no Ver extrato", async () => {
    server.use(memberHoursHandler({ entries: EMPTY_PAGE }));
    await renderCard();

    expect(await screen.findByText("Nenhum lançamento ainda.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: TITLE })).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Ver extrato" })).not.toBeInTheDocument();
  });

  it("shows a loading state while the entries are on their way", async () => {
    const response = createDeferred();
    server.use(memberHoursHandler({ delay: response.promise }));
    await renderCard();

    expect(screen.getByRole("status")).toHaveTextContent("Carregando os lançamentos do membro…");
    expect(screen.getByRole("heading", { name: TITLE })).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryByText(FOOTNOTE)).not.toBeInTheDocument();

    response.resolve();

    expect(await screen.findByRole("table", { name: TITLE })).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("shows the error with Tentar de novo, which asks again", async () => {
    const user = userEvent.setup();
    server.use(memberHoursHandler({ error: SERVER_ERROR }));
    await renderCard();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível carregar as horas do membro.",
    );
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByText(FOOTNOTE)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Ver extrato" })).not.toBeInTheDocument();

    server.use(memberHoursHandler());
    await user.click(screen.getByRole("button", { name: "Tentar de novo" }));

    expect(await screen.findByRole("table", { name: TITLE })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("keeps the list when a read again fails", async () => {
    server.use(memberHoursHandler());
    const { queryClient } = await renderCard();
    await screen.findByRole("table", { name: TITLE });

    server.use(memberHoursHandler({ error: SERVER_ERROR }));
    await queryClient.invalidateQueries({ queryKey: getGetMemberHoursQueryKey(BEATRIZ_ID) });

    await waitFor(() =>
      expect(
        queryClient.getQueryState(getGetMemberHoursQueryKey(BEATRIZ_ID, { limit: 5 }))?.status,
      ).toBe("error"),
    );
    expect(table()).toBeInTheDocument();
    expect(bodyRows()).toHaveLength(MEMBER_ENTRIES.length);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it.each([
    ["coordinator", Role.coordinator],
    ["director", Role.director],
  ])("shows the entries to the %s", async (_label, role) => {
    server.use(memberHoursHandler());
    await renderCard({ user: sessionUser(role) });

    expect(await screen.findByRole("table", { name: TITLE })).toBeInTheDocument();
    expect(bodyRows()).toHaveLength(3);
  });

  it("tells a director that she reads the hours of her own department only, and it is not an error", async () => {
    server.use(memberHoursHandler({ error: FORBIDDEN_SCOPE }));
    await renderCard({ user: sessionUser(Role.director) });

    const message = await screen.findByText("Você só vê as horas de membros do seu departamento.");
    expect(message).toHaveClass("text-muted");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).not.toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByText(FOOTNOTE)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Ver extrato" })).not.toBeInTheDocument();
  });

  it("tells a profile that lost the permission that it may not see these hours, with no word about a department", async () => {
    server.use(memberHoursHandler({ error: FORBIDDEN }));
    await renderCard();

    const message = await screen.findByText(
      "Você não tem permissão para ver as horas deste membro.",
    );
    expect(message).toHaveClass("text-muted");
    expect(screen.queryByText(/departamento/)).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Ver extrato" })).not.toBeInTheDocument();
  });

  it("draws nothing and asks nothing without hours.viewOthers", async () => {
    const onCall = vi.fn();
    server.use(memberHoursHandler({ onCall }));
    const { queryClient } = await renderCard({ user: sessionUserWith("hours.viewOthers", "none") });

    expect(screen.queryByRole("heading", { name: TITLE })).not.toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(onCall).not.toHaveBeenCalled();
    expect(
      queryClient.getQueryState(getGetMemberHoursQueryKey(BEATRIZ_ID, { limit: 5 }))?.fetchStatus,
    ).toBe("idle");
  });
});
