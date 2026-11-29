import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";

import {
  LessonStatus,
  type LessonResponseDto,
  type MemberAttendanceResponseDto,
  type StudentRollCallItemResponseDto,
} from "@api/generated/model";

import { LessonAttendanceCard } from "../components/LessonAttendanceCard";
import { LessonRecordCard } from "../components/LessonRecordCard";
import {
  attendanceApi,
  buildLesson,
  buildMembers,
  buildSigned,
  buildStudents,
  LESSON_ID,
  STUDENT_NAMES,
  USER_ID,
} from "./handlers";
import { renderWithProviders, server, setupAttendanceTestServer } from "./test-utils";

setupAttendanceTestServer();

const TITLE = "Registro";
const STUDENTS_PATH = `/lessons/${LESSON_ID}/attendance/students`;
const MEMBERS_PATH = `/lessons/${LESSON_ID}/attendance/members`;

/** The paths the card asked for, besides the session. */
const requests: string[] = [];
server.events.on("request:start", ({ request }) => {
  const path = new URL(request.url).pathname;
  if (!path.endsWith("/auth/me")) requests.push(`${request.method} ${path}`);
});
afterEach(() => {
  requests.length = 0;
});

/** The card (the root with `data-slot="card"`) whose `<h2>` is "Registro". */
function card(): HTMLElement {
  const root = screen.getByRole("heading", { name: TITLE }).closest("[data-slot='card']");
  if (!(root instanceof HTMLElement)) throw new Error(`No card titled "${TITLE}"`);
  return root;
}

/** The value (`<dd>`) of the field `label` (`<dt>`) of the card. */
function valueOf(label: string): HTMLElement {
  const value = within(card()).getByText(label, { selector: "dt" }).nextElementSibling;
  if (!(value instanceof HTMLElement)) throw new Error(`No value for "${label}"`);
  return value;
}

/** A value with nothing in it: a dash for who sees and "Não informado" for who hears. */
function expectDash(value: HTMLElement) {
  expect(within(value).getByText("—")).toHaveAttribute("aria-hidden", "true");
  expect(within(value).getByText("Não informado")).toHaveClass("sr-only");
}

function signedMember(
  member: MemberAttendanceResponseDto,
  overrides: Partial<MemberAttendanceResponseDto> = {},
): MemberAttendanceResponseDto {
  return {
    ...member,
    status: "present",
    confirmedBy: { id: USER_ID, name: "Ana Coordenadora" },
    confirmedAt: "2026-03-10T14:20:00.000Z",
    ...overrides,
  };
}

/** Every student of the fixtures signed: Maria and João absent (João justified), the rest present. */
function everyStudentSigned(): StudentRollCallItemResponseDto[] {
  return buildStudents().map((item, index) => ({
    ...item,
    attendance: buildSigned({
      id: `attendance-${index}`,
      enrollmentId: item.enrollment.id,
      status: index < 2 ? "absent" : "present",
      justified: index === 1,
    }),
  }));
}

async function renderCard({
  lesson = buildLesson(),
  students,
  members,
}: {
  lesson?: LessonResponseDto;
  students?: StudentRollCallItemResponseDto[];
  members?: MemberAttendanceResponseDto[];
} = {}) {
  server.use(...attendanceApi({ students, members }).handlers);
  const view = await renderWithProviders(<LessonRecordCard lesson={lesson} />);
  await screen.findByText("Chamada dos alunos", { selector: "dt" });
  return view;
}

