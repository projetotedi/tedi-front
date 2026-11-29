import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

import type { HourEntryCategory } from "@api/generated/model";
import { Select, type SelectOption } from "@shared/ui";

import { CATEGORY_LABEL_KEYS, CATEGORY_ORDER } from "../lib/bank-labels";
import { toCategory } from "../lib/entry-labels";
import { BankViewChips, type BankViewChipsProps } from "./BankViewChips";
import { MemberSearchField } from "./MemberSearchField";

export interface BankFiltersProps extends BankViewChipsProps {
  /** The member of the view (`?member=`), or `null` in the view of everyone. */
  memberId: string | null;
  /** A member picked in Buscar membro: her view opens, and the focus stays in the field. */
  onSelectMember: (personId: string) => void;
  /** Buscar membro emptied with a member open: back to everyone, and the focus stays in the field. */
  onSearchClear: () => void;
  period: string;
  periodOptions: SelectOption[];
  onPeriodChange: (period: string) => void;
  /** The category of the filter (`?category=`), or `null` for Todas. */
  category: HourEntryCategory | null;
  onCategoryChange: (category: HourEntryCategory | null) => void;
}

/**
 * The filters of the Banco de horas, in the order of the Figma: Buscar membro, Período and Visão,
 * with Categoria (the seven of the contract, Aula included, and Todas) between Período and Visão
 * (GUS-183), which the Figma does not draw.
 */
export function BankFilters({
  memberId,
  onSelectMember,
  onSearchClear,
  period,
  periodOptions,
  onPeriodChange,
  category,
  onCategoryChange,
  ...view
}: BankFiltersProps): ReactElement {
  const { t } = useTranslation("hours");
  const categoryOptions: SelectOption[] = [
    { id: "", label: t("bank.filters.allCategories") },
    ...CATEGORY_ORDER.map((value) => ({ id: value, label: t(CATEGORY_LABEL_KEYS[value]) })),
  ];

  return (
    <div className="flex flex-wrap items-end gap-4">
      <div className="w-full lg:w-70">
        <MemberSearchField
          memberId={memberId}
          memberName={view.memberName}
          onSelectMember={onSelectMember}
          onClearMember={onSearchClear}
        />
      </div>
      <div className="w-full sm:w-50">
        <Select
          label={t("bank.filters.period")}
          options={periodOptions}
          value={period}
          onChange={onPeriodChange}
        />
      </div>
      <div className="w-full sm:w-50">
        <Select
          label={t("bank.filters.category")}
          options={categoryOptions}
          value={category ?? ""}
          onChange={(value) => onCategoryChange(toCategory(value))}
        />
      </div>
      <BankViewChips {...view} />
    </div>
  );
}
