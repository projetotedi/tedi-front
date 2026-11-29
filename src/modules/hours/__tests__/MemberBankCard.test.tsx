import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { getGetMemberHoursQueryKey } from "@api/generated/hours/hours";
import { Role } from "@shared/lib/role";

import { MemberBankCard } from "../components/MemberBankCard";
import {
  BEATRIZ_ID,
  buildSummary,
  memberHoursHandler,
  type MemberHoursCall,
} from "./entries-handlers";
import {
  createDeferred,
  freezeToday,
  renderWithProviders,
  server,
  sessionUser,
  sessionUserWith,
  setupHoursEntriesTestServer,
} from "./entries-test-utils";

setupHoursEntriesTestServer();

const TITLE = "Banco de horas";
const MONTH_ERROR = "Não foi possível carregar o planejamento do mês.";
const SERVER_ERROR = { statusCode: 500, error: "INTERNAL_SERVER_ERROR" };
const FORBIDDEN_SCOPE = { statusCode: 403, error: "FORBIDDEN_SCOPE" };
const FORBIDDEN = { statusCode: 403, error: "FORBIDDEN" };
const WHOLE_CALL = { id: BEATRIZ_ID, from: null, to: null, page: null, limit: "5" };
const MONTH_CALL = { id: BEATRIZ_ID, from: "2026-03-01", to: "2026-03-31", page: "1", limit: "1" };

/** The value (`<dd>`) of the field `label` (`<dt>`). */
function valueOf(label: string): HTMLElement {
  const value = screen.getByText(label, { selector: "dt" }).nextElementSibling;
  if (!(value instanceof HTMLElement)) throw new Error(`No value for "${label}"`);
  return value;
}

/** Each label with the text of its value, in the order they are read. */
function fields(): [string | null, string | null | undefined][] {
  return screen
    .getAllByRole("term")
    .map((term) => [term.textContent, term.nextElementSibling?.textContent]);
}

function renderCard(options: Parameters<typeof renderWithProviders>[1] = {}) {
  return renderWithProviders(<MemberBankCard memberId={BEATRIZ_ID} />, options);
}

