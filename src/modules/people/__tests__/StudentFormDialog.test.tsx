import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AccessibilityNeed } from "@api/generated/model";
import {
  renderWithProviders,
  server,
  setupAuthTestServer,
} from "@modules/auth/__tests__/test-utils";

import { StudentFormDialog } from "../components/StudentFormDialog";
// Registers the "people" namespace.
import "../index";
import {
  buildStudentDetail,
  createStudentHandler,
  getStudentHandler,
  STUDENT_ID,
  updateStudentHandler,
} from "./handlers";

setupAuthTestServer();

type User = ReturnType<typeof userEvent.setup>;

afterEach(() => {
  vi.restoreAllMocks();
});

const nameField = () => screen.getByRole("textbox", { name: /Nome completo/ });
const phoneField = () => screen.getByRole("textbox", { name: /^Telefone$/ });
const emailField = () => screen.getByRole("textbox", { name: /E-mail/ });
const birthDateGroup = () => screen.getByRole("group", { name: /Data de nascimento/ });
const accessibilityTrigger = () =>
  screen.getByRole("button", { name: /Necessidades de acessibilidade/ });
const educationTrigger = () => screen.getByRole("button", { name: /Escolaridade/ });

const EDUCATION_LEVELS = [
  "Fundamental incompleto",
  "Fundamental completo",
  "Médio incompleto",
  "Médio completo",
  "Superior incompleto",
  "Superior completo",
];

/** Opens the list of a select, picks each option and closes it. */
async function choose(user: User, trigger: HTMLElement, ...options: string[]) {
  await user.click(trigger);
  for (const option of options) {
    await user.click(await screen.findByRole("option", { name: option }));
  }
  await user.keyboard("{Escape}");
}

async function typeBirthDate(user: User, digits: string) {
  await user.click(within(birthDateGroup()).getAllByRole("spinbutton")[0]);
  await user.keyboard(digits);
}

