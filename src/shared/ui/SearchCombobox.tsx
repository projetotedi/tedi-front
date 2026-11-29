import { ComboBox as HeroComboBox, Input, Label, ListBox } from "@heroui/react";
import { useEffect, type ReactElement, type ReactNode, type Ref } from "react";
import { Text } from "react-aria-components/Text";

import chevronDownUrl from "../assets/icons/chevron-down.svg";
import { useLiveAnnouncement } from "../hooks/useLiveAnnouncement";

export interface SearchComboboxItem {
  id: string;
  /** What the option says, and what the field shows once it is picked. */
  label: string;
  /** A second line under the label, to tell apart two items with the same label. */
  description?: string;
}

/**
 * Where the search is: nothing typed yet (`idle`), waiting for the pause or for the answer
 * (`loading`), failed (`error`) or answered (`success`, with or without items).
 */
export type SearchComboboxStatus = "idle" | "loading" | "error" | "success";

export interface SearchComboboxProps {
  label: ReactNode;
  isLabelHidden?: boolean;
  placeholder?: string;
  /** What is in the field: the text being typed, or the label of the picked item. */
  inputValue: string;
  onInputChange: (value: string) => void;
  /** The items the search found for the text. */
  items: readonly SearchComboboxItem[];
  /** The picked item, or `null`. */
  selectedKey: string | null;
  /**
   * An item was picked (its id), the field was emptied (`null`), or the person left the field or
   * closed the list without picking (the current `selectedKey`, so the field shows it again).
   */
  onSelectionChange: (key: string | null) => void;
  status: SearchComboboxStatus;
  /**
   * The list opened or closed (by the button, the arrows, the typing, a pick or Escape). The owner
   * of the search can ask only while it is open, so an open list with nothing typed shows the first
   * items instead of an empty one, which React Aria closes at once.
   */
  onOpenChange?: (isOpen: boolean) => void;
  /** What the list says when it has no item to show, for each status (`success`: nothing found). */
  statusMessages: Record<SearchComboboxStatus, string>;
  /** Said to screen readers when the search answers with items ("3 membros encontrados"). */
  resultsMessage?: string;
  /** A line under the items, such as the hint that there are more than the ones shown. */
  footnote?: string;
  inputRef?: Ref<HTMLInputElement>;
}

/**
 * A field that searches as the person types and lets her pick one of the items found. The search
 * belongs to who uses it (the items, the pause, the request): this component only draws the field,
 * the list and its states, and says on a live region what the search found, failed or did not find.
 * Typing never picks anything: only an option does. Emptying the field takes the pick away, as the
 * combobox of React Aria does on its own when it is not controlled. It knows nothing of the domain.
 */
export function SearchCombobox({
  label,
  isLabelHidden = false,
  placeholder,
  inputValue,
  onInputChange,
  items,
  selectedKey,
  onSelectionChange,
  status,
  onOpenChange,
  statusMessages,
  resultsMessage,
  footnote,
  inputRef,
}: SearchComboboxProps): ReactElement {
  const { message, announce } = useLiveAnnouncement();
  const hasItems = status === "success" && items.length > 0;
  const shown = hasItems ? items : [];

  // Every answer of the search is said: between two answers the search runs, which empties the
  // announcement, so one that says the same as the one before (one more letter, the same member
  // found) is said again. The loading is not, so the screen reader is not interrupted at every
  // pause of the typing.
  const announcement =
    status === "error" || (status === "success" && !hasItems)
      ? statusMessages[status]
      : hasItems
        ? (resultsMessage ?? "")
        : "";
  useEffect(() => {
    if (announcement !== "") announce(announcement);
  }, [announcement, announce]);

  return (
    <>
      <HeroComboBox
        fullWidth
        className="gap-2"
        items={shown}
        // The list opens with the search and says its state; while the search is `idle` (the owner
        // asked nothing) it stays closed. The owner leaves `idle` when the list opens, so the button
        // opens it with or without a text.
        allowsEmptyCollection={status !== "idle"}
        onOpenChange={(isOpen) => onOpenChange?.(isOpen)}
        menuTrigger="input"
        inputValue={inputValue}
        onInputChange={(value) => {
          onInputChange(value);
          if (value === "" && selectedKey !== null) onSelectionChange(null);
        }}
        selectedKey={selectedKey}
        // React Aria answers `null` on leaving the field when the pick is not among the items found
        // (they are of another search, or of none): leaving the field keeps the pick. Only emptying
        // the field takes it away, above.
        onSelectionChange={(key) => onSelectionChange(key === null ? selectedKey : String(key))}
      >
        <Label className={isLabelHidden ? "sr-only" : "text-base"}>{label}</Label>
        <HeroComboBox.InputGroup>
          <Input
            ref={inputRef}
            placeholder={placeholder}
            className="min-h-11 text-base sm:text-base"
          />
          <HeroComboBox.Trigger className="min-h-11 min-w-11">
            <img src={chevronDownUrl} alt="" aria-hidden="true" width={16} height={16} />
          </HeroComboBox.Trigger>
        </HeroComboBox.InputGroup>
        <HeroComboBox.Popover>
          <ListBox<SearchComboboxItem>
            renderEmptyState={() => (
              <p className="px-3 py-2.5 text-base text-muted">{statusMessages[status]}</p>
            )}
          >
            {(item) => (
              <ListBox.Item id={item.id} textValue={item.label} className="min-h-11 text-base">
                <span className="flex flex-col">
                  <Text slot="label">{item.label}</Text>
                  {item.description ? (
                    <Text slot="description" className="text-sm text-muted">
                      {item.description}
                    </Text>
                  ) : null}
                </span>
              </ListBox.Item>
            )}
          </ListBox>
          {hasItems && footnote ? (
            <p className="border-t border-border px-3 py-2 text-sm text-muted">{footnote}</p>
          ) : null}
        </HeroComboBox.Popover>
      </HeroComboBox>
      {/* While the list is open, React Aria hides the rest of the page from screen readers, except
          its own live regions, which it finds by `data-live-announcer`: this one is kept too. */}
      <div role="status" data-live-announcer="true" className="sr-only">
        {message}
      </div>
    </>
  );
}
