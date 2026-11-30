import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import i18n from "@shared/i18n";

// Registers the "hours" namespace.
import "../index";
import { EditEntryHoursButton } from "../components/EditEntryHoursButton";
import { buildEntry, ENTRY_1403_ID } from "./bank-fixtures";

const ENTRY = buildEntry({
  id: ENTRY_1403_ID,
  date: "2026-03-14",
  activity: "Planejamento de conteúdo do bimestre",
});

const NAME = "Editar horas do lançamento de 14/03: Planejamento de conteúdo do bimestre";

async function renderButton(props: { isOwn?: boolean; onPress?: () => void } = {}) {
  await i18n.changeLanguage("pt-BR");
  return render(
    <EditEntryHoursButton
      entry={ENTRY}
      isOwn={props.isOwn ?? false}
      onPress={props.onPress ?? vi.fn()}
    />,
  );
}

describe("EditEntryHoursButton", () => {
  afterEach(async () => {
    await i18n.changeLanguage("pt-BR");
  });

  it("is named by the day and the activity of the row, and its emoji is hidden from screen readers", async () => {
    await renderButton();

    const button = screen.getByRole("button", { name: NAME });
    expect(button).toBeEnabled();
    // The pencil is only the look: it is not read, and it is not in the name.
    const pencil = screen.getByText("✏️");
    expect(pencil).toHaveAttribute("aria-hidden", "true");
    expect(button).toContainElement(pencil);
    expect(button).toHaveAccessibleName(NAME);
    expect(button).not.toHaveAccessibleDescription();
    expect(
      screen.queryByText("Você não pode revisar o próprio lançamento."),
    ).not.toBeInTheDocument();
  });

  it("is a target of 44×44px", async () => {
    await renderButton();

    // `isIconOnly` of the shared Button: `min-h-11` and `min-w-11` are 44px each.
    expect(screen.getByRole("button", { name: NAME })).toHaveClass("min-h-11", "min-w-11");
  });

  it("takes the focus with the keyboard, which draws the focus ring, and opens with Enter and Space", async () => {
    const user = userEvent.setup();
    const onPress = vi.fn();
    await renderButton({ onPress });

    await user.tab();

    const button = screen.getByRole("button", { name: NAME });
    expect(button).toHaveFocus();
    // The ring of the shared Button is drawn by the focus that came from the keyboard.
    expect(button).toHaveAttribute("data-focus-visible", "true");

    await user.keyboard("{Enter}");
    await user.keyboard(" ");

    expect(onPress).toHaveBeenCalledTimes(2);
  });

  it("calls onPress when it is clicked", async () => {
    const user = userEvent.setup();
    const onPress = vi.fn();
    await renderButton({ onPress });

    await user.click(screen.getByRole("button", { name: NAME }));

    expect(onPress).toHaveBeenCalledOnce();
  });

  it("is turned off on the person's own entry, and says why in its description", async () => {
    const user = userEvent.setup();
    const onPress = vi.fn();
    await renderButton({ isOwn: true, onPress });

    const button = screen.getByRole("button", { name: NAME });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription("Você não pode revisar o próprio lançamento.");
    // The hint is for screen readers: it is not drawn.
    expect(screen.getByText("Você não pode revisar o próprio lançamento.")).toHaveClass("sr-only");

    await user.click(button);

    expect(onPress).not.toHaveBeenCalled();
  });

  it("says its name in English, with the day in the order of the language", async () => {
    await i18n.changeLanguage("en-US");
    render(<EditEntryHoursButton entry={ENTRY} isOwn onPress={vi.fn()} />);

    expect(
      screen.getByRole("button", {
        name: "Edit the hours of the entry of 03/14: Planejamento de conteúdo do bimestre",
      }),
    ).toHaveAccessibleDescription("You cannot review your own entry.");
  });
});
