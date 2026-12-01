import type { QueryClient } from "@tanstack/react-query";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { getListStudentEnrollmentsQueryKey } from "@api/generated/classes/classes";
import {
  AccessibilityNeed,
  EnrollmentStatus,
  type StudentDetailDto,
  type StudentEnrollmentsResponseDto,
} from "@api/generated/model";
import { getGetStudentQueryKey } from "@api/generated/people/people";
import { buildMeUser, meHandler } from "@modules/auth/__tests__/handlers";
import { renderRoutes, server, setupAuthTestServer } from "@modules/auth/__tests__/test-utils";
import { Role } from "@shared/lib/role";

// Registers the "people" namespace.
import "../index";
import {
  buildStudentDetail,
  buildStudentEnrollment,
  buildStudentEnrollments,
  ENROLLMENT_INFO_A,
  ENROLLMENT_REDES_C,
  ENROLLMENT_SMART_B,
  getStudentHandler,
  listStudentEnrollmentsHandler,
  STUDENT_CREATOR_NAME,
  STUDENT_ID,
  STUDENT_NAME,
  STUDENT_NOT_FOUND_ERROR,
  type ApiErrorOptions,
} from "./handlers";
import { peopleRoutes } from "./test-routes";

setupAuthTestServer();

const STUDENT_ROUTE = `/students/${STUDENT_ID}`;
const ACCESSIBILITY_TITLE = "Necessidades de acessibilidade";
const ACCESSIBILITY_EMPTY = "Nenhuma necessidade de acessibilidade registrada.";
const ENROLLMENTS_ERROR: ApiErrorOptions = { statusCode: 500, error: "INTERNAL_SERVER_ERROR" };

interface RenderOptions {
  student?: StudentDetailDto;
  role?: Role;
  onGet?: (call: { id: string }) => void;
  /** The answer of GET /students/:id/enrollments: the enrollments of the Figma by default. */
  enrollments?: StudentEnrollmentsResponseDto;
  enrollmentsError?: ApiErrorOptions;
  enrollmentsDelay?: Promise<void>;
  onEnrollments?: (call: { id: string }) => void;
  /** Waits for the read of the enrollments to settle (data, empty or error); off to see it loading. */
  waitForEnrollments?: boolean;
}

/**
 * Renders the route of the student and waits for the header, whose `<h2>` is the name, and then for
 * the cards of the enrollments to leave their loading state.
 */
async function renderPage({
  student = buildStudentDetail(),
  role = Role.coordinator,
  onGet,
  enrollments,
  enrollmentsError,
  enrollmentsDelay,
  onEnrollments,
  waitForEnrollments = true,
}: RenderOptions = {}) {
  server.use(
    meHandler({ user: buildMeUser({ role }) }),
    getStudentHandler({ student, onCall: onGet }),
    listStudentEnrollmentsHandler({
      enrollments,
      error: enrollmentsError,
      delay: enrollmentsDelay,
      onCall: onEnrollments,
    }),
  );
  const view = await renderRoutes(peopleRoutes, { route: STUDENT_ROUTE });
  await screen.findByRole("heading", { level: 2, name: student.name });
  if (waitForEnrollments) {
    await waitFor(() => expect(screen.queryByRole("status")).not.toBeInTheDocument());
  }
  return view;
}

/** The card (the root with `data-slot="card"`) whose `<h2>` is `name`. */
function card(name: string): HTMLElement {
  const root = screen.getByRole("heading", { name }).closest("[data-slot='card']");
  if (!(root instanceof HTMLElement)) throw new Error(`No card titled "${name}"`);
  return root;
}

/** The value (`<dd>`) of the field `label` (`<dt>`) inside `scope`. */
function valueOf(scope: HTMLElement, label: string): HTMLElement {
  const value = within(scope).getByText(label, { selector: "dt" }).nextElementSibling;
  if (!(value instanceof HTMLElement)) throw new Error(`No value for "${label}"`);
  return value;
}

/** The labels (`<dt>`) of `scope`, in the order they are read. */
const labels = (scope: HTMLElement) =>
  within(scope)
    .getAllByText(/.+/, { selector: "dt" })
    .map((term) => term.textContent);

const tags = (scope: HTMLElement) =>
  within(scope)
    .getAllByRole("listitem")
    .map((tag) => tag.textContent);

const header = () => card(STUDENT_NAME);
const accessibilityTable = () => screen.getByRole("table", { name: ACCESSIBILITY_TITLE });
const cellsOf = (row: HTMLElement) => within(row).getAllByRole("cell");

/** The headers of the table named `name` (by its caption), in the order they are read. */
const columnsOf = (name: string) =>
  within(screen.getByRole("table", { name }))
    .getAllByRole("columnheader")
    .map((column) => column.textContent);

/** The rows of the body of the table named `name`, without the row of the headers. */
const bodyRowsOf = (name: string) =>
  within(screen.getByRole("table", { name })).getAllByRole("row").slice(1);

/** The texts of the cells of each row of the body of the table named `name`. */
const rowsOf = (name: string) =>
  bodyRowsOf(name).map((row) => cellsOf(row).map((cell) => cell.textContent));

/** The `EmptyValue` inside `scope`: a dash hidden from screen readers, read as "Não informado". */
function expectEmptyValue(scope: HTMLElement) {
  expect(within(scope).getByText("—")).toHaveAttribute("aria-hidden", "true");
  expect(within(scope).getByText("Não informado")).toHaveClass("sr-only");
}

function createDeferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