describe("LessonRecordCard", () => {
  it("shows a roll call the API says is late as Pendente, with the counts", async () => {
    const students = buildStudents();
    students[0].attendance = buildSigned({ status: "present" });
    await renderCard({
      lesson: buildLesson({ attendance: { pending: true, students: { signed: 1, total: 7 } } }),
      students,
    });

    expect(valueOf("Chamada dos alunos")).toHaveTextContent(/^Pendente1 de 7 alunos$/);
    expect(within(valueOf("Chamada dos alunos")).getByText("Pendente")).toHaveClass(
      "bg-tedi-warning",
    );
    // pt-BR reads zero as singular (CLDR), as the rest of the module does.
    expect(valueOf("Alunos")).toHaveTextContent(/^1 presente · 0 ausente$/);
    expect(valueOf("Presença dos membros")).toHaveTextContent(/^Em aberto0 de 2 membros$/);
    expect(valueOf("Membros")).toHaveTextContent(/^0 presente · 0 ausente$/);
  });

  it("shows Em aberto while the roll call is not late (the lesson has not ended)", async () => {
    await renderCard({
      lesson: buildLesson({ attendance: { pending: false, students: { signed: 0, total: 7 } } }),
    });

    expect(valueOf("Chamada dos alunos")).toHaveTextContent(/^Em aberto0 de 7 alunos$/);
  });

  it("shows Concluída when everybody is signed, with the absent, the justified and the members", async () => {
    const [teacher, monitor] = buildMembers();
    await renderCard({
      students: everyStudentSigned(),
      members: [signedMember(teacher), signedMember(monitor, { status: "absent" })],
    });

    expect(valueOf("Chamada dos alunos")).toHaveTextContent(/^Concluída7 de 7 alunos$/);
    expect(within(valueOf("Chamada dos alunos")).getByText("Concluída")).toHaveClass(
      "bg-tedi-badge-success",
    );
    expect(valueOf("Alunos")).toHaveTextContent(/^5 presentes · 2 ausentes · 1 justificada$/);
    expect(valueOf("Presença dos membros")).toHaveTextContent(/^Concluída2 de 2 membros$/);
    expect(valueOf("Membros")).toHaveTextContent(/^1 presente · 1 ausente$/);
  });

  it("says when there is no student in the roll call and no confirmed assignment", async () => {
    await renderCard({ students: [], members: [] });

    expect(valueOf("Chamada dos alunos")).toHaveTextContent(/^Nenhum aluno na chamada$/);
    expect(valueOf("Presença dos membros")).toHaveTextContent(/^Nenhuma alocação confirmada$/);
    expectDash(valueOf("Alunos"));
    expectDash(valueOf("Membros"));
    expect(valueOf("Correções")).toHaveTextContent(/^0$/);
    expectDash(valueOf("Último registro"));
    expect(within(card()).queryByText("Em breve")).not.toBeInTheDocument();
  });

  it("counts the corrections and names the last one who wrote, with the day when it was not the lesson's", async () => {
    const students = everyStudentSigned();
    students[0].attendance = buildSigned({
      status: "present",
      corrections: [
        {
          id: "correction-0",
          fromStatus: "absent",
          toStatus: "present",
          reason: null,
          correctedBy: { id: USER_ID, name: "Ana Coordenadora" },
          correctedAt: "2026-03-11T13:00:00.000Z",
        },
      ],
    });
    const [teacher, monitor] = buildMembers();
    await renderCard({
      students,
      members: [
        signedMember(teacher, {
          corrections: [
            {
              id: "correction-1",
              fromStatus: "absent",
              toStatus: "present",
              reason: null,
              correctedBy: { id: USER_ID, name: "Ana Coordenadora" },
              correctedAt: "2026-03-10T14:20:00.000Z",
            },
          ],
        }),
        monitor,
      ],
    });

    expect(valueOf("Correções")).toHaveTextContent(/^2$/);
    expect(valueOf("Último registro")).toHaveTextContent(
      /^Ana Coordenadora · 11\/03\/2026, 10:00$/,
    );
  });

  it("names the last signature by its time alone on the day of the lesson", async () => {
    const students = buildStudents();
    students[0].attendance = buildSigned();
    await renderCard({ students });

    expect(valueOf("Último registro")).toHaveTextContent(/^Beatriz Nunes · 11:05$/);
  });

  it("says Pessoa removida when who signed last was removed", async () => {
    const students = buildStudents();
    students[0].attendance = buildSigned({ signedBy: null });
    await renderCard({ students });

    expect(valueOf("Último registro")).toHaveTextContent(/^Pessoa removida · 11:05$/);
  });

  it("asks for the two lists of the roll call, nothing else", async () => {
    await renderCard();

    expect([...requests].sort()).toEqual([`GET ${MEMBERS_PATH}`, `GET ${STUDENTS_PATH}`]);
  });

  describe("a lesson with nothing to record", () => {
    it("says a cancelled lesson takes no more records, and asks for nothing", async () => {
      await renderWithProviders(
        <LessonRecordCard lesson={buildLesson({ status: LessonStatus.cancelled })} />,
      );

      expect(
        within(card()).getByText(
          "A aula foi cancelada: a chamada e a presença não recebem mais registros.",
        ),
      ).toBeInTheDocument();
      expect(within(card()).queryByRole("term")).not.toBeInTheDocument();
      expect(requests).toEqual([]);
    });

    it("says the record starts on the day of the lesson, and asks for nothing", async () => {
      await renderWithProviders(
        <LessonRecordCard
          lesson={buildLesson({ date: "2099-01-05", status: LessonStatus.planned })}
        />,
      );

      expect(
        within(card()).getByText(
          "A chamada e a presença dos membros são registradas a partir do dia da aula.",
        ),
      ).toBeInTheDocument();
      expect(within(card()).queryByRole("term")).not.toBeInTheDocument();
      expect(requests).toEqual([]);
    });
  });

  describe("loading and failing", () => {
    it("shows a loading status while the lists are on their way", async () => {
      let release!: () => void;
      const delay = new Promise<void>((resolve) => {
        release = resolve;
      });
      server.use(
        http.get("*/lessons/:id/attendance/students", async () => {
          await delay;
          return HttpResponse.json(buildStudents());
        }),
        http.get("*/lessons/:id/attendance/members", () => HttpResponse.json(buildMembers())),
      );
      await renderWithProviders(<LessonRecordCard lesson={buildLesson()} />);

      expect(within(card()).getByRole("status")).toHaveTextContent("Carregando o registro…");

      release();
      expect(await screen.findByText("Chamada dos alunos", { selector: "dt" })).toBeInTheDocument();
      expect(within(card()).queryByRole("status")).not.toBeInTheDocument();
    });

    it("shows its own error with Tentar de novo, which asks again only for the list that failed", async () => {
      let membersFail = true;
      server.use(
        http.get("*/lessons/:id/attendance/students", () => HttpResponse.json(buildStudents())),
        http.get("*/lessons/:id/attendance/members", () =>
          membersFail
            ? HttpResponse.json(
                { statusCode: 500, error: "INTERNAL", message: "x" },
                { status: 500 },
              )
            : HttpResponse.json(buildMembers()),
        ),
      );
      await renderWithProviders(<LessonRecordCard lesson={buildLesson()} />);

      expect(
        await within(card()).findByText("Não foi possível carregar o registro."),
      ).toBeInTheDocument();
      requests.length = 0;
      membersFail = false;
      await userEvent.setup().click(within(card()).getByRole("button", { name: "Tentar de novo" }));

      expect(await screen.findByText("Chamada dos alunos", { selector: "dt" })).toBeInTheDocument();
      expect(requests).toEqual([`GET ${MEMBERS_PATH}`]);
    });
  });

  it("changes with the card Chamada: signing a student there updates the record, with no reload", async () => {
    server.use(...attendanceApi().handlers);
    await renderWithProviders(
      <>
        <LessonAttendanceCard lesson={buildLesson()} />
        <LessonRecordCard lesson={buildLesson()} />
      </>,
    );
    await screen.findByText("Chamada dos alunos", { selector: "dt" });
    expect(valueOf("Chamada dos alunos")).toHaveTextContent(/0 de 7 alunos$/);

    const user = userEvent.setup();
    await user.click(screen.getByRole("checkbox", { name: `Selecionar ${STUDENT_NAMES[0]}` }));
    await user.click(screen.getByRole("button", { name: "Assinar presença (1)" }));

    await waitFor(() => expect(valueOf("Chamada dos alunos")).toHaveTextContent(/1 de 7 alunos$/));
    expect(valueOf("Último registro")).toHaveTextContent(/^Beatriz Nunes · 11:05$/);
  });
});
