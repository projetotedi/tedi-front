import type { ReactElement, Ref } from "react";
import { useTranslation } from "react-i18next";

import type { HourEntryCategory, HourEntryStatus } from "@api/generated/model";
import { Select, type SelectOption } from "@shared/ui";

import {
  CATEGORY_ORDER,
  ENTRY_CATEGORY_LABEL_KEYS,
  ENTRY_STATUS_LABEL_KEYS,
  STATUS_ORDER,
  toCategory,
  toEntryStatus,
} from "../lib/entry-labels";

export interface MyEntriesFiltersProps {
  /** `null` is "Todos". */
  status: HourEntryStatus | null;
  /** `null` is "Todas". */
  category: HourEntryCategory | null;
  onStatusChange: (status: HourEntryStatus | null) => void;
  onCategoryChange: (category: HourEntryCategory | null) => void;
  /** The button of Status, which takes the focus when "Limpar filtros" is gone with the list. */
  statusTriggerRef: Ref<HTMLButtonElement>;
}

/**
 * The filters of the statement "Meus lançamentos", above the table: Status (the four of the contract)
 * and Categoria (the seven, Aula included, since the attendance creates lesson hours). Each select
 * says its name and its value in the trigger ("Status: todos", "Categoria: Planejamento"), so the
 * label is only for the screen reader.
 */
export function MyEntriesFilters({
  status,
  category,
  onStatusChange,
  onCategoryChange,
  statusTriggerRef,
}: MyEntriesFiltersProps): ReactElement {
  const { t } = useTranslation("hours");

  const statusOptions: SelectOption[] = [
    { id: "", label: t("myEntries.filters.status.all") },
    ...STATUS_ORDER.map((value) => ({ id: value, label: t(ENTRY_STATUS_LABEL_KEYS[value]) })),
  ];
  const categoryOptions: SelectOption[] = [
    { id: "", label: t("myEntries.filters.category.all") },
    ...CATEGORY_ORDER.map((value) => ({ id: value, label: t(ENTRY_CATEGORY_LABEL_KEYS[value]) })),
  ];

  return (
    <div
      role="group"
      aria-label={t("myEntries.filters.label")}
      className="flex flex-wrap items-end gap-3 pb-4"
    >
      <div className="w-full sm:w-50">
        <Select
          isLabelHidden
          label={t("myEntries.filters.status.label")}
          options={statusOptions}
          value={status ?? ""}
          formatValue={(selected) =>
            selected && selected.id !== ""
              ? t("myEntries.filters.status.value", { value: selected.label })
              : t("myEntries.filters.status.allValue")
          }
          onChange={(value) => onStatusChange(toEntryStatus(value))}
          triggerRef={statusTriggerRef}
        />
      </div>
      <div className="w-full sm:w-60">
        <Select
          isLabelHidden
          label={t("myEntries.filters.category.label")}
          options={categoryOptions}
          value={category ?? ""}
          formatValue={(selected) =>
            selected && selected.id !== ""
              ? t("myEntries.filters.category.value", { value: selected.label })
              : t("myEntries.filters.category.allValue")
          }
          onChange={(value) => onCategoryChange(toCategory(value))}
        />
      </div>
    </div>
  );
}
