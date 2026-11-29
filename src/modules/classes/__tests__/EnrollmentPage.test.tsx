import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";

import {
  ClassStatus,
  EnrollmentSkipReason,
  EnrollmentStatus,
  EnrollmentWarningCode,
  type AvailableStudentItemResponseDto,
  type ClassDetailDto,
  type ClassEnrollmentItemResponseDto,
  type EnrollmentClassRefResponseDto,
  type EnrollmentResponseDto,
  type EnrollStudentsResponseDto,
} from "@api/generated/model";
import { Role } from "@shared/lib/role";

import {
  buildClassDetail,
  buildClassSummary,
  buildMeUser,
  buildClassesPage,
  CLASS_ID,
  getClassHandler,
  listClassesHandler,
} from "./handlers";
import { classesRoutes, renderRoutes, server, setupClassesTestServer } from "./test-utils";

setupClassesTestServer();

const ROUTE = `/classes/${CLASS_ID}/enrollments`;

const HELENA = "01999a3e-7c1b-7000-8000-000000000301";
const JOSE = "01999a3e-7c1b-7000-8000-000000000302";
const CECILIA = "01999a3e-7c1b-7000-8000-000000000303";

const AVAILABLE: AvailableStudentItemResponseDto[] = [
  { id: HELENA, name: "Helena Martins Duarte", age: 62, currentClasses: [] },
  { id: JOSE, name: "José Almeida Ribeiro", age: 70, currentClasses: [] },
  {
    id: CECILIA,
    name: "Cecília Barbosa Nogueira",
    age: 66,
    currentClasses: [
      {
        id: "01999a3e-7c1b-7000-8000-0000000003f1",
        code: "INFO-B",
        name: null,
        edition: { id: "e", name: "2026.1" },
      },
    ],
  },
];

const ENROLLED: ClassEnrollmentItemResponseDto[] = [
  {
    id: "01999a3e-7c1b-7000-8000-000000000401",
    student: {
      id: "01999a3e-7c1b-7000-8000-000000000501",
      name: "Maria da Silva Santos",
      age: 67,
      phone: null,
      accessibilityNeeds: null,
    },
    status: EnrollmentStatus.active,
    enrolledAt: "2026-03-03T12:00:00.000Z",
    statusChangedAt: "2026-03-03T12:00:00.000Z",
    attendanceRate: null,
  },
];

function page<T>(data: T[]) {
  return { data, total: data.length, page: 1, limit: 20 };
}

interface Calls {
  enrollBodies: unknown[];
  removed: string[];
}

function useEnrollmentHandlers({
  detail = buildClassDetail(),
  enroll,
  remove,
}: {
  detail?: ClassDetailDto;
  enroll?: () => Response;
  remove?: () => Response | Promise<Response>;
} = {}): Calls {
  const calls: Calls = { enrollBodies: [], removed: [] };
  server.use(
    getClassHandler({ response: detail }),
    listClassesHandler({ response: buildClassesPage() }),
    http.get("*/classes/:id/available-students", () => HttpResponse.json(page(AVAILABLE))),
    http.get("*/classes/:id/enrollments", () => HttpResponse.json(page(ENROLLED))),
    http.post("*/classes/:id/enrollments", async ({ request }) => {
      calls.enrollBodies.push(await request.json());
      if (enroll) return enroll();
      const result: EnrollStudentsResponseDto = {
        enrolled: [],
        skipped: [],
        warnings: [],
        scheduleConflicts: [],
      };
      return HttpResponse.json(result, { status: 201 });
    }),
    http.delete("*/enrollments/:id", ({ params }) => {
      calls.removed.push(String(params.id));
      return remove ? remove() : new HttpResponse(null, { status: 204 });
    }),
  );
  return calls;
}

function availableCard(): HTMLElement {
  return screen.getByRole("list", { name: "Alunos disponíveis" });
}

const EDITION_2026_1 = { id: "01999a3e-7c1b-7000-8000-000000000801", name: "2026.1" };

const INFO_B: EnrollmentClassRefResponseDto = {
  id: "01999a3e-7c1b-7000-8000-0000000003f2",
  code: "INFO-B",
  name: "Informática Básica — Turma B",
  edition: EDITION_2026_1,
};

const ING_A: EnrollmentClassRefResponseDto = {
  id: "01999a3e-7c1b-7000-8000-0000000003f3",
  code: "ING-A",
  name: "Inglês para iniciantes",
  edition: EDITION_2026_1,
};