function mockMobile() {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query) =>
      ({
        matches: query.includes("max-width"),
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
}

async function renderCreate() {
  const onClose = vi.fn();
  const view = await renderWithProviders(<StudentFormDialog mode="create" onClose={onClose} />);
  await screen.findByRole("dialog", { name: "Novo aluno" });
  return { ...view, onClose };
}

describe("StudentFormDialog", () => {
  describe("Novo aluno", () => {
    it("does not send without the name and the birth date, and shows the error on each field", async () => {
      const user = userEvent.setup();
      const onCall = vi.fn();
      server.use(createStudentHandler({ onCall }));
      await renderCreate();

      await user.click(screen.getByRole("button", { name: "Salvar aluno" }));

      expect(await screen.findByText("Informe o nome completo.")).toBeInTheDocument();
      expect(screen.getByText("Informe a data de nascimento.")).toBeInTheDocument();
      expect(nameField()).toHaveFocus();
      expect(onCall).not.toHaveBeenCalled();
    });

    it("marks the name and the birth date as required, with no asterisk of its own: a required field draws its own", async () => {
      await renderCreate();

      expect(nameField()).toBeRequired();
      expect(screen.getByRole("dialog").textContent).not.toContain("*");
    });

    it("shows the age beside the birth date", async () => {
      const user = userEvent.setup();
      await renderCreate();

      await typeBirthDate(user, "14031959");

      expect(await screen.findByText(/\d+ anos/)).toBeInTheDocument();
    });

    it("masks the phone and sends it in digits, the empty fields as null, and closes with the toast", async () => {
      const user = userEvent.setup();
      const onCall = vi.fn();
      server.use(createStudentHandler({ onCall }));
      const { onClose } = await renderCreate();

      await user.type(nameField(), "  Maria da Silva Santos ");
      await typeBirthDate(user, "14031959");
      await user.type(phoneField(), "11988881234");
      expect(phoneField()).toHaveValue("(11) 98888-1234");
      await user.click(screen.getByRole("button", { name: "Salvar aluno" }));

      await waitFor(() => expect(onClose).toHaveBeenCalled());
      expect(onCall).toHaveBeenCalledWith({
        body: {
          name: "Maria da Silva Santos",
          birthDate: "1959-03-14",
          phone: "11988881234",
          email: null,
          education: null,
          hasSmartphone: null,
          hasComputer: null,
          howFoundUs: null,
          emergencyContactName: null,
          emergencyContactPhone: null,
          accessibilityNeeds: [],
          supportResource: null,
          classNeeds: null,
        },
      });
      expect(await screen.findByText("Aluno cadastrado")).toBeInTheDocument();
    });

    it("offers Escolaridade as a select with the closed list of levels, and sends the level chosen", async () => {
      const user = userEvent.setup();
      const onCall = vi.fn();
      server.use(createStudentHandler({ onCall }));
      const { onClose } = await renderCreate();

      expect(screen.queryByRole("textbox", { name: /Escolaridade/ })).not.toBeInTheDocument();
      await user.click(educationTrigger());
      expect((await screen.findAllByRole("option")).map((option) => option.textContent)).toEqual([
        "Não informado",
        ...EDUCATION_LEVELS,
      ]);
      await user.click(screen.getByRole("option", { name: "Médio completo" }));

      await user.type(nameField(), "Maria");
      await typeBirthDate(user, "14031959");
      await user.click(screen.getByRole("button", { name: "Salvar aluno" }));

      await waitFor(() => expect(onClose).toHaveBeenCalled());
      expect(onCall.mock.lastCall?.[0].body.education).toBe("Médio completo");
    });

    it("shows a 400 of Escolaridade on its field", async () => {
      const user = userEvent.setup();
      server.use(
        createStudentHandler({
          error: {
            statusCode: 400,
            error: "VALIDATION_FAILED",
            details: [{ field: "education", message: "education must be shorter" }],
          },
        }),
      );
      const { onClose } = await renderCreate();

      await choose(user, educationTrigger(), "Médio completo");
      await user.type(nameField(), "Maria");
      await typeBirthDate(user, "14031959");
      await user.click(screen.getByRole("button", { name: "Salvar aluno" }));

      await waitFor(() =>
        expect(educationTrigger()).toHaveAccessibleDescription("Confira este campo."),
      );
      expect(onClose).not.toHaveBeenCalled();
    });

    it("takes more than one accessibility need and sends them in the order of the contract", async () => {
      const user = userEvent.setup();
      const onCall = vi.fn();
      server.use(createStudentHandler({ onCall }));
      const { onClose } = await renderCreate();

      expect(accessibilityTrigger()).toHaveTextContent("Nenhuma");
      expect(
        screen.getByText("Escolha uma ou mais. Deixe em branco se a pessoa não tiver nenhuma."),
      ).toBeInTheDocument();

      await user.type(nameField(), "Maria");
      await typeBirthDate(user, "14031959");
      await choose(user, accessibilityTrigger(), "Motora", "Visual");
      expect(accessibilityTrigger()).toHaveTextContent(/Visual/);
      expect(accessibilityTrigger()).toHaveTextContent(/Motora/);
      await user.click(screen.getByRole("button", { name: "Salvar aluno" }));

      await waitFor(() => expect(onClose).toHaveBeenCalled());
      expect(onCall.mock.lastCall?.[0].body.accessibilityNeeds).toEqual([
        AccessibilityNeed.visual,
        AccessibilityNeed.motor,
      ]);
    });

    it("shows the e-mail taken on the field (409 EMAIL_ALREADY_IN_USE)", async () => {
      const user = userEvent.setup();
      server.use(
        createStudentHandler({ error: { statusCode: 409, error: "EMAIL_ALREADY_IN_USE" } }),
      );
      const { onClose } = await renderCreate();

      await user.type(nameField(), "Maria");
      await typeBirthDate(user, "14031959");
      await user.type(emailField(), "maria@example.com");
      await user.click(screen.getByRole("button", { name: "Salvar aluno" }));

      expect(
        await screen.findByText("Este e-mail já está em uso por outra pessoa."),
      ).toBeInTheDocument();
      expect(emailField()).toHaveFocus();
      expect(onClose).not.toHaveBeenCalled();
    });

    it("has the hint not to write a diagnosis", async () => {
      await renderCreate();

      expect(
        screen.getByText("Registre a necessidade em aula, nunca o diagnóstico."),
      ).toBeInTheDocument();
    });

    it("takes the whole screen on the phone, with titled groups and only Salvar aluno", async () => {
      mockMobile();
      await renderCreate();

      const dialog = screen.getByRole("dialog", { name: "Novo aluno" });
      for (const name of ["Dados pessoais", "Uso de tecnologia", "Contato de emergência"]) {
        expect(within(dialog).getByRole("group", { name })).toBeInTheDocument();
      }
      expect(
        within(dialog).getByRole("radiogroup", { name: "Tem smartphone" }),
      ).toBeInTheDocument();
      expect(within(dialog).queryByRole("button", { name: "Cancelar" })).not.toBeInTheDocument();
      expect(within(dialog).getByRole("button", { name: "Salvar aluno" })).toBeInTheDocument();
    });
  });

  describe("Editar dados do aluno", () => {
    async function renderEdit() {
      const onClose = vi.fn();
      const onCall = vi.fn();
      server.use(getStudentHandler(), updateStudentHandler({ onCall }));
      await renderWithProviders(
        <StudentFormDialog mode="edit" studentId={STUDENT_ID} onClose={onClose} />,
      );
      await screen.findByRole("dialog", { name: "Editar dados do aluno" });
      await waitFor(() => expect(nameField()).toHaveValue(buildStudentDetail().name));
      return { onClose, onCall };
    }

    it("opens filled in, with the phone masked", async () => {
      await renderEdit();

      expect(phoneField()).toHaveValue("(11) 98765-4321");
      expect(emailField()).toHaveValue("maria.santos@example.com");
    });

    it("sends only what changed", async () => {
      const user = userEvent.setup();
      const { onClose, onCall } = await renderEdit();

      await user.clear(emailField());
      await user.click(screen.getByRole("button", { name: "Salvar alterações" }));

      await waitFor(() => expect(onClose).toHaveBeenCalled());
      expect(onCall).toHaveBeenCalledWith({ id: STUDENT_ID, body: { email: null } });
      expect(await screen.findByText("Dados do aluno atualizados")).toBeInTheDocument();
    });

    it("keeps an education written before the select as one more option, and sends a level chosen instead", async () => {
      const user = userEvent.setup();
      const { onClose, onCall } = await renderEdit();

      // The fixture has "Ensino médio completo", a text that is not one of the levels.
      expect(educationTrigger()).toHaveTextContent("Ensino médio completo");
      await user.click(educationTrigger());
      expect((await screen.findAllByRole("option")).map((option) => option.textContent)).toEqual([
        "Não informado",
        "Ensino médio completo",
        ...EDUCATION_LEVELS,
      ]);
      await user.click(screen.getByRole("option", { name: "Superior completo" }));
      await user.click(screen.getByRole("button", { name: "Salvar alterações" }));

      await waitFor(() => expect(onClose).toHaveBeenCalled());
      expect(onCall).toHaveBeenCalledWith({
        id: STUDENT_ID,
        body: { education: "Superior completo" },
      });
    });

    it("says on Escolaridade that an education written before is too long, and sends nothing", async () => {
      const user = userEvent.setup();
      const onCall = vi.fn();
      const tooLong = "Ensino médio completo, ".repeat(5);
      server.use(
        getStudentHandler({ student: buildStudentDetail({ education: tooLong }) }),
        updateStudentHandler({ onCall }),
      );
      const onClose = vi.fn();
      await renderWithProviders(
        <StudentFormDialog mode="edit" studentId={STUDENT_ID} onClose={onClose} />,
      );
      await waitFor(() => expect(educationTrigger()).toHaveTextContent(tooLong.trim()));

      await user.click(screen.getByRole("button", { name: "Salvar alterações" }));

      await waitFor(() =>
        expect(educationTrigger()).toHaveAccessibleDescription("Use no máximo 100 caracteres."),
      );
      expect(onCall).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
    });

    it("sends the whole list of accessibility needs when one is added, and [] when every one is taken out", async () => {
      const user = userEvent.setup();
      const { onClose, onCall } = await renderEdit();

      expect(accessibilityTrigger()).toHaveTextContent("Visual");
      await choose(user, accessibilityTrigger(), "Auditiva");
      await user.click(screen.getByRole("button", { name: "Salvar alterações" }));

      await waitFor(() => expect(onClose).toHaveBeenCalled());
      expect(onCall).toHaveBeenCalledWith({
        id: STUDENT_ID,
        body: { accessibilityNeeds: [AccessibilityNeed.visual, AccessibilityNeed.hearing] },
      });
    });

    it("clears the accessibility needs with []", async () => {
      const user = userEvent.setup();
      const { onClose, onCall } = await renderEdit();

      await choose(user, accessibilityTrigger(), "Visual");
      expect(accessibilityTrigger()).toHaveTextContent("Nenhuma");
      await user.click(screen.getByRole("button", { name: "Salvar alterações" }));

      await waitFor(() => expect(onClose).toHaveBeenCalled());
      expect(onCall).toHaveBeenCalledWith({ id: STUDENT_ID, body: { accessibilityNeeds: [] } });
    });

    it("makes no request when nothing changed", async () => {
      const user = userEvent.setup();
      const { onClose, onCall } = await renderEdit();

      await user.click(screen.getByRole("button", { name: "Salvar alterações" }));

      await waitFor(() => expect(onClose).toHaveBeenCalled());
      expect(onCall).not.toHaveBeenCalled();
    });
  });
});
