import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { MeResponseDto } from "@api/generated/model";
import { Role } from "@shared/lib/role";

import { MemberAttendanceCard } from "../components/MemberAttendanceCard";
import {
  buildMeUser,
  buildMemberAttendanceHistory,
  memberAttendanceHistoryHandler,
  MONITOR_ID,
} from "./handlers";
import { renderWithProviders, server, setupAttendanceTestServer } from "./test-utils";

setupAttendanceTestServer();

const TITLE = "Presença";
const LIST = "Aulas com presença registrada";

/** A director reads the members of her own department only. */
function director(): MeResponseDto {
  const user = buildMeUser(Role.director);
  return { ...user, permissions: { ...user.permissions, "members.view": "department" } };
}

/** The value (`<dd>`) of the field `label` (`<dt>`). */
function valueOf(label: string): HTMLElement {
  const value = screen.getByText(label, { selector: "dt" }).nextElementSibling;
  if (!(value instanceof HTMLElement)) throw new Error(`No value for "${label}"`);
  return value;
}

function renderCard(options: Parameters<typeof renderWithProviders>[1] = {}) {
  return renderWithProviders(<MemberAttendanceCard memberId={MONITOR_ID} />, options);
}

describe("MemberAttendanceCard", () => {
  it("shows Presenças, Faltas justificadas and Conflitos de horário as pairs, in the order of the Figma, and the lessons under them", async () => {
    server.use(memberAttendanceHistoryHandler());
    await renderCard();

    const list = await screen.findByRole("list", { name: LIST });

    expect(screen.getByRole("heading", { level: 2, name: TITLE })).toBeInTheDocument();
    const terms = screen.getAllByRole("term");
    expect(terms.map((term) => term.textContent)).toEqual([
      "Presenças",
      "Faltas justificadas",
      "Conflitos de horário",
    ]);
    expect(valueOf("Presenças")).toHaveTextContent(/^9$/);
    expect(valueOf("Faltas justificadas")).toHaveTextContent(/^1$/);
    expect(valueOf("Conflitos de horário")).toHaveTextContent(/^0$/);
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(10);
    expect(items[0]).toHaveTextContent("Teclado, mouse e janelas");
    expect(items[0]).toHaveTextContent("10/03/2026 · 09:00–11:00");
    expect(within(items[0]).getByText("Presente")).toBeInTheDocument();
    expect(within(items[3]).getByText("Ausente")).toBeInTheDocument();
    expect(items[9]).toHaveTextContent("Aplicativos de banco");
    // The list is under the last pair, in the same card.
    expect(
      terms[terms.length - 1].compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("takes each pair from its own total of the API", async () => {
    server.use(
      memberAttendanceHistoryHandler({
        response: buildMemberAttendanceHistory({
          totals: { present: 7, absent: 3, justifiedAbsences: 2, scheduleConflicts: 4 },
        }),
      }),
    );
    await renderCard();

    await screen.findByRole("list", { name: LIST });

    expect(screen.getAllByRole("term").map((term) => term.textContent)).toEqual([
      "Presenças",
      "Faltas justificadas",
      "Conflitos de horário",
    ]);
    expect(valueOf("Presenças")).toHaveTextContent(/^7$/);
    expect(valueOf("Faltas justificadas")).toHaveTextContent(/^2$/);
    expect(valueOf("Conflitos de horário")).toHaveTextContent(/^4$/);
  });

  it("shows 0 in the three pairs and Nenhuma presença registrada for a member with no attendance", async () => {
    server.use(
      memberAttendanceHistoryHandler({
        response: buildMemberAttendanceHistory({
          totals: { present: 0, absent: 0, justifiedAbsences: 0, scheduleConflicts: 0 },
          items: [],
        }),
      }),
    );
    await renderCard();

    expect(await screen.findByText("Nenhuma presença registrada.")).toBeInTheDocument();
    expect(valueOf("Presenças")).toHaveTextContent(/^0$/);
    expect(valueOf("Faltas justificadas")).toHaveTextContent(/^0$/);
    expect(valueOf("Conflitos de horário")).toHaveTextContent(/^0$/);
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("shows the conflicts of the API even with no attendance in the list", async () => {
    server.use(
      memberAttendanceHistoryHandler({
        response: buildMemberAttendanceHistory({
          totals: { present: 0, absent: 0, justifiedAbsences: 0, scheduleConflicts: 2 },
          items: [],
        }),
      }),
    );
    await renderCard();

    expect(await screen.findByText("Nenhuma presença registrada.")).toBeInTheDocument();
    expect(valueOf("Conflitos de horário")).toHaveTextContent(/^2$/);
  });

  it("does not show the reason of a justified absence", async () => {
    const history = buildMemberAttendanceHistory();
    expect(history.items.find(({ justified }) => justified)?.justification?.note).toBe(
      "Consulta médica marcada.",
    );
    server.use(memberAttendanceHistoryHandler({ response: history }));
    await renderCard();

    await screen.findByRole("list", { name: LIST });

    expect(screen.queryByText("Consulta médica marcada.")).not.toBeInTheDocument();
    expect(screen.queryByText(/Saúde|Motivo/)).not.toBeInTheDocument();
  });

  it("asks GET /members/:id/attendance for the member it was given, once", async () => {
    const onCall = vi.fn();
    server.use(memberAttendanceHistoryHandler({ onCall }));
    await renderCard();

    await screen.findByRole("list", { name: LIST });

    expect(onCall).toHaveBeenCalledExactlyOnceWith({ id: MONITOR_ID });
  });

  it("shows a loading state while the attendance is on its way", async () => {
    let release: () => void = () => {};
    const delay = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(memberAttendanceHistoryHandler({ delay }));
    await renderCard();

    expect(screen.getByRole("status")).toHaveTextContent("Carregando as presenças…");
    expect(screen.getByRole("heading", { name: TITLE })).toBeInTheDocument();
    expect(screen.queryByRole("term")).not.toBeInTheDocument();

    release();

    expect(await screen.findByRole("list", { name: LIST })).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("shows the error with Tentar de novo, which asks again", async () => {
    const user = userEvent.setup();
    server.use(
      memberAttendanceHistoryHandler({
        error: { statusCode: 500, error: "INTERNAL_SERVER_ERROR" },
      }),
    );
    await renderCard();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível carregar as presenças.",
    );
    expect(screen.queryByRole("term")).not.toBeInTheDocument();

    server.use(memberAttendanceHistoryHandler());
    await user.click(screen.getByRole("button", { name: "Tentar de novo" }));

    expect(await screen.findByRole("list", { name: LIST })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows the error with Tentar de novo for a failed connection too", async () => {
    server.use(memberAttendanceHistoryHandler({ networkError: true }));
    await renderCard();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível carregar as presenças.",
    );
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeInTheDocument();
  });

  it.each([
    ["coordinator", () => buildMeUser(Role.coordinator)],
    ["director", director],
  ])("shows the attendance to the %s", async (_label, user) => {
    server.use(memberAttendanceHistoryHandler());
    await renderCard({ user: user() });

    expect(await screen.findByRole("list", { name: LIST })).toBeInTheDocument();
    expect(valueOf("Presenças")).toHaveTextContent(/^9$/);
  });

  it("tells a director that she reads the attendance of her own department only, and it is not an error", async () => {
    server.use(
      memberAttendanceHistoryHandler({ error: { statusCode: 403, error: "FORBIDDEN_SCOPE" } }),
    );
    await renderCard({ user: director() });

    const message = await screen.findByText(
      "Você só vê a presença de membros do seu departamento.",
    );
    expect(message).toHaveClass("text-muted");
    expect(screen.getByRole("heading", { name: TITLE })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).not.toBeInTheDocument();
  });

  it("tells a profile that lost the permission that it may not see this attendance, with no word about a department", async () => {
    server.use(memberAttendanceHistoryHandler({ error: { statusCode: 403, error: "FORBIDDEN" } }));
    await renderCard();

    const message = await screen.findByText(
      "Você não tem permissão para ver a presença deste membro.",
    );
    expect(message).toHaveClass("text-muted");
    expect(screen.queryByText(/departamento/)).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("draws nothing and asks nothing without members.view", async () => {
    const onCall = vi.fn();
    server.use(memberAttendanceHistoryHandler({ onCall }));
    await renderCard({ user: buildMeUser(Role.member, MONITOR_ID) });

    expect(screen.queryByRole("heading", { name: TITLE })).not.toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(onCall).not.toHaveBeenCalled();
  });
});