const INFO_C_UNNAMED: EnrollmentClassRefResponseDto = {
  id: "01999a3e-7c1b-7000-8000-0000000003f4",
  code: "INFO-C",
  name: null,
  edition: { id: "01999a3e-7c1b-7000-8000-000000000802", name: "2025.2" },
};

function enrolledNow(studentId: string, name: string, id: string): EnrollmentResponseDto {
  return {
    id,
    classId: CLASS_ID,
    student: { id: studentId, name },
    status: EnrollmentStatus.active,
    enrolledAt: "2026-03-10T12:00:00.000Z",
    statusChangedAt: "2026-03-10",
    statusReason: null,
  };
}

/** The 201 of the enrollment: the lists `result` does not give come empty, as the API sends them. */
function answerEnroll(result: Partial<EnrollStudentsResponseDto>): Response {
  return HttpResponse.json(
    {
      enrolled: [],
      skipped: [],
      warnings: [],
      scheduleConflicts: [],
      ...result,
    } satisfies EnrollStudentsResponseDto,
    { status: 201 },
  );
}

function toasts(): HTMLElement {
  return screen.getByRole("region", { name: "Notificações" });
}

describe("EnrollmentPage", () => {
  it("shows the seats taken, the available students with age and situation, and the enrolled ones", async () => {
    useEnrollmentHandlers();
    await renderRoutes(classesRoutes, { route: ROUTE });

    expect(await screen.findByText("Helena Martins Duarte")).toBeInTheDocument();
    expect(screen.getByText("12 de 15 vagas ocupadas")).toBeInTheDocument();
    expect(screen.getByText("62 anos • sem turma atual")).toBeInTheDocument();
    expect(screen.getByText("66 anos • turma atual: INFO-B")).toBeInTheDocument();
    expect(await screen.findByText("Maria da Silva Santos")).toBeInTheDocument();
    expect(screen.getByText("Matriculado(a) em 03/03/2026")).toBeInTheDocument();
    expect(screen.getByText("Nenhum aluno selecionado")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Matricular selecionados" })).toBeDisabled();
  });

  it("enrolls the selected students and says who was skipped and who lacks a prerequisite", async () => {
    const user = userEvent.setup();
    const calls = useEnrollmentHandlers({
      enroll: () =>
        HttpResponse.json(
          {
            enrolled: [
              {
                id: "01999a3e-7c1b-7000-8000-000000000601",
                classId: CLASS_ID,
                student: { id: HELENA, name: "Helena Martins Duarte" },
                status: EnrollmentStatus.active,
                enrolledAt: "2026-03-10T12:00:00.000Z",
                statusChangedAt: "2026-03-10T12:00:00.000Z",
                statusReason: null,
              },
            ],
            skipped: [
              {
                studentId: JOSE,
                reason: EnrollmentSkipReason.ALREADY_ENROLLED,
                enrollmentId: "01999a3e-7c1b-7000-8000-000000000602",
                status: EnrollmentStatus.active,
              },
            ],
            warnings: [
              {
                studentId: HELENA,
                code: EnrollmentWarningCode.PREREQUISITE_NOT_COMPLETED,
                courseId: "01999a3e-7c1b-7000-8000-000000000701",
                courseName: "Informática Básica I",
              },
            ],
            scheduleConflicts: [],
          } satisfies EnrollStudentsResponseDto,
          { status: 201 },
        ),
    });
    await renderRoutes(classesRoutes, { route: ROUTE });

    await user.click(await screen.findByRole("checkbox", { name: /Helena Martins Duarte/ }));
    await user.click(screen.getByRole("checkbox", { name: /José Almeida Ribeiro/ }));
    expect(screen.getByText("2 alunos selecionados")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Matricular selecionados (2)" }));

    expect(await screen.findByText("1 aluno matriculado")).toBeInTheDocument();
    expect(
      screen.getByText(
        "José Almeida Ribeiro já estava matriculado. Helena Martins Duarte ainda não concluiu o pré-requisito Informática Básica I.",
      ),
    ).toBeInTheDocument();
    expect(calls.enrollBodies).toEqual([{ studentIds: [HELENA, JOSE] }]);
    await waitFor(() => expect(screen.getByText("Nenhum aluno selecionado")).toBeInTheDocument());
  });

  it("warns in the success toast that the student enrolled from her file already has a lesson at the same time in another class", async () => {
    const user = userEvent.setup();
    const calls = useEnrollmentHandlers({
      enroll: () =>
        answerEnroll({
          enrolled: [
            enrolledNow(HELENA, "Helena Martins Duarte", "01999a3e-7c1b-7000-8000-000000000611"),
          ],
          scheduleConflicts: [
            { studentId: HELENA, class: INFO_B, firstConflictDate: "2026-03-17" },
          ],
        }),
    });
    await renderRoutes(classesRoutes, { route: `${ROUTE}?studentId=${HELENA}` });

    expect(await screen.findByRole("checkbox", { name: /Helena Martins Duarte/ })).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Matricular selecionado (1)" }));

    expect(await screen.findByText("1 aluno matriculado")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Helena Martins Duarte já tem aula no mesmo horário em Informática Básica — Turma B (2026.1) a partir de 17/03.",
      ),
    ).toBeInTheDocument();
    expect(calls.enrollBodies).toEqual([{ studentIds: [HELENA] }]);
    await waitFor(() => expect(screen.getByText("Nenhum aluno selecionado")).toBeInTheDocument());
  });

  it("names, from the answer of the enrollment, a student opened from her file who is not on the loaded page", async () => {
    const user = userEvent.setup();
    const outsider = "01999a3e-7c1b-7000-8000-0000000003ff";
    useEnrollmentHandlers({
      enroll: () =>
        answerEnroll({
          enrolled: [
            enrolledNow(outsider, "Zilda Nascimento Reis", "01999a3e-7c1b-7000-8000-000000000619"),
          ],
          warnings: [
            {
              code: EnrollmentWarningCode.PREREQUISITE_NOT_COMPLETED,
              studentId: outsider,
              courseId: "01999a3e-7c1b-7000-8000-0000000007a1",
              courseName: "Informática Básica I",
            },
          ],
          scheduleConflicts: [
            { studentId: outsider, class: INFO_B, firstConflictDate: "2026-03-17" },
          ],
        }),
    });
    await renderRoutes(classesRoutes, { route: `${ROUTE}?studentId=${outsider}` });

    await user.click(await screen.findByRole("button", { name: "Matricular selecionado (1)" }));

    expect(await screen.findByText("1 aluno matriculado")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Zilda Nascimento Reis ainda não concluiu o pré-requisito Informática Básica I. Zilda Nascimento Reis já tem aula no mesmo horário em Informática Básica — Turma B (2026.1) a partir de 17/03.",
      ),
    ).toBeInTheDocument();
  });

  it("says one sentence per student and class in conflict, in the order of the API", async () => {
    const user = userEvent.setup();
    useEnrollmentHandlers({
      enroll: () =>
        answerEnroll({
          enrolled: [
            enrolledNow(HELENA, "Helena Martins Duarte", "01999a3e-7c1b-7000-8000-000000000611"),
            enrolledNow(JOSE, "José Almeida Ribeiro", "01999a3e-7c1b-7000-8000-000000000612"),
          ],
          scheduleConflicts: [
            { studentId: HELENA, class: INFO_B, firstConflictDate: "2026-03-17" },
            { studentId: HELENA, class: ING_A, firstConflictDate: "2026-03-19" },
            { studentId: JOSE, class: INFO_B, firstConflictDate: "2026-03-17" },
          ],
        }),
    });
    await renderRoutes(classesRoutes, { route: ROUTE });

    await user.click(await screen.findByRole("checkbox", { name: /Helena Martins Duarte/ }));
    await user.click(screen.getByRole("checkbox", { name: /José Almeida Ribeiro/ }));
    await user.click(screen.getByRole("button", { name: "Matricular selecionados (2)" }));

    expect(await screen.findByText("2 alunos matriculados")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Helena Martins Duarte já tem aula no mesmo horário em Informática Básica — Turma B (2026.1) a partir de 17/03. " +
          "Helena Martins Duarte já tem aula no mesmo horário em Inglês para iniciantes (2026.1) a partir de 19/03. " +
          "José Almeida Ribeiro já tem aula no mesmo horário em Informática Básica — Turma B (2026.1) a partir de 17/03.",
      ),
    ).toBeInTheDocument();
  });

  it("names a class without a name by its code in the schedule warning", async () => {
    const user = userEvent.setup();
    useEnrollmentHandlers({
      enroll: () =>
        answerEnroll({
          enrolled: [
            enrolledNow(HELENA, "Helena Martins Duarte", "01999a3e-7c1b-7000-8000-000000000611"),
          ],
          scheduleConflicts: [
            { studentId: HELENA, class: INFO_C_UNNAMED, firstConflictDate: "2026-04-07" },
          ],
        }),
    });
    await renderRoutes(classesRoutes, { route: ROUTE });

    await user.click(await screen.findByRole("checkbox", { name: /Helena Martins Duarte/ }));
    await user.click(screen.getByRole("button", { name: "Matricular selecionado (1)" }));

    expect(await screen.findByText("1 aluno matriculado")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Helena Martins Duarte já tem aula no mesmo horário em INFO-C (2025.2) a partir de 07/04.",
      ),
    ).toBeInTheDocument();
  });

  it("puts the schedule warnings after who was skipped and who lacks a prerequisite", async () => {
    const user = userEvent.setup();
    useEnrollmentHandlers({
      enroll: () =>
        answerEnroll({
          enrolled: [
            enrolledNow(HELENA, "Helena Martins Duarte", "01999a3e-7c1b-7000-8000-000000000611"),
          ],
          skipped: [
            {
              studentId: JOSE,
              reason: EnrollmentSkipReason.ALREADY_ENROLLED,
              enrollmentId: "01999a3e-7c1b-7000-8000-000000000602",
              status: EnrollmentStatus.active,
            },
          ],
          warnings: [
            {
              studentId: HELENA,
              code: EnrollmentWarningCode.PREREQUISITE_NOT_COMPLETED,
              courseId: "01999a3e-7c1b-7000-8000-000000000701",
              courseName: "Informática Básica I",
            },
          ],
          scheduleConflicts: [
            { studentId: HELENA, class: INFO_B, firstConflictDate: "2026-03-17" },
          ],
        }),
    });
    await renderRoutes(classesRoutes, { route: ROUTE });

    await user.click(await screen.findByRole("checkbox", { name: /Helena Martins Duarte/ }));
    await user.click(screen.getByRole("checkbox", { name: /José Almeida Ribeiro/ }));
    await user.click(screen.getByRole("button", { name: "Matricular selecionados (2)" }));

    expect(await screen.findByText("1 aluno matriculado")).toBeInTheDocument();
    expect(
      screen.getByText(
        "José Almeida Ribeiro já estava matriculado. " +
          "Helena Martins Duarte ainda não concluiu o pré-requisito Informática Básica I. " +
          "Helena Martins Duarte já tem aula no mesmo horário em Informática Básica — Turma B (2026.1) a partir de 17/03.",
      ),
    ).toBeInTheDocument();
  });

  it("shows no schedule warning when nobody new was enrolled", async () => {
    const user = userEvent.setup();
    useEnrollmentHandlers({
      enroll: () =>
        answerEnroll({
          skipped: [
            {
              studentId: JOSE,
              reason: EnrollmentSkipReason.ALREADY_ENROLLED,
              enrollmentId: "01999a3e-7c1b-7000-8000-000000000602",
              status: EnrollmentStatus.active,
            },
          ],
        }),
    });
    await renderRoutes(classesRoutes, { route: ROUTE });

    await user.click(await screen.findByRole("checkbox", { name: /José Almeida Ribeiro/ }));
    await user.click(screen.getByRole("button", { name: "Matricular selecionado (1)" }));

    expect(await screen.findByText("Nenhum aluno novo foi matriculado")).toBeInTheDocument();
    expect(screen.getByText("José Almeida Ribeiro já estava matriculado.")).toBeInTheDocument();
    expect(screen.queryByText(/já tem aula no mesmo horário/)).toBeNull();
  });

  it("shows only the success, with no warning, when the enrollment has no schedule conflict", async () => {
    const user = userEvent.setup();
    useEnrollmentHandlers({
      enroll: () =>
        answerEnroll({
          enrolled: [
            enrolledNow(HELENA, "Helena Martins Duarte", "01999a3e-7c1b-7000-8000-000000000611"),
          ],
        }),
    });
    await renderRoutes(classesRoutes, { route: ROUTE });

    await user.click(await screen.findByRole("checkbox", { name: /Helena Martins Duarte/ }));
    await user.click(screen.getByRole("button", { name: "Matricular selecionado (1)" }));

    expect(await screen.findByText("1 aluno matriculado")).toBeInTheDocument();
    expect(within(toasts()).getByRole("alert")).toHaveTextContent(/^1 aluno matriculado$/);
  });

  it("selects with the keyboard: space marks the box and the count is announced", async () => {
    const user = userEvent.setup();
    useEnrollmentHandlers();
    await renderRoutes(classesRoutes, { route: ROUTE });

    const box = await screen.findByRole("checkbox", { name: /Helena Martins Duarte/ });
    box.focus();
    await user.keyboard(" ");

    expect(box).toBeChecked();
    expect(screen.getByText("1 aluno selecionado")).toBeInTheDocument();
  });

  it("warns before sending when the selection is over the seats left, and does not let it send", async () => {
    const user = userEvent.setup();
    const calls = useEnrollmentHandlers({
      detail: buildClassDetail({ summary: buildClassSummary({ enrolledCount: 14, capacity: 15 }) }),
    });
    await renderRoutes(classesRoutes, { route: ROUTE });

    await user.click(await screen.findByRole("checkbox", { name: /Helena Martins Duarte/ }));
    await user.click(screen.getByRole("checkbox", { name: /José Almeida Ribeiro/ }));

    expect(
      screen.getByText("A turma só tem 1 vaga. Deixe no máximo 1 aluno selecionado."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Matricular selecionados (2)" })).toBeDisabled();
    expect(calls.enrollBodies).toEqual([]);
  });

  it("shows the seats left of a 409 CLASS_FULL and enrolls nobody", async () => {
    const user = userEvent.setup();
    useEnrollmentHandlers({
      enroll: () =>
        HttpResponse.json(
          {
            statusCode: 409,
            error: "CLASS_FULL",
            message: "Class full.",
            details: [{ field: "studentIds", message: "1" }],
          },
          { status: 409 },
        ),
    });
    await renderRoutes(classesRoutes, { route: ROUTE });

    await user.click(await screen.findByRole("checkbox", { name: /Helena Martins Duarte/ }));
    await user.click(screen.getByRole("button", { name: "Matricular selecionado (1)" }));

    expect(
      await screen.findByText("A turma só tem 1 vaga. Ninguém foi matriculado."),
    ).toBeInTheDocument();
    expect(screen.getByText("1 aluno selecionado")).toBeInTheDocument();
  });

  it("turns the enrollment off for a class that is closed", async () => {
    useEnrollmentHandlers({ detail: buildClassDetail({ status: ClassStatus.completed }) });
    await renderRoutes(classesRoutes, { route: ROUTE });

    expect(
      await screen.findByText("Esta turma está encerrada e não recebe matrículas."),
    ).toBeInTheDocument();
    expect(await screen.findByRole("checkbox", { name: /Helena Martins Duarte/ })).toBeDisabled();
  });

  it("starts with the student of ?studentId= selected", async () => {
    useEnrollmentHandlers();
    await renderRoutes(classesRoutes, { route: `${ROUTE}?studentId=${HELENA}` });

    expect(await screen.findByRole("checkbox", { name: /Helena Martins Duarte/ })).toBeChecked();
    expect(within(availableCard()).getAllByRole("checkbox", { checked: true })).toHaveLength(1);
  });

  it("removes an enrollment after confirming, and explains a 409 ENROLLMENT_NOT_REMOVABLE", async () => {
    const user = userEvent.setup();
    let refuse = true;
    const calls = useEnrollmentHandlers({
      remove: () =>
        refuse
          ? HttpResponse.json(
              { statusCode: 409, error: "ENROLLMENT_NOT_REMOVABLE", message: "No." },
              { status: 409 },
            )
          : new HttpResponse(null, { status: 204 }),
    });
    await renderRoutes(classesRoutes, { route: ROUTE });
    const openRemoval = async () => {
      await user.click(
        await screen.findByRole("button", {
          name: "Remover a matrícula de Maria da Silva Santos",
        }),
      );
      return screen.findByRole("dialog", { name: "Remover matrícula" });
    };

    let dialog = await openRemoval();
    await user.click(within(dialog).getByRole("button", { name: "Remover matrícula" }));

    expect(
      await within(dialog).findByText(/Esta matrícula não pode ser removida/),
    ).toBeInTheDocument();

    // Opening the dialog again starts over, with the confirmation on.
    refuse = false;
    await user.click(within(dialog).getByRole("button", { name: "Voltar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    dialog = await openRemoval();
    expect(within(dialog).queryByText(/Esta matrícula não pode ser removida/)).toBeNull();
    await user.click(within(dialog).getByRole("button", { name: "Remover matrícula" }));

    expect(
      await screen.findByText("Matrícula de Maria da Silva Santos removida"),
    ).toBeInTheDocument();
    expect(calls.removed).toEqual([ENROLLED[0].id, ENROLLED[0].id]);
  });

  it("after a refused removal leaves Remover matrícula off and only Voltar on", async () => {
    const user = userEvent.setup();
    const calls = useEnrollmentHandlers({
      remove: () =>
        HttpResponse.json(
          { statusCode: 409, error: "ENROLLMENT_NOT_REMOVABLE", message: "No." },
          { status: 409 },
        ),
    });
    await renderRoutes(classesRoutes, { route: ROUTE });

    await user.click(
      await screen.findByRole("button", { name: "Remover a matrícula de Maria da Silva Santos" }),
    );
    const dialog = await screen.findByRole("dialog", { name: "Remover matrícula" });
    const confirm = within(dialog).getByRole("button", { name: "Remover matrícula" });
    expect(confirm).toBeEnabled();
    await user.click(confirm);

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Esta matrícula não pode ser removida, porque já tem presença registrada ou não está ativa. Altere a situação da matrícula.",
    );
    expect(within(dialog).getByRole("button", { name: "Remover matrícula" })).toBeDisabled();
    expect(within(dialog).getByRole("button", { name: "Voltar" })).toBeEnabled();

    await user.click(within(dialog).getByRole("button", { name: "Remover matrícula" }));
    expect(calls.removed).toEqual([ENROLLED[0].id]);
  });

  it("after a failure of the server leaves Remover matrícula on, and trying again removes", async () => {
    const user = userEvent.setup();
    let isDown = true;
    const calls = useEnrollmentHandlers({
      remove: () =>
        isDown
          ? HttpResponse.json({ statusCode: 503, message: "Unavailable" }, { status: 503 })
          : new HttpResponse(null, { status: 204 }),
    });
    await renderRoutes(classesRoutes, { route: ROUTE });

    await user.click(
      await screen.findByRole("button", { name: "Remover a matrícula de Maria da Silva Santos" }),
    );
    const dialog = await screen.findByRole("dialog", { name: "Remover matrícula" });
    await user.click(within(dialog).getByRole("button", { name: "Remover matrícula" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Não foi possível conectar. Verifique sua conexão e tente novamente.",
    );
    expect(within(dialog).getByRole("button", { name: "Remover matrícula" })).toBeEnabled();

    isDown = false;
    await user.click(within(dialog).getByRole("button", { name: "Remover matrícula" }));

    expect(
      await screen.findByText("Matrícula de Maria da Silva Santos removida"),
    ).toBeInTheDocument();
    expect(calls.removed).toEqual([ENROLLED[0].id, ENROLLED[0].id]);
  });

  it("keeps the label of Remover matrícula, under the spinner, while the removal is on its way", async () => {
    const user = userEvent.setup();
    let answer!: () => void;
    const answered = new Promise<void>((resolve) => {
      answer = resolve;
    });
    useEnrollmentHandlers({
      remove: async () => {
        await answered;
        return new HttpResponse(null, { status: 204 });
      },
    });
    await renderRoutes(classesRoutes, { route: ROUTE });

    await user.click(
      await screen.findByRole("button", { name: "Remover a matrícula de Maria da Silva Santos" }),
    );
    const dialog = await screen.findByRole("dialog", { name: "Remover matrícula" });
    await user.click(within(dialog).getByRole("button", { name: "Remover matrícula" }));

    // The same name and the same text, so the button keeps its width; the spinner goes over them.
    const confirm = within(dialog).getByRole("button", { name: "Remover matrícula" });
    await waitFor(() => expect(confirm).toHaveAttribute("aria-disabled", "true"));
    expect(confirm).toHaveTextContent(/^Remover matrícula$/);
    expect(confirm.querySelector("[data-slot='spinner']")).toBeInTheDocument();

    answer();
    expect(
      await screen.findByText("Matrícula de Maria da Silva Santos removida"),
    ).toBeInTheDocument();
  });

  it("asks for a class first on /enrollments", async () => {
    useEnrollmentHandlers();
    await renderRoutes(classesRoutes, { route: "/enrollments" });

    expect(
      await screen.findByText(
        "Escolha uma turma para ver os alunos disponíveis e os matriculados.",
      ),
    ).toBeInTheDocument();
  });

  it("blocks who cannot manage enrollments", async () => {
    useEnrollmentHandlers();
    await renderRoutes(classesRoutes, { route: ROUTE, user: buildMeUser(Role.member) });

    expect(await screen.findByText("Você não tem acesso a esta tela")).toBeInTheDocument();
    expect(screen.queryByText("Helena Martins Duarte")).not.toBeInTheDocument();
  });
});
