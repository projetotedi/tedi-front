import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { Dialog } from "../Dialog";

function Harness({ onOpenChange }: { onOpenChange?: (isOpen: boolean) => void }) {
  const [isOpen, setIsOpen] = useState(true);

  return (
    <Dialog
      isOpen={isOpen}
      onOpenChange={(next) => {
        setIsOpen(next);
        onOpenChange?.(next);
      }}
      title="Gerar convite"
      description="Escolha o perfil da pessoa convidada."
      closeLabel="Fechar"
    >
      <p>Conteúdo do diálogo</p>
    </Dialog>
  );
}

describe("Dialog", () => {
  it("renders a dialog named by its title and described by its description", () => {
    render(<Harness />);

    const dialog = screen.getByRole("dialog", { name: "Gerar convite" });
    expect(dialog).toHaveAccessibleDescription("Escolha o perfil da pessoa convidada.");
  });

  // jsdom has no layout: these check the classes that place the X and keep the body, the only part
  // that scrolls, clear of it.
  it("draws the X as a 32px circle on a 44px touch target, lined up with the header", () => {
    render(<Harness />);

    expect(screen.getByRole("button", { name: "Fechar" })).toHaveClass(
      "size-11",
      "top-4.5",
      "end-4.5",
      "bg-transparent",
      "before:inset-1.5",
    );
  });

  it("makes the header as tall as the X and keeps the title clear of it, so the body starts below", () => {
    render(<Harness />);

    const header = screen
      .getByRole("heading", { name: "Gerar convite" })
      .closest("[data-slot='modal-header']");
    expect(header).toHaveClass("min-h-8", "pe-11");
    expect(header).not.toContainElement(screen.getByText("Conteúdo do diálogo"));
  });

  it("runs the scrollbar of the body in a gutter of its own, away from the fields", () => {
    render(<Harness />);

    const body = screen.getByText("Conteúdo do diálogo").closest("[data-slot='modal-body']");
    expect(body).toHaveClass("-me-4", "pe-4");
    expect(body).not.toContainElement(screen.getByRole("button", { name: "Fechar" }));
  });

  it("limits the dialog to 640px (the HeroUI md size would cap it at 448px)", () => {
    render(<Harness />);

    expect(screen.getByRole("dialog", { name: "Gerar convite" })).toHaveClass("max-w-160");
  });

  it("wide size renders 800px wide", () => {
    render(
      <Dialog isOpen onOpenChange={() => {}} title="Convites" closeLabel="Fechar" size="wide">
        <p>Conteúdo</p>
      </Dialog>,
    );

    expect(screen.getByRole("dialog", { name: "Convites" })).toHaveClass("max-w-200");
  });

  it("extraWide size renders 1040px wide", () => {
    render(
      <Dialog
        isOpen
        onOpenChange={() => {}}
        title="Editar membro"
        closeLabel="Fechar"
        size="extraWide"
      >
        <p>Conteúdo</p>
      </Dialog>,
    );

    const dialog = screen.getByRole("dialog", { name: "Editar membro" });
    expect(dialog).toHaveClass("max-w-260");
    expect(dialog).not.toHaveClass("max-w-160");
  });

  it("the table size limits the dialog to 1128px", () => {
    render(
      <Dialog isOpen onOpenChange={() => {}} title="Tabela larga" closeLabel="Fechar" size="table">
        <p>Conteúdo largo</p>
      </Dialog>,
    );

    expect(screen.getByRole("dialog", { name: "Tabela larga" })).toHaveClass("max-w-282");
  });

  it("is described by an element of its body named by aria-describedby", () => {
    const { rerender } = render(
      <Dialog
        isOpen
        onOpenChange={() => {}}
        title="Diálogo com aviso"
        closeLabel="Fechar"
        aria-describedby="notice"
      >
        <p id="notice">Aviso que fica no corpo do diálogo.</p>
        <p>Conteúdo</p>
      </Dialog>,
    );

    expect(screen.getByRole("dialog", { name: "Diálogo com aviso" })).toHaveAccessibleDescription(
      "Aviso que fica no corpo do diálogo.",
    );

    rerender(
      <Dialog
        isOpen
        onOpenChange={() => {}}
        title="Diálogo com aviso"
        description="Descrição do diálogo."
        closeLabel="Fechar"
        aria-describedby="notice"
      >
        <p id="notice">Aviso que fica no corpo do diálogo.</p>
        <p>Conteúdo</p>
      </Dialog>,
    );

    expect(screen.getByRole("dialog", { name: "Diálogo com aviso" })).toHaveAccessibleDescription(
      "Descrição do diálogo. Aviso que fica no corpo do diálogo.",
    );
  });

  it("close button calls onOpenChange(false)", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<Harness onOpenChange={onOpenChange} />);

    await user.click(screen.getByRole("button", { name: "Fechar" }));

    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("Escape calls onOpenChange(false)", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<Harness onOpenChange={onOpenChange} />);

    await user.keyboard("{Escape}");

    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("does not render content when closed", () => {
    render(
      <Dialog isOpen={false} onOpenChange={() => {}} title="Gerar convite" closeLabel="Fechar">
        <p>Conteúdo do diálogo</p>
      </Dialog>,
    );

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByText("Conteúdo do diálogo")).not.toBeInTheDocument();
  });

  it("isDismissable={false} blocks both the close button and Escape", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(
      <Dialog
        isOpen
        onOpenChange={onOpenChange}
        title="Gerar convite"
        closeLabel="Fechar"
        isDismissable={false}
      >
        <p>Conteúdo do diálogo</p>
      </Dialog>,
    );

    await user.click(screen.getByRole("button", { name: "Fechar" }));
    await user.keyboard("{Escape}");

    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
