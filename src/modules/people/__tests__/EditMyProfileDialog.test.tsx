import { screen, waitFor, within } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { getMeQueryKey } from "@api/generated";
import type { MyProfileResponseDto } from "@api/generated/model";
import { getGetMyProfileQueryKey } from "@api/generated/people/people";
import {
  renderWithProviders,
  server,
  setupAuthTestServer,
} from "@modules/auth/__tests__/test-utils";

import { EditMyProfileDialog } from "../components/EditMyProfileDialog";
// Registers the "people" namespace.
import "../index";
import { buildMyProfile, updateMyProfileHandler } from "./handlers";

setupAuthTestServer();

/** The dialog over the profile of the handlers, as the page opens it. */
async function renderDialog(profile: MyProfileResponseDto = buildMyProfile()) {
  const onClose = vi.fn();
  const view = await renderWithProviders(
    <EditMyProfileDialog profile={profile} onClose={onClose} />,
  );
  await screen.findByRole("dialog", { name: "Editar meus dados" });
  return { ...view, onClose };
}

const field = (name: string) => screen.getByRole("textbox", { name: new RegExp(`^${name}`) });
const saveButton = () => screen.getByRole("button", { name: "Salvar alterações" });

async function retype(user: UserEvent, name: string, value: string) {
  await user.clear(field(name));
  if (value) await user.type(field(name), value);
}

async function choose(user: UserEvent, select: RegExp, option: string) {
  await user.click(screen.getByRole("button", { name: select }));
  await user.click(await screen.findByRole("option", { name: option }));
}

function createDeferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe("EditMyProfileDialog", () => {
  describe("the form", () => {
    it("is the 800px Editar meus dados dialog, which says what only the coordination changes", async () => {
      await renderDialog();

      const dialog = screen.getByRole("dialog", { name: "Editar meus dados" });
      expect(dialog).toHaveClass("max-w-200");
      expect(dialog).toHaveAccessibleDescription(
        "Só a coordenação altera nome, RA, CPF, data de nascimento, departamento, função principal, entrada no projeto e termo de voluntariado.",
      );
      expect(within(dialog).getByRole("button", { name: "Cancelar" })).toBeEnabled();
      expect(within(dialog).getByRole("button", { name: "Fechar" })).toBeEnabled();
      expect(saveButton()).toBeEnabled();
    });

    it("fills the nine fields with the profile, the phone masked, in two groups", async () => {
      await renderDialog();

      const personal = screen.getByRole("group", { name: "Informações pessoais" });
      const academic = screen.getByRole("group", { name: "Dados acadêmicos e institucionais" });
      expect(within(personal).getByRole("textbox", { name: /^Telefone/ })).toHaveValue(
        "(11) 98181-3030",
      );
      expect(within(personal).getByRole("textbox", { name: /^E-mail pessoal/ })).toHaveValue(
        "ana.torres@example.com",
      );
      expect(field("Endereço")).toHaveValue("Rua das Acácias, 120, apto 42");
      expect(field("Cidade")).toHaveValue("São Paulo");
      expect(within(personal).getByRole("button", { name: /Estado \(UF\)/ })).toHaveTextContent(
        "SP",
      );
      expect(within(academic).getByRole("textbox", { name: /^E-mail institucional/ })).toHaveValue(
        "ana.torres@example.edu",
      );
      expect(field("Curso da faculdade")).toHaveValue("Sistemas de Informação");
      expect(field("Período")).toHaveValue("7");
      expect(field("Turma da faculdade")).toHaveValue("SI-2024-N");
      expect(screen.getAllByRole("textbox")).toHaveLength(8);
    });

    it("leaves out what only the coordination changes", async () => {
      await renderDialog();

      for (const name of [
        /^Nome completo/,
        /^RA/,
        /^CPF/,
        /^Função principal/,
        /^Link do termo/,
        /^Data de nascimento/,
        /^Entrada no projeto/,
      ]) {
        expect(screen.queryByRole("textbox", { name })).not.toBeInTheDocument();
        expect(screen.queryByRole("group", { name })).not.toBeInTheDocument();
      }
      expect(screen.queryByRole("button", { name: /Departamento/ })).not.toBeInTheDocument();
    });

    it("marks as required the four fields the API never clears, and not the phone nor the personal e-mail", async () => {
      await renderDialog();

      for (const name of [
        "E-mail institucional",
        "Curso da faculdade",
        "Período",
        "Turma da faculdade",
      ]) {
        expect(field(name), name).toBeRequired();
      }
      for (const name of ["Telefone", "E-mail pessoal", "Endereço", "Cidade"]) {
        expect(field(name), name).not.toBeRequired();
      }
      // The asterisk of a required field is drawn by the field itself: none of its own in the text.
      expect(screen.getByRole("dialog").textContent).not.toContain("*");
      // The range stays in the error message, not in the hint (QA of 28/11).
      expect(field("Período")).toHaveAccessibleDescription("O número do período.");
    });

    it("checks the form first and puts the focus on the first field with a problem", async () => {
      const onUpdate = vi.fn();
      server.use(updateMyProfileHandler({ onCall: onUpdate }));
      const user = userEvent.setup();
      const { onClose } = await renderDialog();

      await retype(user, "Telefone", "1199");
      await retype(user, "E-mail pessoal", "ana");
      await retype(user, "Período", "21");
      await retype(user, "Turma da faculdade", "   ");
      await user.click(saveButton());

      expect(await screen.findByText("Informe o telefone com DDD.")).toBeInTheDocument();
      expect(screen.getByText("Informe um e-mail pessoal válido.")).toBeInTheDocument();
      expect(screen.getByText("Informe um período de 1 a 20.")).toBeInTheDocument();
      expect(screen.getByText("Informe a turma da faculdade.")).toBeInTheDocument();
      await waitFor(() => expect(field("Telefone")).toHaveFocus());
      expect(onUpdate).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
    });

    it("Cancelar closes without sending what was typed", async () => {
      const onUpdate = vi.fn();
      server.use(updateMyProfileHandler({ onCall: onUpdate }));
      const user = userEvent.setup();
      const { onClose } = await renderDialog();

      await retype(user, "Cidade", "Campinas");
      await user.click(screen.getByRole("button", { name: "Cancelar" }));

      expect(onClose).toHaveBeenCalledTimes(1);
      expect(onUpdate).not.toHaveBeenCalled();
    });
  });

  describe("saving", () => {
    it("closes without a request when nothing changed", async () => {
      const onUpdate = vi.fn();
      server.use(updateMyProfileHandler({ onCall: onUpdate }));
      const user = userEvent.setup();
      const { onClose } = await renderDialog();

      await user.click(saveButton());

      expect(onClose).toHaveBeenCalledTimes(1);
      expect(onUpdate).not.toHaveBeenCalled();
    });

    it("clears the phone and the personal e-mail with null, optional since the QA of 28/11", async () => {
      const onUpdate = vi.fn();
      server.use(updateMyProfileHandler({ onCall: onUpdate }));
      const user = userEvent.setup();
      const { onClose } = await renderDialog();

      await retype(user, "Telefone", "");
      await retype(user, "E-mail pessoal", "");
      await user.click(saveButton());

      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
      expect(onUpdate).toHaveBeenCalledExactlyOnceWith({
        body: { phone: null, personalEmail: null },
      });
    });

    it("sends only what changed, keeps the answer as the profile, says it and closes", async () => {
      const onUpdate = vi.fn();
      server.use(updateMyProfileHandler({ onCall: onUpdate }));
      const user = userEvent.setup();
      const { onClose, queryClient } = await renderDialog();

      await retype(user, "Telefone", "1133334444");
      await retype(user, "Endereço", "");
      await choose(user, /Estado \(UF\)/, "Não informar");
      await retype(user, "Período", "8");
      await retype(user, "Curso da faculdade", "  Ciência da Computação  ");
      await user.click(saveButton());

      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
      expect(onUpdate).toHaveBeenCalledExactlyOnceWith({
        body: {
          phone: "1133334444",
          address: null,
          state: null,
          semester: 8,
          course: "Ciência da Computação",
        },
      });
      expect(await screen.findByText("Seus dados foram atualizados.")).toBeInTheDocument();
      expect(queryClient.getQueryData(getGetMyProfileQueryKey())).toEqual(
        buildMyProfile({
          phone: "1133334444",
          address: null,
          state: null,
          semester: 8,
          course: "Ciência da Computação",
        }),
      );
    });

    it.each([
      ["the phone", "Telefone", "1133334444", false],
      ["the personal e-mail", "E-mail pessoal", "ana@novo.example.com", true],
    ])(
      "reads the session again only when the personal e-mail changed: %s",
      async (_case, name, value, readsSession) => {
        server.use(updateMyProfileHandler());
        const user = userEvent.setup();
        const { onClose, queryClient } = await renderDialog();
        const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");

        await retype(user, name, value);
        await user.click(saveButton());

        await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
        if (readsSession) {
          expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: getMeQueryKey() });
        } else {
          expect(invalidateQueries).not.toHaveBeenCalled();
        }
      },
    );

    it("blocks Cancelar and Escape while saving, and sends the save once", async () => {
      const deferred = createDeferred();
      const onUpdate = vi.fn();
      server.use(updateMyProfileHandler({ delay: deferred.promise, onCall: onUpdate }));
      const user = userEvent.setup();
      const { onClose } = await renderDialog();

      await retype(user, "Cidade", "Campinas");
      await user.dblClick(saveButton());
      await screen.findByRole("button", { name: "Salvando…" });

      await user.keyboard("{Escape}");
      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByRole("button", { name: "Cancelar" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Fechar" })).toBeDisabled();

      deferred.resolve();
      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
      expect(onUpdate).toHaveBeenCalledTimes(1);
    });
  });

  describe("the refusals of the API", () => {
    it("puts the 409 EMAIL_ALREADY_IN_USE on E-mail pessoal, with the focus", async () => {
      server.use(
        updateMyProfileHandler({
          error: {
            statusCode: 409,
            error: "EMAIL_ALREADY_IN_USE",
            details: [{ field: "personalEmail", message: "personalEmail is already in use" }],
          },
        }),
      );
      const user = userEvent.setup();
      const { onClose } = await renderDialog();

      await retype(user, "E-mail pessoal", "outra@example.com");
      await user.click(saveButton());

      expect(await screen.findByText("Este e-mail já é de outra pessoa.")).toBeInTheDocument();
      expect(field("E-mail pessoal")).toHaveAccessibleDescription(
        expect.stringContaining("Este e-mail já é de outra pessoa."),
      );
      await waitFor(() => expect(field("E-mail pessoal")).toHaveFocus());
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(onClose).not.toHaveBeenCalled();
    });

    it("puts the fields of a 400 VALIDATION_FAILED on the form, with the focus on the first", async () => {
      server.use(
        updateMyProfileHandler({
          error: {
            statusCode: 400,
            error: "VALIDATION_FAILED",
            details: [
              { field: "semester", message: "semester must not be greater than 20" },
              { field: "phone", message: "phone is invalid" },
              { field: "institutionalEmail", message: "institutionalEmail must be an email" },
            ],
          },
        }),
      );
      const user = userEvent.setup();
      const { onClose } = await renderDialog();

      await retype(user, "Telefone", "11988887777");
      await user.click(saveButton());

      expect(await screen.findByText("Informe o telefone com DDD.")).toBeInTheDocument();
      expect(screen.getByText("Informe um período de 1 a 20.")).toBeInTheDocument();
      expect(screen.getByText("Informe um e-mail institucional válido.")).toBeInTheDocument();
      await waitFor(() => expect(field("Telefone")).toHaveFocus());
      expect(onClose).not.toHaveBeenCalled();
    });

    it.each([
      [
        "NO_MEMBER_PROFILE",
        { statusCode: 409, error: "NO_MEMBER_PROFILE" },
        "Sua conta não tem cadastro de membro, então não há dados para editar aqui.",
      ],
      [
        "REGISTRATION_NOT_APPROVED",
        { statusCode: 409, error: "REGISTRATION_NOT_APPROVED" },
        "Seu cadastro ainda não foi aprovado pela coordenação.",
      ],
      [
        "MEMBER_INACTIVE",
        { statusCode: 409, error: "MEMBER_INACTIVE" },
        "Sua participação no projeto foi encerrada, e os seus dados não podem mais ser editados. Fale com a coordenação.",
      ],
      [
        "a 400 that names no field of the form",
        {
          statusCode: 400,
          error: "VALIDATION_FAILED",
          details: [{ field: "name", message: "name should not exist" }],
        },
        "Algum dado não foi aceito. Confira os campos e tente de novo.",
      ],
      [
        "a 503",
        { statusCode: 503, error: "SERVICE_UNAVAILABLE" },
        "Não foi possível conectar. Tente de novo.",
      ],
      [
        "a 500",
        { statusCode: 500, error: "INTERNAL_SERVER_ERROR" },
        "Não foi possível salvar. Tente de novo.",
      ],
    ])(
      "says %s above the form, keeps what was typed and the dialog open",
      async (_case, error, message) => {
        server.use(updateMyProfileHandler({ error }));
        const user = userEvent.setup();
        const { onClose } = await renderDialog();

        await retype(user, "Cidade", "Campinas");
        await user.click(saveButton());

        const alert = await screen.findByRole("alert");
        expect(alert).toHaveTextContent(message);
        await waitFor(() => expect(alert.parentElement).toHaveFocus());
        expect(field("Cidade")).toHaveValue("Campinas");
        expect(saveButton()).toBeEnabled();
        expect(onClose).not.toHaveBeenCalled();
      },
    );

    it("says the connection failed when the request never reaches the API", async () => {
      server.use(updateMyProfileHandler({ networkError: true }));
      const user = userEvent.setup();
      const { onClose } = await renderDialog();

      await retype(user, "Cidade", "Campinas");
      await user.click(saveButton());

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Não foi possível conectar. Tente de novo.",
      );
      expect(onClose).not.toHaveBeenCalled();
    });

    it("clears the alert of a failed save when the next one works", async () => {
      server.use(updateMyProfileHandler({ error: { statusCode: 500, error: "INTERNAL" } }));
      const user = userEvent.setup();
      const { onClose } = await renderDialog();

      await retype(user, "Cidade", "Campinas");
      await user.click(saveButton());
      await screen.findByRole("alert");

      server.use(updateMyProfileHandler());
      await user.click(saveButton());

      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
      // The toast of the save is an alert too, outside the dialog.
      const dialog = screen.getByRole("dialog", { name: "Editar meus dados" });
      expect(within(dialog).queryByRole("alert")).not.toBeInTheDocument();
    });
  });
});
