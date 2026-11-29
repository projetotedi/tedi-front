import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

import { Select, type SelectOption } from "@shared/ui";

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
}

/** The filters of the Banco de horas, in the order of the Figma: Buscar membro, Período and Visão. */
export function BankFilters({
  memberId,
  onSelectMember,
  onSearchClear,
  period,
  periodOptions,
  onPeriodChange,
  ...view
}: BankFiltersProps): ReactElement {
  const { t } = useTranslation("hours");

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
      <BankViewChips {...view} />
    </div>
  );
}
