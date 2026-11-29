import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  AssignmentRole,
  AssignmentSource,
  AssignmentStatus,
  LessonStatus,
  type LessonAssignmentResponseDto,
  type LessonResponseDto,
} from "@api/generated/model";
import {
  buildMembers as buildMemberAttendance,
  buildSigned,
  buildStudents,
} from "@modules/attendance/__tests__/handlers";
import { createClassesRoutes } from "@modules/classes";
import {
  buildClassDetail,
  getClassHandler,
  getCourseHandler,
  listCourseClassesHandler,
} from "@modules/classes/__tests__/handlers";
import { createLessonsRoutes } from "@modules/lessons";
import {
  buildLesson,
  buildLessonAssignmentRow,
  buildLessonListItem,
  buildLessonsPage,
  buildMeUser,
  CLASS_ID,
  getLessonHandler,
  LESSON_ID,
  listLessonAssignmentsHandler,
  listLessonsHandler,
} from "@modules/lessons/__tests__/handlers";
import {
  renderRoutes,
  server,
  setupLessonsTestServer,
} from "@modules/lessons/__tests__/test-utils";
import { Role } from "@shared/lib/role";

import { classesRouteSlots } from "../classes-slots";
import { lessonsRouteSlots } from "../lessons-slots";

setupLessonsTestServer();

const routes = [
  ...createClassesRoutes(classesRouteSlots),
  ...createLessonsRoutes(lessonsRouteSlots),
];
const LESSON_ROUTE = `/lessons/${LESSON_ID}`;
const LESSON_TITLE = "Teclado, mouse e janelas";
const TEACHER = { id: "01952ef7-0000-7000-8000-0000000000b9", name: "Beatriz Nunes" };
const MONITOR = { id: "01952ef7-0000-7000-8000-0000000000b2", name: "Diego Almeida" };
const CANDIDATE = { id: "01952ef7-0000-7000-8000-0000000000b3", name: "Rafael Souza" };

/**
 * The staff of the lesson as the back keeps it: Beatriz Nunes confirmed as the teacher, Diego Almeida
 * confirmed as a monitor, and Rafael Souza, who applied to teach and waits for an answer.
 */
const ASSIGNMENTS: LessonAssignmentResponseDto[] = [
  buildLessonAssignmentRow({ person: TEACHER }),
  buildLessonAssignmentRow({
    id: "01952ef7-0000-7000-8000-0000000000a2",
    person: MONITOR,
    role: AssignmentRole.monitor,
  }),
  buildLessonAssignmentRow({
    id: "01952ef7-0000-7000-8000-0000000000a3",
    person: CANDIDATE,
    status: AssignmentStatus.pending,
    source: AssignmentSource.application,
    reviewedById: null,
    reviewedAt: null,
  }),
];

/** The same lesson read by `GET /lessons/:id`: the coverage counts only the confirmed ones. */
function lessonWithStaff(overrides: Partial<LessonResponseDto> = {}): LessonResponseDto {
  return buildLesson({
    status: LessonStatus.done,
    expectedMonitors: 2,
    coverage: { teacher: { confirmed: 1, expected: 1 }, monitors: { confirmed: 1, expected: 2 } },
    belowExpectedMonitors: true,
    attendance: { pending: true, students: { signed: 1, total: 7 } },
    ...overrides,
  });
}

/** The roll call of the lesson: one student of seven signed, the two confirmed members not yet. */
function attendanceHandlers() {
  const students = buildStudents();
  students[0].attendance = buildSigned({ status: "present", lessonId: LESSON_ID });
  return [
    http.get("*/lessons/:id/attendance/students", () => HttpResponse.json(students)),
    http.get("*/lessons/:id/attendance/members", () => HttpResponse.json(buildMemberAttendance())),
  ];
}

/** The requests of the screen, besides the session. */
const requests: string[] = [];
beforeEach(() => {
  server.events.on("request:start", ({ request }) => {
    const { pathname } = new URL(request.url);
    if (!pathname.endsWith("/auth/me")) requests.push(`${request.method} ${pathname}`);
  });
  server.use(
    getLessonHandler({ response: lessonWithStaff() }),
    listLessonAssignmentsHandler({ response: ASSIGNMENTS }),
    getClassHandler({ response: buildClassDetail() }),
    ...attendanceHandlers(),
  );
});
afterEach(() => {
  server.events.removeAllListeners("request:start");
  requests.length = 0;
});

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

async function renderLesson() {
  const view = await renderRoutes(routes, { route: LESSON_ROUTE, user: buildMeUser(Role.member) });
  await screen.findByRole("heading", { level: 2, name: LESSON_TITLE });
  // The cards of other modules come with their own requests: wait until they are drawn with data.
  await screen.findByText("Monitores", { selector: "dt" });
  await screen.findByText("Chamada dos alunos", { selector: "dt" });
  return view;
}