/**
 * Asks for the enrollments again, as a change made elsewhere does, and waits for the screen: the cache
 * tells its observers in a timer of its own, so the render comes one tick after the answer.
 */
async function refetchEnrollments(queryClient: QueryClient) {
  await act(async () => {
    await queryClient.invalidateQueries({
      queryKey: getListStudentEnrollmentsQueryKey(STUDENT_ID),
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

/** Lists the requests the page makes, without the one of the session. */
function trackRequests() {
  const requests: string[] = [];
  server.events.on("request:start", ({ request }) => {
    requests.push(`${request.method} ${new URL(request.url).pathname}`);
  });
  return {
    withoutSession: () => requests.filter((request) => !request.endsWith("/auth/me")),
    stop: () => server.events.removeAllListeners("request:start"),
  };
}

describe("StudentDetailPage", () => {
  describe("loading the student", () => {
    it("shows a loading state while the student is on its way", async () => {
      const deferred = createDeferred();
      server.use(
        meHandler(),
        getStudentHandler({ delay: deferred.promise }),
        listStudentEnrollmentsHandler(),
      );
      await renderRoutes(peopleRoutes, { route: STUDENT_ROUTE });

      // The session loads first ("Carregando sua sessão..."), then the student.
      expect(await screen.findByText("Carregando o aluno…")).toBeInTheDocument();
      expect(screen.getByRole("status")).toHaveTextContent("Carregando o aluno…");
      expect(screen.queryByRole("heading", { name: STUDENT_NAME })).not.toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Dados pessoais" })).not.toBeInTheDocument();

      deferred.resolve();
      expect(await screen.findByRole("heading", { name: STUDENT_NAME })).toBeInTheDocument();
      expect(screen.queryByText("Carregando o aluno…")).not.toBeInTheDocument();
      await waitFor(() => expect(screen.queryByRole("status")).not.toBeInTheDocument());
    });

    it("shows the name and the tags: status, age, active classes and accessibility", async () => {
      await renderPage();

      expect(
        within(header()).getByRole("heading", { level: 2, name: STUDENT_NAME }),
      ).toBeInTheDocument();
      expect(tags(header())).toEqual([
        "Ativa",
        "67 anos",
        "2 turmas ativas",
        "Acessibilidade: visual",
      ]);
    });

    it("counts a single active class in the singular", async () => {
      await renderPage({ enrollments: buildStudentEnrollments([ENROLLMENT_INFO_A]) });

      expect(tags(header())).toContain("1 turma ativa");
    });

    it.each([
      ["only a completed enrollment", [ENROLLMENT_REDES_C]],
      ["no enrollment", []],
    ])(
      "has no tag of active classes when the student has none: %s",
      async (_label, enrollments) => {
        await renderPage({ enrollments: buildStudentEnrollments(enrollments) });

        expect(tags(header())).toEqual(["Ativa", "67 anos", "Acessibilidade: visual"]);
      },
    );

    it.each([
      [AccessibilityNeed.hearing, "Acessibilidade: auditiva"],
      [AccessibilityNeed.motor, "Acessibilidade: motora"],
      [AccessibilityNeed.cognitive, "Acessibilidade: cognitiva"],
      [AccessibilityNeed.other, "Acessibilidade: outra"],
    ])("names the category %s in the tag, in lower case", async (need, tag) => {
      await renderPage({ student: buildStudentDetail({ accessibilityNeeds: [need] }) });

      expect(tags(header())).toContain(tag);
    });

    it("has no tag of accessibility without a category", async () => {
      await renderPage({
        student: buildStudentDetail({
          accessibilityNeeds: [],
          classNeeds: null,
          supportResource: null,
        }),
      });

      expect(tags(header())).toEqual(["Ativa", "67 anos", "2 turmas ativas"]);
    });

    it("counts a single year in the singular", async () => {
      await renderPage({ student: buildStudentDetail({ age: 1 }) });

      expect(tags(header())).toContain("1 ano");
    });
  });

  describe("Dados pessoais", () => {
    it("shows the twelve fields of the Figma, in its order, formatted", async () => {
      await renderPage();

      const personal = card("Dados pessoais");

      expect(labels(personal)).toEqual([
        "Nome completo",
        "Data de nascimento",
        "Idade",
        "Telefone",
        "E-mail",
        "Escolaridade",
        "Tem smartphone",
        "Tem computador",
        "Como conheceu o TEDI",
        "Contato de emergência",
        "Telefone de emergência",
        "Cadastrada por",
      ]);
      expect(valueOf(personal, "Nome completo")).toHaveTextContent(/^Maria da Silva Santos$/);
      expect(valueOf(personal, "Data de nascimento")).toHaveTextContent(/^14\/03\/1959$/);
      expect(valueOf(personal, "Idade")).toHaveTextContent(/^67 anos$/);
      expect(valueOf(personal, "Telefone")).toHaveTextContent(/^\(11\) 98765-4321$/);
      expect(valueOf(personal, "E-mail")).toHaveTextContent(/^maria\.santos@example\.com$/);
      expect(valueOf(personal, "Escolaridade")).toHaveTextContent(/^Ensino médio completo$/);
      expect(valueOf(personal, "Tem smartphone")).toHaveTextContent(/^Sim$/);
      expect(valueOf(personal, "Tem computador")).toHaveTextContent(/^Não$/);
      expect(valueOf(personal, "Como conheceu o TEDI")).toHaveTextContent(
        /^Indicação de uma amiga$/,
      );
      expect(valueOf(personal, "Contato de emergência")).toHaveTextContent(/^João Santos$/);
      expect(valueOf(personal, "Telefone de emergência")).toHaveTextContent(/^\(11\) 91234-5678$/);
      expect(valueOf(personal, "Cadastrada por")).toHaveTextContent(
        /^Beatriz Nunes — 18\/02\/2026$/,
      );
    });

    it("shows the age the API sent, and does not work it out from the birth date", async () => {
      await renderPage({ student: buildStudentDetail({ birthDate: "2020-01-01", age: 67 }) });

      expect(valueOf(card("Dados pessoais"), "Idade")).toHaveTextContent(/^67 anos$/);
    });

    it("formats a landline phone number too", async () => {
      await renderPage({
        student: buildStudentDetail({
          phone: "1133334444",
          emergencyContact: { name: "João Santos", phone: "1155556666" },
        }),
      });

      const personal = card("Dados pessoais");
      expect(valueOf(personal, "Telefone")).toHaveTextContent(/^\(11\) 3333-4444$/);
      expect(valueOf(personal, "Telefone de emergência")).toHaveTextContent(/^\(11\) 5555-6666$/);
    });

    it("shows a dash, read as Não informado, in every field the registration left empty", async () => {
      await renderPage({
        student: buildStudentDetail({
          phone: null,
          email: null,
          education: null,
          hasSmartphone: null,
          hasComputer: null,
          howFoundUs: null,
          emergencyContact: { name: null, phone: null },
        }),
      });

      const personal = card("Dados pessoais");
      for (const label of [
        "Telefone",
        "E-mail",
        "Escolaridade",
        "Tem smartphone",
        "Tem computador",
        "Como conheceu o TEDI",
        "Contato de emergência",
        "Telefone de emergência",
      ]) {
        const value = within(valueOf(personal, label));
        expect(value.getByText("—"), label).toHaveAttribute("aria-hidden", "true");
        expect(value.getByText("Não informado"), label).toHaveClass("sr-only");
      }
      // What the registration does have is still there.
      expect(valueOf(personal, "Nome completo")).toHaveTextContent(/^Maria da Silva Santos$/);
      expect(valueOf(personal, "Data de nascimento")).toHaveTextContent(/^14\/03\/1959$/);
    });

    it("does not take an unknown yes/no for a Não", async () => {
      await renderPage({
        student: buildStudentDetail({ hasSmartphone: null, hasComputer: false }),
      });

      const personal = card("Dados pessoais");
      expect(valueOf(personal, "Tem smartphone")).not.toHaveTextContent(/^Não$/);
      expect(valueOf(personal, "Tem smartphone")).toHaveTextContent("Não informado");
      expect(valueOf(personal, "Tem computador")).toHaveTextContent(/^Não$/);
    });

    it("keeps only the date of the registration when the person who registered was deleted", async () => {
      await renderPage({ student: buildStudentDetail({ createdBy: null }) });

      expect(valueOf(card("Dados pessoais"), "Cadastrada por")).toHaveTextContent(
        /^Em 18\/02\/2026$/,
      );
    });
  });

  describe("Necessidades de acessibilidade", () => {
    it("is a table with the four columns of the Figma and one row", async () => {
      await renderPage();

      const table = accessibilityTable();
      expect(
        within(table)
          .getAllByRole("columnheader")
          .map((column) => column.textContent),
      ).toEqual(["Categoria", "O que a pessoa precisa", "Recurso de apoio", "Registrado por"]);

      const rows = within(table).getAllByRole("row");
      expect(rows).toHaveLength(2);
      expect(cellsOf(rows[1]).map((cell) => cell.textContent)).toEqual([
        "Visual",
        "Sentar perto da tela e material com letra grande",
        "Lupa e fonte ampliada",
        STUDENT_CREATOR_NAME,
      ]);
      expect(within(card(ACCESSIBILITY_TITLE)).queryByText(ACCESSIBILITY_EMPTY)).toBeNull();
    });

    it("says there is no record, under the headers, for a student without category", async () => {
      await renderPage({
        student: buildStudentDetail({
          accessibilityNeeds: [],
          classNeeds: null,
          supportResource: null,
        }),
      });

      const table = accessibilityTable();
      expect(within(table).getAllByRole("columnheader")).toHaveLength(4);
      expect(within(table).getAllByRole("row")).toHaveLength(2);
      expect(within(table).getByText(ACCESSIBILITY_EMPTY)).toBeInTheDocument();
      expect(within(table).queryByText("Nenhuma")).not.toBeInTheDocument();
    });

    it("keeps the row without category that has text written, with Nenhuma in the category", async () => {
      await renderPage({
        student: buildStudentDetail({
          accessibilityNeeds: [],
          classNeeds: "Prefere ficar perto da porta",
          supportResource: null,
        }),
      });

      const table = accessibilityTable();
      const rows = within(table).getAllByRole("row");
      expect(rows).toHaveLength(2);
      expect(cellsOf(rows[1])[0]).toHaveTextContent(/^Nenhuma$/);
      expect(cellsOf(rows[1])[1]).toHaveTextContent("Prefere ficar perto da porta");
      expect(within(table).queryByText(ACCESSIBILITY_EMPTY)).not.toBeInTheDocument();
      // No category, so no tag of accessibility in the header.
      expect(tags(header())).toEqual(["Ativa", "67 anos", "2 turmas ativas"]);
    });

    it("shows one tag per category in the row, in the order of the contract", async () => {
      await renderPage({
        student: buildStudentDetail({
          accessibilityNeeds: [AccessibilityNeed.hearing, AccessibilityNeed.cognitive],
        }),
      });

      const category = cellsOf(within(accessibilityTable()).getAllByRole("row")[1])[0];
      expect(
        within(category)
          .getAllByRole("listitem")
          .map((item) => item.textContent),
      ).toEqual(["Auditiva", "Cognitiva"]);
      expect(tags(header())).toContain("Acessibilidade: auditiva e cognitiva");
    });

    it("shows a dash, read as Não informado, for what is not written and for a deleted author", async () => {
      await renderPage({
        student: buildStudentDetail({ classNeeds: null, supportResource: null, createdBy: null }),
      });

      const cells = cellsOf(within(accessibilityTable()).getAllByRole("row")[1]);
      expect(cells[0]).toHaveTextContent(/^Visual$/);
      for (const cell of cells.slice(1)) {
        expect(within(cell).getByText("—")).toHaveAttribute("aria-hidden", "true");
        expect(within(cell).getByText("Não informado")).toHaveClass("sr-only");
      }
    });
  });

  describe("Registro", () => {
    it("has only who registered the student and the date of the last change", async () => {
      await renderPage();

      const record = card("Registro");
      expect(labels(record)).toEqual(["Cadastrada por", "Última atualização"]);
      expect(valueOf(record, "Cadastrada por")).toHaveTextContent(/^Beatriz Nunes$/);
      expect(valueOf(record, "Última atualização")).toHaveTextContent(/^20\/10\/2026$/);
    });

    it("shows a dash, read as Não informado, when the person who registered was deleted", async () => {
      await renderPage({ student: buildStudentDetail({ createdBy: null }) });

      const value = within(valueOf(card("Registro"), "Cadastrada por"));
      expect(value.getByText("—")).toHaveAttribute("aria-hidden", "true");
      expect(value.getByText("Não informado")).toHaveClass("sr-only");
      expect(valueOf(card("Registro"), "Última atualização")).toHaveTextContent(/^20\/10\/2026$/);
    });
  });

  describe("the enrollments read", () => {
    it("asks GET /students/:id once and then GET /students/:id/enrollments once, shared by the three cards and the tag of active classes", async () => {
      const onGet = vi.fn();
      const onEnrollments = vi.fn();
      const requests = trackRequests();

      try {
        await renderPage({ onGet, onEnrollments });

        expect(onGet).toHaveBeenCalledExactlyOnceWith({ id: STUDENT_ID });
        expect(onEnrollments).toHaveBeenCalledExactlyOnceWith({ id: STUDENT_ID });
        expect(requests.withoutSession()).toEqual([
          `GET /students/${STUDENT_ID}`,
          `GET /students/${STUDENT_ID}/enrollments`,
        ]);
        expect(tags(header())).toContain("2 turmas ativas");
      } finally {
        requests.stop();
      }
    });

    it("shows the rest of the page while the enrollments are on their way, with a loading state in each of the three cards and no tag of active classes", async () => {
      const deferred = createDeferred();
      await renderPage({ enrollmentsDelay: deferred.promise, waitForEnrollments: false });

      expect(screen.getAllByRole("status")).toHaveLength(3);
      expect(within(card("Matrículas")).getByRole("status")).toHaveTextContent(
        "Carregando as matrículas…",
      );
      expect(within(card("Resumo")).getByRole("status")).toHaveTextContent("Carregando o resumo…");
      expect(within(card("Histórico de cursos")).getByRole("status")).toHaveTextContent(
        "Carregando o histórico de cursos…",
      );
      expect(screen.queryByRole("table", { name: "Matrículas" })).not.toBeInTheDocument();
      expect(valueOf(card("Dados pessoais"), "Nome completo")).toHaveTextContent(STUDENT_NAME);
      expect(accessibilityTable()).toBeInTheDocument();
      expect(tags(header())).toEqual(["Ativa", "67 anos", "Acessibilidade: visual"]);

      deferred.resolve();
      await waitFor(() => expect(screen.queryByRole("status")).not.toBeInTheDocument());
      expect(screen.getByRole("table", { name: "Matrículas" })).toBeInTheDocument();
      expect(tags(header())).toContain("2 turmas ativas");
    });

    it("shows an error with Tentar de novo in each of the three cards when the enrollments fail, and keeps the rest of the page", async () => {
      await renderPage({ enrollmentsError: ENROLLMENTS_ERROR });

      expect(screen.getAllByRole("alert")).toHaveLength(3);
      expect(within(card("Matrículas")).getByRole("alert")).toHaveTextContent(
        "Não foi possível carregar as matrículas.",
      );
      expect(within(card("Resumo")).getByRole("alert")).toHaveTextContent(
        "Não foi possível carregar o resumo.",
      );
      expect(within(card("Histórico de cursos")).getByRole("alert")).toHaveTextContent(
        "Não foi possível carregar o histórico de cursos.",
      );
      expect(screen.getAllByRole("button", { name: "Tentar de novo" })).toHaveLength(3);
      expect(valueOf(card("Dados pessoais"), "Nome completo")).toHaveTextContent(STUDENT_NAME);
      expect(rowsOf(ACCESSIBILITY_TITLE)).toHaveLength(1);
      expect(valueOf(card("Registro"), "Cadastrada por")).toHaveTextContent(STUDENT_CREATOR_NAME);
      expect(tags(header())).toEqual(["Ativa", "67 anos", "Acessibilidade: visual"]);
      expect(screen.queryByText(/em breve/i)).not.toBeInTheDocument();
    });

    it.each([["Matrículas"], ["Resumo"], ["Histórico de cursos"]])(
      "Tentar de novo in %s asks again only for the enrollments and brings the three cards back",
      async (title) => {
        const user = userEvent.setup();
        const requests = trackRequests();

        try {
          await renderPage({ enrollmentsError: ENROLLMENTS_ERROR });

          const before = requests.withoutSession().length;
          server.use(listStudentEnrollmentsHandler());
          await user.click(within(card(title)).getByRole("button", { name: "Tentar de novo" }));

          expect(await screen.findByRole("table", { name: "Matrículas" })).toBeInTheDocument();
          expect(requests.withoutSession().slice(before)).toEqual([
            `GET /students/${STUDENT_ID}/enrollments`,
          ]);
          expect(screen.queryByRole("alert")).not.toBeInTheDocument();
          expect(labels(card("Resumo"))).toEqual([
            "Frequência",
            "Turmas ativas",
            "Cursos concluídos",
            "Primeira matrícula",
          ]);
          expect(screen.getByRole("table", { name: "Histórico de cursos" })).toBeInTheDocument();
          expect(tags(header())).toContain("2 turmas ativas");
        } finally {
          requests.stop();
        }
      },
    );

    it("brings the three cards back to their loading state while Tentar de novo asks again, with no error left on the screen", async () => {
      const user = userEvent.setup();
      await renderPage({ enrollmentsError: ENROLLMENTS_ERROR });

      const deferred = createDeferred();
      server.use(listStudentEnrollmentsHandler({ delay: deferred.promise }));
      await user.click(within(card("Resumo")).getByRole("button", { name: "Tentar de novo" }));

      await waitFor(() => expect(screen.getAllByRole("status")).toHaveLength(3));
      expect(within(card("Matrículas")).getByRole("status")).toHaveTextContent(
        "Carregando as matrículas…",
      );
      expect(within(card("Resumo")).getByRole("status")).toHaveTextContent("Carregando o resumo…");
      expect(within(card("Histórico de cursos")).getByRole("status")).toHaveTextContent(
        "Carregando o histórico de cursos…",
      );
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Tentar de novo" })).not.toBeInTheDocument();

      deferred.resolve();
      expect(await screen.findByRole("table", { name: "Matrículas" })).toBeInTheDocument();
      await waitFor(() => expect(screen.queryByRole("status")).not.toBeInTheDocument());
    });

    it("keeps the enrollments on the screen when a refetch fails", async () => {
      const { queryClient } = await renderPage();
      server.use(listStudentEnrollmentsHandler({ error: ENROLLMENTS_ERROR }));

      await refetchEnrollments(queryClient);

      expect(queryClient.getQueryState(getListStudentEnrollmentsQueryKey(STUDENT_ID))?.status).toBe(
        "error",
      );
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(rowsOf("Matrículas")).toHaveLength(3);
      expect(rowsOf("Histórico de cursos")).toHaveLength(3);
      expect(valueOf(card("Resumo"), "Turmas ativas")).toHaveTextContent(/^2$/);
    });

    it.each([
      ["with enrollments", buildStudentEnrollments()],
      ["without enrollments", buildStudentEnrollments([])],
    ])("has no card that says em breve %s", async (_label, enrollments) => {
      await renderPage({ enrollments });

      expect(screen.queryByText(/em breve/i)).not.toBeInTheDocument();
      expect(within(card("Matrículas")).getByRole("table")).toBeInTheDocument();
      expect(labels(card("Resumo"))).toHaveLength(4);
      expect(within(card("Histórico de cursos")).getByRole("table")).toBeInTheDocument();
    });
  });

  describe("Matrículas", () => {
    it("is a table with the five columns of the Figma and one row per enrollment, in the order of the API", async () => {
      await renderPage();

      expect(columnsOf("Matrículas")).toEqual([
        "Turma",
        "Curso",
        "Edição",
        "Situação",
        "Frequência",
      ]);
      expect(rowsOf("Matrículas")).toEqual([
        ["Informática Básica — A", "Informática Básica", "2026.1", "Ativa", "92%"],
        ["Smartphones no dia a dia — B", "Smartphones no dia a dia", "2026.1", "Ativa", "88%"],
        ["Redes Sociais — C", "Redes Sociais com Segurança", "2025.2", "Concluída", "95%"],
      ]);
    });

    it("shows a dropped enrollment with the neutral tag Desistente", async () => {
      await renderPage({
        enrollments: buildStudentEnrollments([
          { ...ENROLLMENT_SMART_B, status: EnrollmentStatus.dropped },
        ]),
      });

      expect(rowsOf("Matrículas")).toEqual([
        ["Smartphones no dia a dia — B", "Smartphones no dia a dia", "2026.1", "Desistente", "88%"],
      ]);
      expect(rowsOf("Histórico de cursos")).toEqual([["Nenhum curso ainda."]]);
      expect(tags(header())).toEqual(["Ativa", "67 anos", "Acessibilidade: visual"]);
    });

    it("shows the code of a class that has no name", async () => {
      await renderPage({
        enrollments: buildStudentEnrollments([
          buildStudentEnrollment({ class: { ...ENROLLMENT_INFO_A.class, name: null } }),
        ]),
      });

      expect(cellsOf(bodyRowsOf("Matrículas")[0])[0]).toHaveTextContent(/^INFO-A$/);
    });

    it("shows a dash, read as Não informado, for an enrollment with no roll call yet", async () => {
      await renderPage({
        enrollments: buildStudentEnrollments([buildStudentEnrollment({ attendanceRate: null })]),
      });

      const attendance = cellsOf(bodyRowsOf("Matrículas")[0])[4];
      expectEmptyValue(attendance);
      expect(attendance).not.toHaveTextContent("%");
    });

    it("says Nenhuma matrícula ainda. under the headers for a student with no enrollment", async () => {
      await renderPage({ enrollments: buildStudentEnrollments([]) });

      expect(columnsOf("Matrículas")).toEqual([
        "Turma",
        "Curso",
        "Edição",
        "Situação",
        "Frequência",
      ]);
      expect(rowsOf("Matrículas")).toEqual([["Nenhuma matrícula ainda."]]);
    });
  });

  describe("Resumo", () => {
    it("shows Frequência, Turmas ativas, Cursos concluídos and Primeira matrícula, in the order of the Figma", async () => {
      await renderPage();

      const summary = card("Resumo");
      expect(labels(summary)).toEqual([
        "Frequência",
        "Turmas ativas",
        "Cursos concluídos",
        "Primeira matrícula",
      ]);
      expect(valueOf(summary, "Frequência")).toHaveTextContent(/^92%$/);
      expect(valueOf(summary, "Turmas ativas")).toHaveTextContent(/^2$/);
      expect(valueOf(summary, "Cursos concluídos")).toHaveTextContent(/^1$/);
      expect(valueOf(summary, "Primeira matrícula")).toHaveTextContent(/^05\/08\/2025$/);
    });

    it("shows the overall attendance of the API, which may differ from the mean of the enrollments", async () => {
      await renderPage({
        enrollments: buildStudentEnrollments(undefined, { attendanceRate: 0.89 }),
      });

      expect(valueOf(card("Resumo"), "Frequência")).toHaveTextContent(/^89%$/);
      expect(rowsOf("Matrículas").map((row) => row[4])).toEqual(["92%", "88%", "95%"]);
    });

    it.each([
      [0.896, "90%"],
      [0.894, "89%"],
    ])("rounds %s to %s, like the column Frequência of Matrículas", async (rate, text) => {
      await renderPage({
        enrollments: buildStudentEnrollments([buildStudentEnrollment({ attendanceRate: rate })], {
          attendanceRate: rate,
        }),
      });

      expect(valueOf(card("Resumo"), "Frequência").textContent).toBe(text);
      expect(cellsOf(bodyRowsOf("Matrículas")[0])[4].textContent).toBe(text);
    });

    it("shows 0% for a student who missed every roll call: zero is a value, not a dash", async () => {
      await renderPage({
        enrollments: buildStudentEnrollments([buildStudentEnrollment({ attendanceRate: 0 })], {
          attendanceRate: 0,
        }),
      });

      const attendance = valueOf(card("Resumo"), "Frequência");
      expect(attendance).toHaveTextContent(/^0%$/);
      expect(within(attendance).queryByText("—")).not.toBeInTheDocument();
    });

    it("shows a dash, read as Não informado, in Frequência for a student with enrollments and no roll call yet", async () => {
      await renderPage({
        enrollments: buildStudentEnrollments([buildStudentEnrollment({ attendanceRate: null })], {
          attendanceRate: null,
        }),
      });

      const summary = card("Resumo");
      const attendance = valueOf(summary, "Frequência");
      expectEmptyValue(attendance);
      expect(attendance).not.toHaveTextContent("%");
      expect(valueOf(summary, "Turmas ativas")).toHaveTextContent(/^1$/);
    });

    it("shows 0, 0 and a dash for a student with no enrollment", async () => {
      await renderPage({ enrollments: buildStudentEnrollments([]) });

      const summary = card("Resumo");
      expectEmptyValue(valueOf(summary, "Frequência"));
      expect(valueOf(summary, "Turmas ativas")).toHaveTextContent(/^0$/);
      expect(valueOf(summary, "Cursos concluídos")).toHaveTextContent(/^0$/);
      expectEmptyValue(valueOf(summary, "Primeira matrícula"));
    });
  });

  describe("Histórico de cursos", () => {
    it("shows the completed course of a student with a completed enrollment, as Concluído", async () => {
      await renderPage({ enrollments: buildStudentEnrollments([ENROLLMENT_REDES_C]) });

      expect(rowsOf("Histórico de cursos")).toEqual([["Redes Sociais com Segurança", "Concluído"]]);
    });

    it("lists the completed courses first, in the order of the API, then the ones in progress as Cursando", async () => {
      await renderPage();

      expect(rowsOf("Histórico de cursos")).toEqual([
        ["Redes Sociais com Segurança", "Concluído"],
        ["Informática Básica", "Cursando"],
        ["Smartphones no dia a dia", "Cursando"],
      ]);
    });

    it("shows a course that was completed and is being taken again once, as Concluído", async () => {
      await renderPage({
        enrollments: buildStudentEnrollments([
          buildStudentEnrollment({
            id: "01952ef7-0000-7000-8000-0000000001a4",
            class: {
              id: "01952ef7-0000-7000-8000-0000000001b4",
              code: "INFO-B",
              name: "Informática Básica — B",
              edition: { id: "01952ef7-0000-7000-8000-0000000001d3", name: "2026.2" },
            },
            enrolledAt: "2026-08-03T13:00:00.000Z",
            statusChangedAt: "2026-08-03",
          }),
          {
            ...ENROLLMENT_INFO_A,
            status: EnrollmentStatus.completed,
            statusChangedAt: "2026-06-30",
          },
        ]),
      });

      expect(rowsOf("Histórico de cursos")).toEqual([["Informática Básica", "Concluído"]]);
      expect(rowsOf("Matrículas").map((row) => row[3])).toEqual(["Ativa", "Concluída"]);
      expect(tags(header())).toContain("1 turma ativa");
    });

    it("leaves out a course that only has a dropped enrollment", async () => {
      await renderPage({
        enrollments: buildStudentEnrollments([
          ENROLLMENT_INFO_A,
          { ...ENROLLMENT_SMART_B, status: EnrollmentStatus.dropped },
        ]),
      });

      expect(rowsOf("Histórico de cursos")).toEqual([["Informática Básica", "Cursando"]]);
    });

    it("says Nenhum curso ainda. for a student with no enrollment", async () => {
      await renderPage({ enrollments: buildStudentEnrollments([]) });

      expect(columnsOf("Histórico de cursos")).toEqual(["Curso", "Situação"]);
      expect(rowsOf("Histórico de cursos")).toEqual([["Nenhum curso ainda."]]);
    });

    it("has only Curso and Situação, with no level column", async () => {
      await renderPage();

      expect(columnsOf("Histórico de cursos")).toEqual(["Curso", "Situação"]);
      expect(screen.queryByRole("columnheader", { name: /nível/i })).not.toBeInTheDocument();
      expect(screen.queryByText(/nível/i)).not.toBeInTheDocument();
    });
  });

  describe("the actions area", () => {
    it.each([
      ["coordinator", Role.coordinator],
      ["director", Role.director],
    ])(
      "gives the %s Matricular em turma, to the enrollment screen with the student",
      async (_label, role) => {
        const user = userEvent.setup();
        const { router } = await renderPage({ role });

        await user.click(screen.getByRole("button", { name: "Matricular em turma" }));

        expect(router.state.location.pathname).toBe("/enrollments");
        expect(router.state.location.search).toBe(`?studentId=${buildStudentDetail().id}`);
      },
    );

    it("disables Editar dados and Matricular em turma and offers Reativar aluno for an archived student", async () => {
      await renderPage({ student: buildStudentDetail({ archivedAt: "2026-10-10T13:00:00.000Z" }) });

      expect(screen.getByRole("button", { name: "Matricular em turma" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Editar dados" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Reativar aluno" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Arquivar aluno" })).not.toBeInTheDocument();
    });

    it("gives the coordinator Editar dados and Arquivar aluno", async () => {
      await renderPage({ role: Role.coordinator });

      expect(screen.getByRole("button", { name: "Editar dados" })).toBeEnabled();
      expect(screen.getByRole("button", { name: "Arquivar aluno" })).toBeInTheDocument();
    });

    it("gives the director Editar dados, but not Arquivar aluno", async () => {
      await renderPage({ role: Role.director });

      expect(screen.getByRole("button", { name: "Editar dados" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Arquivar aluno" })).not.toBeInTheDocument();
    });

    it("has none of the actions for a member", async () => {
      await renderPage({ role: Role.member });

      for (const name of [
        "Editar dados",
        "Arquivar aluno",
        "Reativar aluno",
        "Matricular em turma",
      ]) {
        expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
      }
    });
  });

  describe("an archived student", () => {
    const archived = {
      archivedAt: "2026-10-10T13:00:00.000Z",
      archiveReason: "Mudou de cidade",
    };

    it("shows Arquivada in the tags, no Ativa, and a notice with the date and the reason", async () => {
      await renderPage({
        student: buildStudentDetail(archived),
        enrollments: buildStudentEnrollments([ENROLLMENT_REDES_C]),
      });

      expect(tags(header())).toEqual(["Arquivada", "67 anos", "Acessibilidade: visual"]);
      expect(screen.getByText("Cadastro arquivado em 10/10/2026.")).toBeInTheDocument();
      expect(screen.getByText("Motivo: Mudou de cidade")).toBeInTheDocument();
    });

    it("shows the notice without a reason when nobody wrote one", async () => {
      await renderPage({ student: buildStudentDetail({ ...archived, archiveReason: null }) });

      expect(screen.getByText("Cadastro arquivado em 10/10/2026.")).toBeInTheDocument();
      expect(screen.queryByText(/Motivo/)).not.toBeInTheDocument();
    });

    it("does not show a reason that is only spaces", async () => {
      await renderPage({ student: buildStudentDetail({ ...archived, archiveReason: "   " }) });

      expect(screen.getByText("Cadastro arquivado em 10/10/2026.")).toBeInTheDocument();
      expect(screen.queryByText(/Motivo/)).not.toBeInTheDocument();
    });

    it("keeps the whole registration readable", async () => {
      await renderPage({ student: buildStudentDetail(archived) });

      expect(valueOf(card("Dados pessoais"), "Telefone")).toHaveTextContent("(11) 98765-4321");
      expect(cellsOf(within(accessibilityTable()).getAllByRole("row")[1])[2]).toHaveTextContent(
        "Lupa e fonte ampliada",
      );
      expect(valueOf(card("Registro"), "Última atualização")).toHaveTextContent("20/10/2026");
    });

    it("is not announced as an alert: it is born with the page", async () => {
      await renderPage({ student: buildStudentDetail(archived) });

      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("shows no notice for an active student", async () => {
      await renderPage();

      expect(screen.queryByText(/Cadastro arquivado/)).not.toBeInTheDocument();
      expect(tags(header())).toContain("Ativa");
    });
  });

  describe("errors", () => {
    it("shows a page of not found, with no way back, for an unknown student", async () => {
      server.use(meHandler(), getStudentHandler({ error: STUDENT_NOT_FOUND_ERROR }));
      await renderRoutes(peopleRoutes, { route: STUDENT_ROUTE });

      expect(
        await screen.findByRole("heading", { level: 2, name: "Aluno não encontrado" }),
      ).toBeInTheDocument();
      expect(screen.getByText("Este aluno não existe ou foi removido.")).toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Dados pessoais" })).not.toBeInTheDocument();
      expect(screen.queryByRole("link")).not.toBeInTheDocument();
      expect(screen.queryByRole("button")).not.toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("does not take a 404 that did not come from the API for a student that does not exist", async () => {
      server.use(
        meHandler(),
        getStudentHandler({ error: { statusCode: 404, error: "Not Found" } }),
      );
      await renderRoutes(peopleRoutes, { route: STUDENT_ROUTE });

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Não foi possível carregar o aluno. Tente novamente.",
      );
      expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeInTheDocument();
      expect(
        screen.queryByRole("heading", { name: "Aluno não encontrado" }),
      ).not.toBeInTheDocument();
    });

    it("shows not found at once for an id that is not a UUID, with no request", async () => {
      const onGet = vi.fn();
      const requests = trackRequests();
      server.use(meHandler(), getStudentHandler({ onCall: onGet }));

      try {
        await renderRoutes(peopleRoutes, { route: "/students/abc" });

        expect(
          await screen.findByRole("heading", { name: "Aluno não encontrado" }),
        ).toBeInTheDocument();
        expect(screen.queryByRole("status")).not.toBeInTheDocument();
        expect(onGet).not.toHaveBeenCalled();
        expect(requests.withoutSession()).toEqual([]);
      } finally {
        requests.stop();
      }
    });

    it("shows an error with a retry that loads the student", async () => {
      const user = userEvent.setup();
      server.use(
        meHandler(),
        getStudentHandler({ error: { statusCode: 500, error: "INTERNAL_SERVER_ERROR" } }),
        listStudentEnrollmentsHandler(),
      );
      await renderRoutes(peopleRoutes, { route: STUDENT_ROUTE });

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Não foi possível carregar o aluno. Tente novamente.",
      );
      expect(screen.queryByRole("heading", { name: "Dados pessoais" })).not.toBeInTheDocument();

      server.use(getStudentHandler());
      await user.click(screen.getByRole("button", { name: "Tentar de novo" }));

      expect(await screen.findByRole("heading", { name: STUDENT_NAME })).toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
  });

  describe("health data (LGPD)", () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it("writes nothing about the student to the console", async () => {
      const spies = (["debug", "error", "info", "log", "warn"] as const).map((method) =>
        vi.spyOn(console, method).mockImplementation(() => undefined),
      );

      // The whole page, and then the paths that only an archived student without an author takes.
      const first = await renderPage();
      first.unmount();
      await renderPage({
        student: buildStudentDetail({ createdBy: null, archivedAt: "2026-10-10T13:00:00.000Z" }),
      });

      const written = spies
        .flatMap((spy) => spy.mock.calls)
        .flat()
        .map(String)
        .join("\n");
      for (const secret of [
        "Maria",
        "Santos",
        "visual",
        "Visual",
        "Lupa",
        "letra grande",
        "87654321",
        "maria.santos",
      ]) {
        expect(written).not.toContain(secret);
      }
    });

    it("drops the cached student when the page unmounts", async () => {
      const { unmount, queryClient } = await renderPage();
      expect(queryClient.getQueryState(getGetStudentQueryKey(STUDENT_ID))).toBeDefined();

      unmount();

      await waitFor(() =>
        expect(queryClient.getQueryState(getGetStudentQueryKey(STUDENT_ID))).toBeUndefined(),
      );
    });
  });

  describe("accessibility of the page", () => {
    it("has no h1 of its own: the title is on the topbar", async () => {
      await renderPage();

      expect(screen.queryByRole("heading", { level: 1 })).not.toBeInTheDocument();
    });

    it("has one h2 per card, the header first, in the order of the Figma", async () => {
      await renderPage();

      expect(
        screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent),
      ).toEqual([
        STUDENT_NAME,
        "Dados pessoais",
        ACCESSIBILITY_TITLE,
        "Matrículas",
        "Resumo",
        "Histórico de cursos",
        "Registro",
      ]);
    });

    it("has the three tables of the Figma, each named by its caption", async () => {
      await renderPage();

      expect(screen.getAllByRole("table")).toEqual([
        accessibilityTable(),
        screen.getByRole("table", { name: "Matrículas" }),
        screen.getByRole("table", { name: "Histórico de cursos" }),
      ]);
    });

    it("names the table by its caption and gives every label a value", async () => {
      await renderPage();

      expect(accessibilityTable()).toHaveAccessibleName(ACCESSIBILITY_TITLE);
      for (const title of ["Dados pessoais", "Resumo", "Registro"]) {
        const terms = within(card(title)).getAllByText(/.+/, { selector: "dt" });
        for (const term of terms) {
          expect(term.nextElementSibling?.tagName, term.textContent ?? "").toBe("DD");
        }
      }
    });

    it("has no h1, no table and no heading of its own while it loads", async () => {
      const deferred = createDeferred();
      server.use(
        meHandler(),
        getStudentHandler({ delay: deferred.promise }),
        listStudentEnrollmentsHandler(),
      );
      await renderRoutes(peopleRoutes, { route: STUDENT_ROUTE });

      expect(await screen.findByText("Carregando o aluno…")).toBeInTheDocument();
      expect(screen.queryAllByRole("heading")).toHaveLength(0);
      expect(screen.queryByRole("table")).not.toBeInTheDocument();

      deferred.resolve();
      await screen.findByRole("heading", { name: STUDENT_NAME });
    });
  });
});
