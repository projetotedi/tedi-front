import type { TFunction } from "i18next";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

import {
  HourEntryOrigin,
  HourEntryStatus,
  type HourEntryResponseDto,
  type MemberHourEntryResponseDto,
} from "@api/generated/model";

import { formatEntryDay, formatInstantDay } from "../lib/bank-format";
import { CATEGORY_LABEL_KEYS } from "../lib/bank-labels";

export interface EntrySummaryProps {
  entry: HourEntryResponseDto;
  /**
   * The name of the member of the entry: the one of the row of the queue ("Membro removido" when the
   * API no longer finds her), the person herself in her statement, or the member of the sheet.
   */
  memberName: string;
  /** The third line: who logged it and the status, or the current status in the history. */
  detail: string;
}

/**
 * The box at the top of Ajustar, Rejeitar and Histórico: who, which category and which day, the
 * activity, and a line of detail.
 */
export function EntrySummary({ entry, memberName, detail }: EntrySummaryProps): ReactElement {
  const { t, i18n } = useTranslation("hours");

  return (
    // The body of the dialog is `text-muted`: the box takes the foreground color.
    <div className="flex flex-col gap-1.5 rounded-xl bg-tedi-surface-subtle px-4 py-3.5 text-foreground">
      <p className="text-base font-semibold">
        {t("review.entrySummary.line", {
          name: memberName,
          category: t(CATEGORY_LABEL_KEYS[entry.category]),
          date: formatEntryDay(entry.date, i18n.language),
        })}
      </p>
      <p className="text-base">{entry.activity}</p>
      <p className="text-sm text-muted">{detail}</p>
    </div>
  );
}

/**
 * Who logged the entry and when (`createdAt`, in the time zone of the browser): the member herself,
 * someone on her behalf (the DTO has no name for who did it), or the attendance of a lesson.
 */
export function loggedByText(
  entry: MemberHourEntryResponseDto,
  t: TFunction<"hours">,
  locale: string,
): string {
  const date = formatInstantDay(entry.createdAt, locale);

  switch (entry.origin) {
    case HourEntryOrigin.manual:
      return t("review.entrySummary.loggedBySelf", { date });
    case HourEntryOrigin.on_behalf:
      return t("review.entrySummary.loggedOnBehalf", { date });
    case HourEntryOrigin.attendance:
      return t("review.entrySummary.loggedByAttendance", { date });
    default: {
      const exhaustive: never = entry.origin;
      return exhaustive;
    }
  }
}

/**
 * When a reviewed entry was reviewed, or last had its hours revised, with the status it was left in:
 * "aprovado em 16/03" (`reviewedAt`, in the time zone of the browser). `null` for a pending entry,
 * which was not reviewed, and for one that carries no date.
 */
export function reviewedOnText(
  entry: Pick<HourEntryResponseDto, "status" | "reviewedAt">,
  t: TFunction<"hours">,
  locale: string,
): string | null {
  if (entry.status === HourEntryStatus.pending || entry.reviewedAt === null) return null;

  return t(`review.entrySummary.statusOn.${entry.status}`, {
    date: formatInstantDay(entry.reviewedAt, locale),
  });
}