describe("the slots of the screen of a lesson, filled by the app", () => {
  it("shows the confirmed teacher in Professor(a) of Dados da aula", async () => {
    await renderLesson();

    const teacher = valueOf(card("Dados da aula"), "Professor(a)");
    expect(await within(teacher).findByText("Beatriz Nunes")).toBeInTheDocument();
    expect(teacher).toHaveTextContent(/^Beatriz Nunes$/);
  });

  it("does not take a teacher who only applied for the teacher of the lesson", async () => {
    server.use(
      getLessonHandler({
        response: lessonWithStaff({
          coverage: {
            teacher: { confirmed: 0, expected: 1 },
            monitors: { confirmed: 1, expected: 2 },
          },
        }),
      }),
      listLessonAssignmentsHandler({ response: ASSIGNMENTS.slice(1) }),
    );
    await renderLesson();

    for (const scope of [card("Dados da aula"), card("Cobertura da aula")]) {
      const teacher = valueOf(scope, "Professor(a)");
      expect(within(teacher).getByText("—")).toHaveAttribute("aria-hidden", "true");
      expect(within(teacher).getByText("Não informado")).toHaveClass("sr-only");
    }
    expect(screen.queryByText(CANDIDATE.name)).not.toBeInTheDocument();
  });

  it("the lesson opened from Aulas da turma shows the teacher the class shows, and the monitors of the lesson", async () => {
    server.use(
      getCourseHandler(),
      listCourseClassesHandler(),
      listLessonsHandler({
        response: buildLessonsPage([
          buildLessonListItem({
            status: LessonStatus.done,
            teacher: TEACHER,
            belowExpectedMonitors: true,
          }),
        ]),
      }),
    );
    const user = userEvent.setup();
    await renderRoutes(routes, { route: `/classes/${CLASS_ID}`, user: buildMeUser(Role.member) });

    await screen.findByRole("heading", { name: "Aulas da turma" });
    const link = await within(card("Aulas da turma")).findByRole("link", { name: LESSON_TITLE });
    const row = link.closest("tr");
    if (!(row instanceof HTMLElement)) throw new Error("No row of the lesson");
    expect(within(row).getByText(TEACHER.name)).toBeInTheDocument();

    await user.click(link);
    await screen.findByRole("heading", { level: 2, name: LESSON_TITLE });

    const coverage = card("Cobertura da aula");
    expect(await within(valueOf(coverage, "Professor(a)")).findByText(TEACHER.name)).toBeVisible();
    expect(valueOf(coverage, "Monitores")).toHaveTextContent(/^1 de 2Abaixo do esperado$/);
    expect(await within(valueOf(coverage, "Alunos")).findByText("12")).toBeInTheDocument();
    expect(valueOf(coverage, "Candidaturas")).toHaveTextContent(/^1$/);
    expect(
      await within(valueOf(card("Dados da aula"), "Professor(a)")).findByText(TEACHER.name),
    ).toBeInTheDocument();
  });

  it("no card of the lesson says Em breve: Registro and Cobertura da aula have their data", async () => {
    await renderLesson();

    expect(screen.queryByText("Em breve")).not.toBeInTheDocument();
    const record = card("Registro");
    expect(valueOf(record, "Chamada dos alunos")).toHaveTextContent(/^Pendente1 de 7 alunos$/);
    expect(valueOf(record, "Presença dos membros")).toHaveTextContent(/^Em aberto0 de 2 membros$/);
    expect(valueOf(card("Cobertura da aula"), "Monitores")).toHaveTextContent(/^1 de 2/);
  });

  it("asks once for the assignments and once for each list of the roll call, for all the cards", async () => {
    await renderLesson();
    await within(valueOf(card("Dados da aula"), "Professor(a)")).findByText(TEACHER.name);
    await within(valueOf(card("Cobertura da aula"), "Alunos")).findByText("12");

    const timesAsked = (path: string) => requests.filter((request) => request === `GET ${path}`);
    // Professor(a) and Cobertura da aula read one list of assignments; Chamada and Registro read the
    // same two lists of the roll call.
    expect(timesAsked(`/lessons/${LESSON_ID}/assignments`)).toHaveLength(1);
    expect(timesAsked(`/lessons/${LESSON_ID}/attendance/students`)).toHaveLength(1);
    expect(timesAsked(`/lessons/${LESSON_ID}/attendance/members`)).toHaveLength(1);
    // Nothing else besides the lesson and its class. (`getLesson` may be read again here, when the
    // card of the coverage mounts: the client of the tests has no `staleTime`, the one of the app
    // keeps it fresh for 30 s.)
    expect([...new Set(requests)].sort()).toEqual(
      [
        `GET /classes/${CLASS_ID}`,
        `GET /lessons/${LESSON_ID}`,
        `GET /lessons/${LESSON_ID}/assignments`,
        `GET /lessons/${LESSON_ID}/attendance/members`,
        `GET /lessons/${LESSON_ID}/attendance/students`,
      ].sort(),
    );
  });
});
