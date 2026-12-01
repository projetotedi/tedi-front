import { useMemo, useState, type ReactElement } from "react";
import { useTranslation } from "react-i18next";

import { SearchCombobox, type SearchComboboxItem } from "@shared/ui";

import { useMemberSearch } from "../hooks/useMemberSearch";

export interface MemberSearchFieldProps {
  /** The member of the view (`?member=`), or `null` in the view of everyone. */
  memberId: string | null;
  /** The name of the open member, once the API sent it. */
  memberName?: string;
  /** A member was picked in the list: the screen opens her view. */
  onSelectMember: (personId: string) => void;
  /** The field was emptied with a member open: the screen goes back to everyone. */
  onClearMember: () => void;
}

/**
 * "Buscar membro" of the Banco de horas: as the person types, it lists the members whose name or RA
 * has the text (`GET /members`, after the pause), and only picking one of them changes the view.
 * The button of the field opens the list with or without a text: with nothing typed it lists the first
 * members, and with a text, the ones that match it. With a member open the field shows her name;
 * typing over it searches again and leaves the view as it is, and emptying the field goes back to
 * Todos. Leaving the field without picking shows the member of the view again (or nothing, in Todos).
 */
export function MemberSearchField({
  memberId,
  memberName,
  onSelectMember,
  onClearMember,
}: MemberSearchFieldProps): ReactElement {
  const { t } = useTranslation("hours");
  // What the person typed, while she types; `null` shows the member of the view.
  const [draft, setDraft] = useState<string | null>(null);
  // The name of the member picked here, until the API sends it with her hours.
  const [picked, setPicked] = useState<SearchComboboxItem | null>(null);
  // The view changed (a pick, the chips, Ver membro, the Back of the browser): the field shows it.
  const [viewMemberId, setViewMemberId] = useState(memberId);
  if (viewMemberId !== memberId) {
    setViewMemberId(memberId);
    setDraft(null);
  }

  // The search asks with nothing typed only while the list is open.
  const [isOpen, setIsOpen] = useState(false);

  const search = useMemberSearch(draft ?? "", isOpen);
  const items = useMemo(
    () =>
      search.members.map((member) => ({
        id: member.id,
        label: member.name,
        description:
          [member.ra ? t("bank.memberSearch.ra", { ra: member.ra }) : null, member.department?.name]
            .filter((part) => part)
            .join(" · ") || undefined,
      })),
    [search.members, t],
  );

  const selectedName =
    memberId === null ? "" : (memberName ?? (picked?.id === memberId ? picked.label : ""));

  function onSelectionChange(key: string | null) {
    if (key === memberId) {
      setDraft(null);
      return;
    }
    if (key === null) {
      onClearMember();
      return;
    }
    const item = items.find((candidate) => candidate.id === key);
    if (item !== undefined) {
      setPicked(item);
      // The name stays in the field until the view of the member arrives.
      setDraft(item.label);
    }
    onSelectMember(key);
  }

  return (
    <SearchCombobox
      label={t("bank.filters.search")}
      placeholder={t("bank.filters.searchPlaceholder")}
      inputValue={draft ?? selectedName}
      onInputChange={setDraft}
      items={items}
      selectedKey={memberId}
      onSelectionChange={onSelectionChange}
      status={search.status}
      onOpenChange={setIsOpen}
      statusMessages={{
        idle: t("bank.memberSearch.idle"),
        loading: t("bank.memberSearch.loading"),
        error: t("bank.memberSearch.error"),
        success: t("bank.memberSearch.empty"),
      }}
      resultsMessage={t("bank.memberSearch.results", { count: search.total })}
      footnote={
        search.total > items.length
          ? t("bank.memberSearch.more", { shown: items.length, total: search.total })
          : undefined
      }
    />
  );
}
