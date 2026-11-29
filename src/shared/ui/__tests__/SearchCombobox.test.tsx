import { useState } from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import {
  SearchCombobox,
  type SearchComboboxItem,
  type SearchComboboxProps,
  type SearchComboboxStatus,
} from "../SearchCombobox";

const ITEMS: SearchComboboxItem[] = [
  { id: "ana", label: "Ana Souza", description: "RA 1 · Tecnologia" },
  { id: "ana-2", label: "Ana Souza", description: "RA 2 · Pedagogia" },
  { id: "bruno", label: "Bruno Lima" },
];

const MESSAGES: Record<SearchComboboxStatus, string> = {
  idle: "Digite um nome.",
  loading: "Buscando…",
  error: "A busca falhou.",
  success: "Nada encontrado.",
};

type HarnessProps = Partial<SearchComboboxProps> & {
  /** The status for any text; the items show only in `success`. */
  answer?: SearchComboboxStatus;
  initialKey?: string | null;
};

/** A screen that holds the text and the pick, and answers every text with `items`. */
function Harness({
  answer = "success",
  initialKey = null,
  onSelectionChange,
  ...props
}: HarnessProps) {
  const [inputValue, setInputValue] = useState("");
  const [selectedKey, setSelectedKey] = useState<string | null>(initialKey);
  const items = props.items ?? ITEMS;

  return (
    <SearchCombobox
      label="Buscar pessoa"
      statusMessages={MESSAGES}
      resultsMessage={`${items.length} encontradas`}
      {...props}
      items={items}
      status={inputValue === "" ? "idle" : answer}
      inputValue={inputValue}
      onInputChange={setInputValue}
      selectedKey={selectedKey}
      onSelectionChange={(key) => {
        setSelectedKey(key);
        if (key !== null) setInputValue(items.find((item) => item.id === key)?.label ?? inputValue);
        onSelectionChange?.(key);
      }}
    />
  );
}

const field = () => screen.getByRole("combobox", { name: "Buscar pessoa" });

/** The live region of the field: React Aria leaves it out of what it hides while the list is open. */
const liveRegion = () => screen.getByRole("status");

describe("SearchCombobox", () => {
  it("is a combobox named by its label, closed while nothing is typed", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(field());

    expect(field()).toHaveValue("");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("tells the owner when the list opens and closes, so it can ask with nothing typed", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<Harness onOpenChange={onOpenChange} />);

    await user.type(field(), "an");
    const [option] = await screen.findAllByRole("option", { name: "Ana Souza" });
    expect(onOpenChange).toHaveBeenLastCalledWith(true);

    await user.click(option);

    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it("lists the items found, each named by its label and described by its second line", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.type(field(), "an");

    const options = await screen.findAllByRole("option", { name: "Ana Souza" });
    expect(options).toHaveLength(2);
    expect(options[0]).toHaveAccessibleDescription("RA 1 · Tecnologia");
    expect(options[1]).toHaveAccessibleDescription("RA 2 · Pedagogia");
    await waitFor(() => expect(liveRegion()).toHaveTextContent("3 encontradas"));
  });

  it("gives the id of the picked item, even when two have the same label", async () => {
    const user = userEvent.setup();
    const onSelectionChange = vi.fn();
    render(<Harness onSelectionChange={onSelectionChange} />);

    await user.type(field(), "an");
    const [, second] = await screen.findAllByRole("option", { name: "Ana Souza" });
    await user.click(second);

    expect(onSelectionChange).toHaveBeenLastCalledWith("ana-2");
    expect(field()).toHaveValue("Ana Souza");
  });

  it("never picks while the person types", async () => {
    const user = userEvent.setup();
    const onSelectionChange = vi.fn();
    render(<Harness onSelectionChange={onSelectionChange} />);

    await user.type(field(), "Ana Souza");

    await screen.findAllByRole("option", { name: "Ana Souza" });
    expect(onSelectionChange).not.toHaveBeenCalled();
  });

  it("says in the list that the search is running, without announcing it at every pause", async () => {
    const user = userEvent.setup();
    render(<Harness answer="loading" />);

    await user.type(field(), "an");

    expect(
      await within(await screen.findByRole("listbox")).findByText("Buscando…"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Ana Souza" })).not.toBeInTheDocument();
    expect(liveRegion()).toBeEmptyDOMElement();
  });

  it("says in the list and announces that the search failed", async () => {
    const user = userEvent.setup();
    render(<Harness answer="error" />);

    await user.type(field(), "an");

    expect(
      await within(await screen.findByRole("listbox")).findByText("A busca falhou."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Ana Souza" })).not.toBeInTheDocument();
    await waitFor(() => expect(liveRegion()).toHaveTextContent("A busca falhou."));
  });

  it("says when the search found nothing", async () => {
    const user = userEvent.setup();
    render(<Harness items={[]} />);

    await user.type(field(), "zz");

    const listbox = await screen.findByRole("listbox");
    expect(within(listbox).getByText("Nada encontrado.")).toBeInTheDocument();
    await waitFor(() => expect(liveRegion()).toHaveTextContent("Nada encontrado."));
  });

  it("announces every answer: the search running in between empties the announcement", async () => {
    const props: SearchComboboxProps = {
      label: "Buscar pessoa",
      inputValue: "an",
      onInputChange: () => {},
      items: ITEMS,
      selectedKey: null,
      onSelectionChange: () => {},
      status: "success",
      statusMessages: MESSAGES,
      resultsMessage: "3 encontradas",
    };
    const { rerender } = render(<SearchCombobox {...props} />);
    await waitFor(() => expect(liveRegion()).toHaveTextContent("3 encontradas"));

    rerender(<SearchCombobox {...props} inputValue="ana" status="loading" />);
    expect(liveRegion()).toHaveTextContent("3 encontradas");
    rerender(<SearchCombobox {...props} inputValue="ana" />);

    expect(liveRegion()).toBeEmptyDOMElement();
    await waitFor(() => expect(liveRegion()).toHaveTextContent("3 encontradas"));
  });

  it("shows the footnote under the items", async () => {
    const user = userEvent.setup();
    render(<Harness footnote="Mostrando 3 de 40." />);

    await user.type(field(), "an");

    expect(await screen.findByText("Mostrando 3 de 40.")).toBeInTheDocument();
  });

  it("takes the pick away when the field is emptied", async () => {
    const user = userEvent.setup();
    const onSelectionChange = vi.fn();
    render(<Harness onSelectionChange={onSelectionChange} />);
    await user.type(field(), "br");
    await user.click(await screen.findByRole("option", { name: "Bruno Lima" }));

    await user.clear(field());

    expect(onSelectionChange).toHaveBeenLastCalledWith(null);
    expect(field()).toHaveValue("");
  });

  it("keeps the pick when the person leaves the field after typing over it", async () => {
    const user = userEvent.setup();
    const onSelectionChange = vi.fn();
    render(<Harness initialKey="bruno" items={[ITEMS[0]]} onSelectionChange={onSelectionChange} />);

    await user.type(field(), "an");
    await screen.findByRole("option", { name: "Ana Souza" });
    await user.tab();

    expect(onSelectionChange).toHaveBeenLastCalledWith("bruno");
  });
});