describe("MemberBankCard", () => {
  freezeToday();

  it("shows Horas validadas, Pendentes and Planejamento no mês with its cap, as in the Figma", async () => {
    server.use(memberHoursHandler());
    await renderCard();

    expect(await screen.findByText("4h30 de 20h")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: TITLE })).toBeInTheDocument();
    expect(fields()).toEqual([
      ["Horas validadas", "42h30"],
      ["Pendentes", "1h30"],
      ["Planejamento no mês", "4h30 de 20h"],
    ]);
  });

  it("reads the whole history for the first two values and the current month for the planning", async () => {
    const onCall = vi.fn<(call: MemberHoursCall) => void>();
    server.use(memberHoursHandler({ onCall }));
    await renderCard();

    await screen.findByText("4h30 de 20h");

    expect(onCall).toHaveBeenCalledTimes(2);
    expect(onCall).toHaveBeenCalledWith(WHOLE_CALL);
    expect(onCall).toHaveBeenCalledWith(MONTH_CALL);
  });

  it("counts Planejamento no mês as validated plus pending of the month, not the declared", async () => {
    const month = buildSummary({
      byCategory: buildSummary().byCategory.map((total) =>
        total.category === "planning"
          ? { ...total, entries: 3, declaredMinutes: 240, bankMinutes: 120, pendingMinutes: 60 }
          : total,
      ),
    });
    server.use(memberHoursHandler({ month }));
    await renderCard();

    expect(await screen.findByText("3h de 20h")).toBeInTheDocument();
    expect(valueOf("Planejamento no mês")).toHaveTextContent(/^3h de 20h$/);
  });

  it("shows 0h when the member has no hours: zero is a value, with the cap", async () => {
    server.use(memberHoursHandler({ all: buildSummary(), month: buildSummary() }));
    await renderCard();

    await screen.findAllByText("0h");

    expect(fields()).toEqual([
      ["Horas validadas", "0h"],
      ["Pendentes", "0h"],
      ["Planejamento no mês", "0h de 20h"],
    ]);
    expect(screen.queryByText("Não informado")).not.toBeInTheDocument();
  });

  it("shows only the value of Planejamento no mês when the API has no cap", async () => {
    server.use(memberHoursHandler({ planningCapMinutes: null }));
    await renderCard();

    await screen.findByText("4h30");

    expect(valueOf("Planejamento no mês")).toHaveTextContent(/^4h30$/);
    expect(screen.queryByText(/ de \d+h/)).not.toBeInTheDocument();
  });

  it("shows a planning over the cap as the same text, with no alert and nothing but the text", async () => {
    const month = buildSummary({
      byCategory: buildSummary().byCategory.map((total) =>
        total.category === "planning"
          ? { ...total, entries: 9, declaredMinutes: 1320, bankMinutes: 1200, pendingMinutes: 120 }
          : total,
      ),
    });
    server.use(memberHoursHandler({ month }));
    await renderCard();

    await screen.findByText("22h de 20h");

    const planning = valueOf("Planejamento no mês");
    expect(planning).toHaveTextContent(/^22h de 20h$/);
    expect(planning.childElementCount).toBe(0);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("takes the cap of the month read, not of the history", async () => {
    server.use(
      memberHoursHandler({ read: "month", planningCapMinutes: 1500 }),
      memberHoursHandler({ read: "all", planningCapMinutes: 1200 }),
    );
    await renderCard();

    expect(await screen.findByText("4h30 de 25h")).toBeInTheDocument();
    expect(valueOf("Planejamento no mês")).toHaveTextContent(/^4h30 de 25h$/);
  });

  it("shows a small skeleton as a status for Planejamento no mês while the month is on its way, with the other two values", async () => {
    const month = createDeferred();
    server.use(
      memberHoursHandler({ read: "month", delay: month.promise }),
      memberHoursHandler({ read: "all" }),
    );
    await renderCard();

    expect(await screen.findByText("42h30")).toBeInTheDocument();
    expect(valueOf("Pendentes")).toHaveTextContent(/^1h30$/);
    expect(within(valueOf("Planejamento no mês")).getByRole("status")).toHaveTextContent(
      "Carregando o planejamento do mês…",
    );
    expect(screen.queryByText(/de 20h/)).not.toBeInTheDocument();

    month.resolve();

    expect(await screen.findByText("4h30 de 20h")).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("shows Planejamento no mês as a dash read as Não informado when only the month read fails, with no cap, and keeps the other two", async () => {
    server.use(
      memberHoursHandler({ read: "month", error: SERVER_ERROR }),
      memberHoursHandler({ read: "all" }),
    );
    await renderCard();

    const planning = await screen.findByText("Não informado");
    expect(valueOf("Planejamento no mês")).toContainElement(planning);
    expect(within(valueOf("Planejamento no mês")).getByText("—")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
    expect(valueOf("Horas validadas")).toHaveTextContent(/^42h30$/);
    expect(valueOf("Pendentes")).toHaveTextContent(/^1h30$/);
    expect(screen.queryByText(/de \d+h/)).not.toBeInTheDocument();
    // The dash is not left alone: an alert in the card says what failed.
    expect(screen.getByRole("alert")).toHaveTextContent(MONTH_ERROR);
  });

  it("offers Tentar de novo for Planejamento no mês when only the month read fails, and reads it again", async () => {
    const user = userEvent.setup();
    server.use(
      memberHoursHandler({ read: "month", error: SERVER_ERROR }),
      memberHoursHandler({ read: "all" }),
    );
    await renderCard();
    expect(await screen.findByRole("alert")).toHaveTextContent(MONTH_ERROR);

    const onCall = vi.fn<(call: MemberHoursCall) => void>();
    server.use(memberHoursHandler({ onCall }));
    await user.click(screen.getByRole("button", { name: "Tentar de novo" }));

    expect(await screen.findByText("4h30 de 20h")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).not.toBeInTheDocument();
    expect(onCall).toHaveBeenCalledExactlyOnceWith(MONTH_CALL);
  });

  it("keeps the numbers when the history is read again and fails", async () => {
    server.use(memberHoursHandler());
    const { queryClient } = await renderCard();
    await screen.findByText("4h30 de 20h");

    server.use(memberHoursHandler({ read: "all", error: SERVER_ERROR }), memberHoursHandler());
    await queryClient.invalidateQueries({ queryKey: getGetMemberHoursQueryKey(BEATRIZ_ID) });

    await waitFor(() =>
      expect(
        queryClient.getQueryState(getGetMemberHoursQueryKey(BEATRIZ_ID, { limit: 5 }))?.status,
      ).toBe("error"),
    );
    expect(valueOf("Horas validadas")).toHaveTextContent(/^42h30$/);
    expect(valueOf("Pendentes")).toHaveTextContent(/^1h30$/);
    expect(valueOf("Planejamento no mês")).toHaveTextContent(/^4h30 de 20h$/);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows a loading state while the hours are on their way, even when the month is there", async () => {
    const whole = createDeferred();
    server.use(
      memberHoursHandler({ read: "all", delay: whole.promise }),
      memberHoursHandler({ read: "month" }),
    );
    const { queryClient } = await renderCard();

    expect(screen.getByRole("status")).toHaveTextContent("Carregando o banco de horas do membro…");
    expect(screen.getByRole("heading", { name: TITLE })).toBeInTheDocument();
    // The month answered, and the card still waits for the history: no pair is drawn before it.
    await waitFor(() =>
      expect(
        queryClient.getQueryState(
          getGetMemberHoursQueryKey(BEATRIZ_ID, {
            from: "2026-03-01",
            to: "2026-03-31",
            page: 1,
            limit: 1,
          }),
        )?.status,
      ).toBe("success"),
    );
    expect(screen.queryByRole("term")).not.toBeInTheDocument();

    whole.resolve();

    expect(await screen.findByText("42h30")).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("shows the error with Tentar de novo, which asks both reads again", async () => {
    const user = userEvent.setup();
    server.use(memberHoursHandler({ error: SERVER_ERROR }));
    await renderCard();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível carregar o banco de horas do membro.",
    );
    expect(screen.queryByRole("term")).not.toBeInTheDocument();

    const onCall = vi.fn<(call: MemberHoursCall) => void>();
    server.use(memberHoursHandler({ onCall }));
    await user.click(screen.getByRole("button", { name: "Tentar de novo" }));

    expect(await screen.findByText("4h30 de 20h")).toBeInTheDocument();
    expect(valueOf("Horas validadas")).toHaveTextContent(/^42h30$/);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(onCall).toHaveBeenCalledTimes(2);
    expect(onCall).toHaveBeenCalledWith(WHOLE_CALL);
    expect(onCall).toHaveBeenCalledWith(MONTH_CALL);
  });

  it("asks again only the history when the month was read", async () => {
    const user = userEvent.setup();
    server.use(
      memberHoursHandler({ read: "all", error: SERVER_ERROR }),
      memberHoursHandler({ read: "month" }),
    );
    await renderCard();
    await screen.findByRole("alert");

    const onCall = vi.fn<(call: MemberHoursCall) => void>();
    server.use(memberHoursHandler({ onCall }));
    await user.click(screen.getByRole("button", { name: "Tentar de novo" }));

    expect(await screen.findByText("4h30 de 20h")).toBeInTheDocument();
    expect(onCall).toHaveBeenCalledExactlyOnceWith(WHOLE_CALL);
  });

  it.each([
    ["coordinator", Role.coordinator],
    ["director", Role.director],
  ])("shows the bank to the %s", async (_label, role) => {
    server.use(memberHoursHandler());
    await renderCard({ user: sessionUser(role) });

    expect(await screen.findByText("4h30 de 20h")).toBeInTheDocument();
    expect(valueOf("Horas validadas")).toHaveTextContent(/^42h30$/);
  });

  it("tells a director that she reads the bank of hours of her own department only, and it is not an error", async () => {
    server.use(memberHoursHandler({ error: FORBIDDEN_SCOPE }));
    await renderCard({ user: sessionUser(Role.director) });

    const message = await screen.findByText(
      "Você só vê o banco de horas de membros do seu departamento.",
    );
    expect(message).toHaveClass("text-muted");
    expect(screen.getByRole("heading", { name: TITLE })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).not.toBeInTheDocument();
    expect(screen.queryByRole("term")).not.toBeInTheDocument();
  });

  it("tells a profile that lost the permission that it may not see this bank, with no word about a department", async () => {
    server.use(memberHoursHandler({ error: FORBIDDEN }));
    await renderCard();

    const message = await screen.findByText(
      "Você não tem permissão para ver o banco de horas deste membro.",
    );
    expect(message).toHaveClass("text-muted");
    expect(screen.queryByText(/departamento/)).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("draws nothing and asks nothing without hours.viewOthers", async () => {
    const onCall = vi.fn();
    server.use(memberHoursHandler({ onCall }));
    await renderCard({ user: sessionUserWith("hours.viewOthers", "none") });

    expect(screen.queryByRole("heading", { name: TITLE })).not.toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(onCall).not.toHaveBeenCalled();
  });
});
