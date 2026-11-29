import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

import type { HourEntryResponseDto } from "@api/generated/model";
import { Button } from "@shared/ui";

import { formatDayMonth } from "../lib/entry-format";

export interface EntryHistoryButtonProps {
  entry: HourEntryResponseDto;
  /** Opens `EntryHistoryDialog` for the entry. */
  onPress: () => void;
}

/**
 * "Histórico" in the column Ações of an adjusted or a rejected entry (GUS-183), named by the day and
 * the activity. It has the blue of the links of the hours with no background on hover, which would
 * leave it under 4,5:1, a target of 44px and a visible focus.
 */
export function EntryHistoryButton({ entry, onPress }: EntryHistoryButtonProps): ReactElement {
  const { t, i18n } = useTranslation("hours");

  return (
    <Button
      variant="ghost"
      className="-my-2.5 -ms-4 font-medium text-tedi-text-link underline-offset-2 [--button-bg-hover:transparent] [--button-bg-pressed:transparent] hover:underline focus-visible:underline"
      aria-label={t("entries.historyLabel", {
        date: formatDayMonth(entry.date, i18n.language),
        activity: entry.activity,
      })}
      onPress={onPress}
    >
      {t("entries.history")}
    </Button>
  );
}
