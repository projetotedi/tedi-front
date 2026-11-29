import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { useState, type ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";

import { useListPendingApplications } from "@api/generated/assignments/assignments";
import { getGetLessonQueryKey } from "@api/generated/lessons/lessons";
import { AssignmentSource, AssignmentStatus, LessonStatus } from "@api/generated/model";

import { CancelLessonDialog } from "../components/CancelLessonDialog";
import {
  buildCancelledLesson,
  buildLesson,
  buildLessonAssignmentRow,
  CLASS_ARCHIVED_ERROR,
  cancelLessonHandler,
  LESSON_CANCELLED_ERROR,
  LESSON_ID,
  LESSON_NOT_FOUND_ERROR,
  listLessonAssignmentsHandler,
  VALIDATION_ERROR,
  type CancelLessonCall,
} from "./handlers";
import { createDeferred, renderWithProviders, server, setupLessonsTestServer } from "./test-utils";

setupLessonsTestServer();

const reasonField = () => screen.getByRole("textbox", { name: "Motivo do cancelamento" });
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const submit = (user: ReturnType<typeof userEvent.setup>) => user.click(button("Cancelar aula"));

async function renderCancel() {
  const onClose = vi.fn();
  const onCancelled = vi.fn();
  const view = await renderWithProviders(
    <CancelLessonDialog lessonId={LESSON_ID} onClose={onClose} onCancelled={onCancelled} />,
  );
  await screen.findByRole("dialog", { name: "Cancelar aula" });
  return { ...view, onClose, onCancelled };
}

/** What the button "Candidaturas pendentes (N)" does in the app: it reads the queue of applications. */
function QueueProbe(): ReactElement {
  const { data } = useListPendingApplications({ status: "pending" });
  return <p>Candidaturas: {data === undefined ? "?" : data.total}</p>;
}

/** Opens and closes the dialog from outside, as the screens do, to look at what a new opening reads. */
function Opener(): ReactElement {
  const [isOpen, setIsOpen] = useState(true);

  return (
    <>
      <button type="button" onClick={() => setIsOpen(true)}>
        Abrir de novo
      </button>
      {isOpen ? <CancelLessonDialog lessonId={LESSON_ID} onClose={() => setIsOpen(false)} /> : null}
    </>
  );
}

describe("CancelLessonDialog", () => {
  describe("layout", () => {
    it("shows the warning, the reason and the danger button", async () => {
      await renderCancel();

      const dialog = screen.getByRole("dialog", { name: "Cancelar aula" });
      expect(dialog).toHaveClass("max-w-160");
      expect(within(dialog).getByText("Cancelar a aula estorna as horas")).toBeInTheDocument();
      expect(
        within(dialog).getByText(
          "As horas já lançadas para os membros presentes são estornadas. A aula continua no calendário, marcada como cancelada.",
        ),
      ).toBeInTheDocument();
      expect(reasonField()).toBeRequired();
      expect(reasonField()).toHaveAccessibleDescription(
        "Obrigatório. Aparece na ficha da aula e no calendário da turma.",
      );
      expect(within(dialog).getByRole("button", { name: "Voltar" })).toBeInTheDocument();
      expect(within(dialog).getByRole("button", { name: "Cancelar aula" })).toHaveClass(
        "button--danger",
      );
      expect(within(dialog).getByRole("button", { name: "Fechar" })).toBeInTheDocument();
    });

    it("shows the warning as a static alert, not as a live region read with the title", async () => {
      await renderCancel();

      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("describes the danger button with the warning, so the person hears what cancelling does when the focus gets there", async () => {
      await renderCancel();
      await screen.findByText("Nenhuma alocação nem candidatura pendente é afetada.");

      expect(button("Cancelar aula")).toHaveAccessibleDescription(
        /Cancelar a aula estorna as horas.*As horas já lançadas.*Nenhuma alocação nem candidatura pendente é afetada\./,
      );
    });

    it("draws no asterisk of its own: a required field draws its own", async () => {
      await renderCancel();

      expect(screen.getByRole("dialog").textContent).not.toContain("*");
    });

    it("focuses the reason when the dialog opens", async () => {
      await renderCancel();

      expect(reasonField()).toHaveFocus();
    });
  });

  describe("who is affected", () => {
    const withList = (...list: Parameters<typeof listLessonAssignmentsHandler>[0][]) =>
      server.use(...list.map((options) => listLessonAssignmentsHandler(options)));

    it("asks the assignments of that lesson when it opens", async () => {
      const onCall = vi.fn<(call: { id: string }) => void>();
      withList({ onCall });

      await renderCancel();
      await screen.findByText("Nenhuma alocação nem candidatura pendente é afetada.");

      expect(onCall).toHaveBeenCalledExactlyOnceWith({ id: LESSON_ID });
    });

    it("says how many assignments will be cancelled and how many pending applications will expire", async () => {
      withList({
        response: [
          buildLessonAssignmentRow(),
          buildLessonAssignmentRow({
            status: AssignmentStatus.pending,
            source: AssignmentSource.application,
          }),
        ],
      });
      await renderCancel();

      expect(
        await screen.findByText("1 alocação será cancelada e 1 candidatura pendente vai expirar."),
      ).toBeVisible();
    });

    it("writes the plural of each count on its own", async () => {
      const pendingApplication = () =>
        buildLessonAssignmentRow({
          status: AssignmentStatus.pending,
          source: AssignmentSource.application,
        });
      withList({
        response: [
          buildLessonAssignmentRow(),
          buildLessonAssignmentRow({ status: AssignmentStatus.confirmed }),
          pendingApplication(),
          pendingApplication(),
          pendingApplication(),
        ],
      });
      await renderCancel();

      expect(
        await screen.findByText(
          "2 alocações serão canceladas e 3 candidaturas pendentes vão expirar.",
        ),
      ).toBeVisible();
    });

    it("says only the assignments when there is no pending application, and only the applications when there is no assignment", async () => {
      withList({ response: [buildLessonAssignmentRow()] });
      const first = await renderCancel();
      expect(await screen.findByText("1 alocação será cancelada.")).toBeVisible();
      first.unmount();

      withList({
        response: [
          buildLessonAssignmentRow({
            status: AssignmentStatus.pending,
            source: AssignmentSource.application,
          }),
        ],
      });
      await renderCancel();
      expect(await screen.findByText("1 candidatura pendente vai expirar.")).toBeVisible();
    });

    it("says none is affected when nobody is in the lesson", async () => {
      await renderCancel();

      expect(
        await screen.findByText("Nenhuma alocação nem candidatura pendente é afetada."),
      ).toBeVisible();
    });

    it("says none is affected when everybody is already out: declined, cancelled and expired", async () => {
      withList({
        response: [
          buildLessonAssignmentRow({ status: AssignmentStatus.declined }),
          buildLessonAssignmentRow({ status: AssignmentStatus.cancelled }),
          buildLessonAssignmentRow({
            status: AssignmentStatus.expired,
            source: AssignmentSource.application,
          }),
        ],
      });
      await renderCancel();

      expect(
        await screen.findByText("Nenhuma alocação nem candidatura pendente é afetada."),
      ).toBeVisible();
    });

    it("counts a pending direct assignment as an assignment and a pending application as an application", async () => {
      withList({
        response: [
          buildLessonAssignmentRow({
            status: AssignmentStatus.pending,
            source: AssignmentSource.direct,
          }),
          buildLessonAssignmentRow({
            status: AssignmentStatus.pending,
            source: AssignmentSource.application,
          }),
        ],
      });
      await renderCancel();

      expect(
        await screen.findByText("1 alocação será cancelada e 1 candidatura pendente vai expirar."),
      ).toBeVisible();
    });

    it("says it is counting while the list is on its way", async () => {
      const response = createDeferred();
      withList({ delay: response.promise });
      await renderCancel();

      expect(screen.getByText("Contando as alocações e as candidaturas da aula…")).toBeVisible();

      response.resolve();
      expect(
        await screen.findByText("Nenhuma alocação nem candidatura pendente é afetada."),
      ).toBeVisible();
      expect(
        screen.queryByText("Contando as alocações e as candidaturas da aula…"),
      ).not.toBeInTheDocument();
    });

    it("keeps Cancelar aula working when the count fails, and says cancelling updates them anyway", async () => {
      const onCancel = vi.fn<(call: CancelLessonCall) => void>();
      withList({ error: { statusCode: 500, error: "INTERNAL", message: "boom" } });
      server.use(cancelLessonHandler({ onCall: onCancel }));
      const user = userEvent.setup();
      const { onClose } = await renderCancel();

      expect(
        await screen.findByText(
          "Não foi possível contar as alocações e as candidaturas da aula. Ao cancelar, elas são atualizadas do mesmo jeito.",
        ),
      ).toBeVisible();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(button("Cancelar aula")).toBeEnabled();

      await user.type(reasonField(), "Feriado");
      await submit(user);

      expect(await screen.findByText("Aula cancelada")).toBeInTheDocument();
      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
      expect(onCancel).toHaveBeenCalledExactlyOnceWith({
        id: LESSON_ID,
        body: { reason: "Feriado" },
      });
    });

    it("says the same when the connection fails", async () => {
      withList({ networkError: true });
      await renderCancel();

      expect(
        await screen.findByText(
          "Não foi possível contar as alocações e as candidaturas da aula. Ao cancelar, elas são atualizadas do mesmo jeito.",
        ),
      ).toBeVisible();
    });

    it("reads the list again each time the dialog opens, and says it is counting, not the old count, until the new one arrives", async () => {
      const onCall = vi.fn<(call: { id: string }) => void>();
      const reread = createDeferred();
      withList({ onCall });
      const user = userEvent.setup();
      const { queryClient } = await renderWithProviders(<Opener />);
      // As in the app, where what was read less than 30 seconds ago is fresh and not asked again.
      queryClient.setDefaultOptions({ queries: { retry: false, staleTime: 30_000 } });
      await screen.findByText("Nenhuma alocação nem candidatura pendente é afetada.");
      expect(onCall).toHaveBeenCalledTimes(1);

      await user.click(button("Voltar"));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      withList({
        onCall,
        response: [buildLessonAssignmentRow()],
        delay: reread.promise,
      });
      await user.click(button("Abrir de novo"));

      // The list is in the cache, but it is not the one of this moment: the old count is not shown.
      expect(
        await screen.findByText("Contando as alocações e as candidaturas da aula…"),
      ).toBeVisible();
      expect(
        screen.queryByText("Nenhuma alocação nem candidatura pendente é afetada."),
      ).not.toBeInTheDocument();

      reread.resolve();
      expect(await screen.findByText("1 alocação será cancelada.")).toBeVisible();
      expect(
        screen.queryByText("Contando as alocações e as candidaturas da aula…"),
      ).not.toBeInTheDocument();
      expect(onCall).toHaveBeenCalledTimes(2);
    });

    it("keeps the count of the cache when the re-read fails, instead of saying it could not count", async () => {
      const user = userEvent.setup();
      withList({ response: [buildLessonAssignmentRow()] });
      const { queryClient } = await renderWithProviders(<Opener />);
      queryClient.setDefaultOptions({ queries: { retry: false, staleTime: 30_000 } });
      await screen.findByText("1 alocação será cancelada.");

      await user.click(button("Voltar"));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      withList({ networkError: true });
      await user.click(button("Abrir de novo"));

      expect(await screen.findByText("1 alocação será cancelada.")).toBeVisible();
      expect(
        screen.queryByText(/Não foi possível contar as alocações e as candidaturas da aula/),
      ).not.toBeInTheDocument();
    });
  });

  describe("the reason is required", () => {
    it.each([
      ["empty", ""],
      ["only spaces", "   "],
    ])(
      "shows the error on the reason field and sends nothing when the reason is %s",
      async (_label, reason) => {
        const onCall = vi.fn();
        server.use(cancelLessonHandler({ onCall }));
        const user = userEvent.setup();
        const { onClose } = await renderCancel();
        if (reason) await user.type(reasonField(), reason);

        await submit(user);

        expect(await screen.findByText("Informe o motivo do cancelamento.")).toBeInTheDocument();
        expect(reasonField()).toHaveAttribute("aria-invalid", "true");
        expect(reasonField()).toHaveAccessibleDescription("Informe o motivo do cancelamento.");
        expect(reasonField()).toHaveFocus();
        expect(onCall).not.toHaveBeenCalled();
        expect(onClose).not.toHaveBeenCalled();
      },
    );

    it("refuses a reason longer than the maximum of the contract", async () => {
      const onCall = vi.fn();
      server.use(cancelLessonHandler({ onCall }));
      const user = userEvent.setup();
      await renderCancel();
      await user.click(reasonField());
      await user.paste("a".repeat(501));

      await submit(user);

      expect(
        await screen.findByText("O motivo pode ter no máximo 500 caracteres."),
      ).toBeInTheDocument();
      expect(onCall).not.toHaveBeenCalled();
    });

    it("clears the error when the person writes the reason", async () => {
      const user = userEvent.setup();
      await renderCancel();
      await submit(user);
      await screen.findByText("Informe o motivo do cancelamento.");

      await user.type(reasonField(), "Feriado");

      await waitFor(() => expect(reasonField()).not.toHaveAttribute("aria-invalid", "true"));
      expect(screen.queryByText("Informe o motivo do cancelamento.")).not.toBeInTheDocument();
    });
  });

  describe("cancelling", () => {
    it("PATCHes /cancel with the trimmed reason, shows the toast and closes", async () => {
      const onCall = vi.fn<(call: CancelLessonCall) => void>();
      const cancelled = buildCancelledLesson({ cancelReason: "Feriado municipal." });
      server.use(cancelLessonHandler({ response: cancelled, onCall }));
      const user = userEvent.setup();
      const { onClose, onCancelled, queryClient } = await renderCancel();
      await user.type(reasonField(), "  Feriado municipal.  ");

      await submit(user);

      expect(await screen.findByText("Aula cancelada")).toBeInTheDocument();
      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
      expect(onCall).toHaveBeenCalledExactlyOnceWith({
        id: LESSON_ID,
        body: { reason: "Feriado municipal." },
      });
      expect(onCancelled).toHaveBeenCalledWith(cancelled);
      expect(queryClient.getQueryData(getGetLessonQueryKey(LESSON_ID))).toMatchObject({
        status: LessonStatus.cancelled,
        cancelReason: "Feriado municipal.",
      });
    });

    it("after cancelling, the queue of applications is read again", async () => {
      const onQueue = vi.fn();
      server.use(
        cancelLessonHandler(),
        http.get("*/applications", () => {
          onQueue();
          return HttpResponse.json({ lessons: [], total: 0 });
        }),
      );
      const user = userEvent.setup();
      const onClose = vi.fn();
      await renderWithProviders(
        <>
          <QueueProbe />
          <CancelLessonDialog lessonId={LESSON_ID} onClose={onClose} />
        </>,
      );
      await screen.findByRole("dialog", { name: "Cancelar aula" });
      await waitFor(() => expect(onQueue).toHaveBeenCalledTimes(1));
      await user.type(reasonField(), "Feriado");

      await submit(user);

      await screen.findByText("Aula cancelada");
      await waitFor(() => expect(onQueue).toHaveBeenCalledTimes(2));
    });

    it("reads the assignments of the lesson again after cancelling", async () => {
      const onCall = vi.fn<(call: { id: string }) => void>();
      server.use(listLessonAssignmentsHandler({ onCall }), cancelLessonHandler());
      const user = userEvent.setup();
      await renderCancel();
      await waitFor(() => expect(onCall).toHaveBeenCalledTimes(1));
      await user.type(reasonField(), "Feriado");

      await submit(user);

      await screen.findByText("Aula cancelada");
      await waitFor(() => expect(onCall).toHaveBeenCalledTimes(2));
    });

    it("refreshes the lists and the class, and leaves the other lessons alone", async () => {
      server.use(cancelLessonHandler());
      const user = userEvent.setup();
      const { queryClient } = await renderCancel();
      const listKey = ["/lessons", { page: 1 }] as const;
      const otherLessonKey = getGetLessonQueryKey("01952ef7-0000-7000-8000-0000000000f2");
      queryClient.setQueryData(listKey, { data: [] });
      queryClient.setQueryData(otherLessonKey, buildLesson());
      await user.type(reasonField(), "Feriado");

      await submit(user);

      await screen.findByText("Aula cancelada");
      expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(true);
      expect(queryClient.getQueryState(otherLessonKey)?.isInvalidated).toBe(false);
    });

    it("Voltar closes without sending anything", async () => {
      const onCall = vi.fn();
      server.use(cancelLessonHandler({ onCall }));
      const user = userEvent.setup();
      const { onClose } = await renderCancel();
      await user.type(reasonField(), "Feriado");

      await user.click(button("Voltar"));

      expect(onClose).toHaveBeenCalledTimes(1);
      expect(onCall).not.toHaveBeenCalled();
    });

    it("Esc and the close button close it too", async () => {
      const user = userEvent.setup();
      const { onClose } = await renderCancel();

      await user.keyboard("{Escape}");
      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));

      await user.click(button("Fechar"));
      expect(onClose).toHaveBeenCalledTimes(2);
    });

    it("keeps the dialog shut and ignores a second press while the request is on its way", async () => {
      const response = createDeferred();
      const onCall = vi.fn<(call: CancelLessonCall) => void>();
      server.use(cancelLessonHandler({ delay: response.promise, onCall }));
      const user = userEvent.setup();
      const { onClose } = await renderCancel();
      await user.type(reasonField(), "Feriado");

      await submit(user);
      await waitFor(() => expect(onCall).toHaveBeenCalledTimes(1));

      await user.keyboard("{Escape}");
      await user.click(button("Fechar"));
      await user.click(button("Voltar"));
      await user.click(button(/Cancelando/));
      expect(onClose).not.toHaveBeenCalled();
      expect(button("Voltar")).toBeDisabled();
      expect(button(/Cancelando/)).toHaveTextContent("Cancelando…");
      expect(document.querySelector("form")).toHaveAttribute("aria-busy", "true");
      expect(onCall).toHaveBeenCalledTimes(1);

      response.resolve();
      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
      expect(onCall).toHaveBeenCalledTimes(1);
    });
  });

  describe("errors of the API", () => {
    it("maps a 400 VALIDATION_FAILED on reason to the field, with the focus on it", async () => {
      server.use(
        cancelLessonHandler({
          error: VALIDATION_ERROR([{ field: "reason", message: "must not be blank" }]),
        }),
      );
      const user = userEvent.setup();
      const { onClose } = await renderCancel();
      await user.type(reasonField(), "Feriado");

      await submit(user);

      expect(await screen.findByText("Revise este campo e tente de novo.")).toBeInTheDocument();
      expect(reasonField()).toHaveAttribute("aria-invalid", "true");
      expect(reasonField()).toHaveFocus();
      expect(onClose).not.toHaveBeenCalled();
    });

    it("shows 409 CLASS_ARCHIVED as an alert, with the focus on it", async () => {
      server.use(cancelLessonHandler({ error: CLASS_ARCHIVED_ERROR }));
      const user = userEvent.setup();
      const { onClose } = await renderCancel();
      await user.type(reasonField(), "Feriado");

      await submit(user);

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent(
        "A turma está arquivada. As aulas de uma turma arquivada ficam só para leitura.",
      );
      await waitFor(() => expect(alert.parentElement).toHaveFocus());
      expect(onClose).not.toHaveBeenCalled();
    });

    it("shows a network failure as an alert, and the next attempt clears it and cancels", async () => {
      server.use(cancelLessonHandler({ networkError: true }));
      const user = userEvent.setup();
      const { onClose } = await renderCancel();
      await user.type(reasonField(), "Feriado");

      await submit(user);

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Não foi possível conectar. Verifique sua conexão e tente novamente.",
      );

      server.use(cancelLessonHandler());
      await submit(user);

      expect(await screen.findByText("Aula cancelada")).toBeInTheDocument();
      expect(within(screen.getByRole("dialog")).queryByRole("alert")).not.toBeInTheDocument();
      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    });

    it("shows a 404 LESSON_NOT_FOUND as an alert and marks the lesson as out of date", async () => {
      server.use(cancelLessonHandler({ error: LESSON_NOT_FOUND_ERROR }));
      const user = userEvent.setup();
      const { queryClient } = await renderCancel();
      queryClient.setQueryData(getGetLessonQueryKey(LESSON_ID), buildLesson());
      await user.type(reasonField(), "Feriado");

      await submit(user);

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Aula não encontrada. Ela pode ter sido removida.",
      );
      expect(queryClient.getQueryState(getGetLessonQueryKey(LESSON_ID))?.isInvalidated).toBe(true);
    });

    it("shows a lesson that is already cancelled as a warning with the focus, turns Cancelar aula off and marks the lesson as out of date", async () => {
      server.use(cancelLessonHandler({ error: LESSON_CANCELLED_ERROR }));
      const user = userEvent.setup();
      const { onClose, queryClient } = await renderCancel();
      queryClient.setQueryData(getGetLessonQueryKey(LESSON_ID), buildLesson());
      await user.type(reasonField(), "Feriado");

      await submit(user);

      const warning = await screen.findByText(
        "Esta aula está cancelada e não pode mais ser alterada.",
      );
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      await waitFor(() => expect(warning.closest("[tabindex='-1']")).toHaveFocus());
      expect(button("Cancelar aula")).toBeDisabled();
      expect(onClose).not.toHaveBeenCalled();
      expect(queryClient.getQueryState(getGetLessonQueryKey(LESSON_ID))?.isInvalidated).toBe(true);
    });
  });
});
